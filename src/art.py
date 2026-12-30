"""Export the user's C2 artwork as native Canvas primitives and local images.

No frame actions, bridge code, sound tracks or player runtime are exported here.
The input revision is fixed so uncommon records cannot silently change semantics.
The browser never needs the SWF. Text outlines use a compact, seekable path table.
"""
import argparse
from collections import Counter, defaultdict, deque
from hashlib import sha256
from io import BytesIO
import json
from pathlib import Path
import struct
import zlib

from PIL import Image

ROOT = Path.home() / "CommandoCoopLab"
SOURCE = ROOT / "library/C2.swf"
DEST = ROOT / "h5-c2/web/art"
QA_DEST = ROOT / "h5-c2/qa/alpha-art"
HASH = "950b93a7a65f839ef3afc2c5d0197938bc7c7184224dcabede7807ed2d9f4351"


def check(ok, message):
    if not ok:
        raise ValueError(message)


def px(twips):
    return twips // 20 if twips % 20 == 0 else twips / 20


class Reader:
    __slots__ = ("data", "p")

    def __init__(self, data, offset=0):
        self.data = data
        self.p = offset * 8

    def ub(self, n):
        i = self.p
        self.p += n
        pos = i >> 3
        over = (i & 7) + n
        if not n:
            return 0
        if over <= 8:
            return (self.data[pos] >> (8 - over)) & ((1 << n) - 1)
        size = (over + 7) >> 3
        v = int.from_bytes(self.data[pos:pos + size], "big")
        return (v >> (size * 8 - over)) & ((1 << n) - 1)

    def sb(self, n):
        x = self.ub(n)
        return x - (1 << n) if n and x >> (n - 1) else x

    def pos(self):
        return (self.p + 7) >> 3

    def align(self):
        self.p = self.pos() * 8

    def block(self, n):
        i = self.pos()
        self.p = (i + n) * 8
        if i + n > len(self.data):
            raise ValueError("Truncated art record")
        return self.data[i:i + n]

    def u8(self):
        i = self.pos()
        self.p = (i + 1) * 8
        return self.data[i]

    def u16(self):
        i = self.pos()
        self.p = (i + 2) * 8
        return struct.unpack_from("<H", self.data, i)[0]

    def s16(self):
        return struct.unpack("<h", self.block(2))[0]

    def u32(self):
        return int.from_bytes(self.block(4), "little")

    def count(self):
        n = self.u8()
        return self.u16() if n == 255 else n

    def string(self):
        i = self.pos()
        end = self.data.index(0, i)
        self.p = (end + 1) * 8
        return self.data[i:end].decode("utf8")

    def color(self, alpha=True):
        return list(self.block(4)) if alpha else [*self.block(3), 255]

    def rect(self):
        self.align()
        n = self.ub(5)
        x0, x1, y0, y1 = [px(self.sb(n)) for _ in range(4)]
        self.align()
        return [x0, y0, x1, y1]

    def matrix(self, local_units=1):
        self.align()
        a = d = 1
        b = c = 0
        if self.ub(1):
            n = self.ub(5)
            a, d = self.sb(n) / 65536, self.sb(n) / 65536
        if self.ub(1):
            n = self.ub(5)
            b, c = self.sb(n) / 65536, self.sb(n) / 65536
        n = self.ub(5)
        x, y = px(self.sb(n)), px(self.sb(n))
        self.align()
        values = [a / local_units, b / local_units, c / local_units, d / local_units, x, y]
        return [int(v) if v == int(v) else v for v in values]

    def end(self):
        check(self.pos() == len(self.data), f"record length {self.pos()} != {len(self.data)}")


def tags(source):
    raw = source.read_bytes()
    check(sha256(raw).hexdigest() == HASH, "Select the verified user-provided C2.swf")
    check(raw[:4] == b"CWS\x0f", "Unexpected source header")
    body = zlib.decompress(raw[8:])
    check(len(body) == struct.unpack_from("<I", raw, 4)[0] - 8, "Incorrect movie size")
    del raw
    r = Reader(body)
    r.rect()
    r.block(4)
    while True:
        value = r.u16()
        code, length = value >> 6, value & 63
        if length == 63:
            length = r.u32()
        if not code:
            break
        if code in (2, 6, 11, 20, 21, 22, 32, 33, 35, 36, 37, 46, 75, 83):
            yield code, r.block(length)
        else:
            r.p += 8 * length
    r.end()


def jpeg_data(b):
    if b.startswith(b"\xff\xd9\xff\xd8"):
        b = b[2:]
    check(b.startswith(b"\xff\xd8"), "JPEG signature")
    return b


def straight(v, a):
    # Convert associated SWF colors to the straight channels expected by PNG.
    if a == 255:
        return v
    if not a:
        return 0
    return min(255, (v * 255 + a // 2) // a)


def pixels(tag, b):
    if tag in (6, 21):
        data = jpeg_data(b[2:])
        with Image.open(BytesIO(data)) as im:
            w, h = im.size
            im.verify()
        return w, h, "jpg", data
    out = BytesIO()
    if tag == 35:
        n = struct.unpack_from("<I", b, 2)[0]
        im = Image.open(BytesIO(jpeg_data(b[6:6 + n]))).convert("RGB")
        w, h = im.size
        alpha = zlib.decompress(b[6 + n:])
        check(len(alpha) == w * h, "JPEG alpha size")
        # These C2 JPEG3 streams already contain associated RGB. The JPEG
        # quantizer sometimes pushes components above the accompanying
        # alpha, so clamp before handing straight pixels to Canvas. Applying
        # the alpha again would darken even solid translucent decorations.
        im.putalpha(Image.frombytes("L", (w, h), alpha))
        rgba = bytearray(im.tobytes())
        for pixel, a in enumerate(alpha):
            if a != 255:
                i = pixel * 4
                rgba[i] = straight(rgba[i], a)
                rgba[i + 1] = straight(rgba[i + 1], a)
                rgba[i + 2] = straight(rgba[i + 2], a)
        im = Image.frombytes("RGBA", (w, h), bytes(rgba))
    else:
        fmt, w, h = struct.unpack_from("<BHH", b, 2)
        if fmt == 3:
            stride, count = (4 if tag == 36 else 3), b[7] + 1
            pitch = (w + 3) & -4
            data = zlib.decompress(b[8:])
            start = count * stride
            check(len(data) == start + pitch * h, "Indexed image size")
            im = Image.frombytes("P", (w, h), data[start:], "raw", "P", pitch, 1)
            check(im.getextrema()[1] < count, "Palette index")
            if tag == 36:
                alpha = data[3:start:4]
                im.putpalette(bytes(straight(data[i * 4 + c], a)
                                    for i, a in enumerate(alpha) for c in range(3)))
                im.info["transparency"] = alpha
            else:
                im.putpalette(data[:start])
        elif fmt == 5:
            data = zlib.decompress(b[7:])
            check(len(data) == w * h * 4, "ARGB image size")
            rgba = bytearray(len(data))
            for i in range(0, len(data), 4):
                a = data[i] if tag == 36 else 255
                rgba[i] = straight(data[i + 1], a)
                rgba[i + 1] = straight(data[i + 2], a)
                rgba[i + 2] = straight(data[i + 3], a)
                rgba[i + 3] = a
            im = Image.frombytes("RGBA", (w, h), bytes(rgba))
        else:
            raise ValueError(f"Unrecognized lossless format {fmt}")
    im.save(out, "PNG", compress_level=4)
    return w, h, "png", out.getvalue()


def fill(r, tag):
    typ = r.u8()
    if typ == 0:
        return {"color": r.color(tag >= 32)}
    if 64 <= typ <= 67:
        return {"bitmap": r.u16(), "m": r.matrix(20), "repeat": not bool(typ & 1),
                "smooth": not bool(typ & 2)}
    if typ in (16, 18, 19):
        m = r.matrix(20)
        header = r.u8()
        check(header >> 4 == 0, "Unexpected gradient spread or color space")
        stops = [[r.u8(), *r.color(tag >= 32)] for _ in range(header & 15)]
        return {"gradient": typ, "m": m, "stops": stops,
                "focus": r.s16() / 256 if typ == 19 else 0}
    raise ValueError(f"Unrecognized fill {typ}")


def styles(r, tag):
    fills = [fill(r, tag) for _ in range(r.count())]
    lines = []
    for _ in range(r.count()):
        width = px(r.u16())
        if tag == 83:
            flags = int.from_bytes(r.block(2), "big")
            if (flags >> 12) & 3 == 2:r.u16()
            if flags & 0x0800:
                style=fill(r,tag)
            else:style={"color":r.color()}
            style.update(line=width,lineFlags=flags)
            lines.append(style)
        else:lines.append({"color": r.color(tag >= 32), "line": width})
    return fills, lines


def edge(r, x, y):
    straight_line = r.ub(1)
    n = r.ub(4) + 2
    if straight_line:
        if r.ub(1):
            return x + r.sb(n), y + r.sb(n), None
        if r.ub(1):
            return x, y + r.sb(n), None
        return x + r.sb(n), y, None
    cx, cy = x + r.sb(n), y + r.sb(n)
    return cx + r.sb(n), cy + r.sb(n), (cx, cy)


def read_edges(r, tag, initial):
    """Keep separate paint runs across every StateNewStyles boundary."""
    r.align()
    x = y = left = right = line = 0
    runs, edges = [], []
    nf, nl = r.ub(4), r.ub(4)
    while True:
        if r.ub(1):
            tx, ty, bend = edge(r, x, y)
            edges.append(((x, y), (tx, ty), bend, left, right, line))
            x, y = tx, ty
            continue
        flags = r.ub(5)
        if not flags:
            break
        if flags & 1:
            n = r.ub(5)
            x, y = r.sb(n), r.sb(n)
        if flags & 2:
            left = r.ub(nf)
        if flags & 4:
            right = r.ub(nf)
        if flags & 8:
            line = r.ub(nl)
        if flags & 16:
            check(tag in (22, 32, 83), "Unexpected NewStyles")
            runs.append((*initial, edges))
            initial, edges = styles(r, tag), []
            nf, nl = r.ub(4), r.ub(4)
    runs.append((*initial, edges))
    r.align()
    return runs


def joined(segments, close, axis=0):
    """Stitch directed edges. An edge that separates two fills belongs to both."""
    outgoing = defaultdict(deque)
    for i, (a, b, control) in enumerate(segments):
        outgoing[a].append(i)
    used = set()
    commands = []
    is_rect = False
    for i in range(len(segments)):
        if i in used:
            continue
        first = a = segments[i][0]
        commands.extend((0, px(a[axis]), px(a[axis + 1])))
        while True:
            options = outgoing[a]
            while options and options[0] in used:
                options.popleft()
            if not options:
                break
            current = options.popleft()
            used.add(current)
            _, b, ctrl = segments[current]
            if ctrl is not None:
                commands.extend((2, px(ctrl[axis]), px(ctrl[axis + 1]), px(b[axis]), px(b[axis + 1])))
            else:
                commands.extend((1, px(b[axis]), px(b[axis + 1])))
            a = b
            if close and a == first:
                break
        if close:
            commands.append(3)
    if close and len(segments) == 4 and len(commands) == 16:
        points = {(a[0], a[1]) for a, t, _ in segments}
        is_rect = (len(points) == 4 and len({q[0] for q in points}) == 2
                   and len({q[1] for q in points}) == 2
                   and all(a[0] == t[0] or a[1] == t[1] for a, t, _ in segments))
    return commands, is_rect


def paint(runs):
    result = []
    for fills, lines, edges in runs:
        fg, lg = defaultdict(list), defaultdict(list)
        for a, b, bend, left, right, line in edges:
            if left != right:
                if left:
                    fg[left].append((b, a, bend))
                if right:
                    fg[right].append((a, b, bend))
            if line:
                lg[line].append((a, b, bend))
        for group, bank, close in ((fg, fills, True), (lg, lines, False)):
            for i in sorted(group):
                check(1 <= i <= len(bank), "Shape style index")
                commands, rectangle = joined(group[i], close)
                row = {**bank[i - 1], "d": commands}
                if rectangle:
                    row["rect"] = True
                result.append(row)
    return result


def shape(tag, data):
    r = Reader(data, 2)
    item = {"b": r.rect()}
    if tag == 83:
        r.rect()
        item["winding"] = bool(r.u8() & 4)
    item["p"] = paint(read_edges(r, tag, styles(r, tag)))
    r.end()
    return item


def morph(data):
    r = Reader(data, 2)
    item = {"b": r.rect(), "to": r.rect()}
    offset = r.u32()
    target = r.pos() + offset
    fills, lines = [], []
    for _ in range(r.count()):
        kind=r.u8()
        if kind==0:
            fills.append({"color": r.color(), "endColor": r.color()})
        elif kind in (16,18):
            m=r.matrix(20);end=r.matrix(20)
            pairs=[([r.u8(),*r.color()],[r.u8(),*r.color()]) for _ in range(r.u8())]
            fills.append({"gradient":kind,"m":m,"endMatrix":end,"focus":0,
                          "stops":[x for x,y in pairs],"endStops":[y for x,y in pairs]})
        else:raise ValueError(f"morph style {kind}")
    for _ in range(r.count()):
        a, b = px(r.u16()), px(r.u16())
        lines.append({"line": a, "endLine": b, "color": r.color(), "endColor": r.color()})
    first = read_edges(r, 46, (fills, lines))[0][2]
    check(r.pos() == target, "Morph end offset")
    last = read_edges(r, 46, (fills, lines))[0][2]
    r.end()
    check(len(first) == len(last), "Morph topology")
    # Pair edges by source order, carrying the initial set of user styles.
    rows = defaultdict(list)
    for (a, b, c, l, h, ln), (u, v, w, *_) in zip(first, last):
        if (c is None) != (w is None):
            c = c or tuple((x + y) / 2 for x, y in zip(a, b))
            w = w or tuple((x + y) / 2 for x, y in zip(u, v))
        if l and l != h:
            rows[l].append((b, a, c, v, u, w))
        if h and l != h:
            rows[h].append((a, b, c, u, v, w))
        if ln:
            rows[-ln].append((a, b, c, u, v, w))
    item["p"] = []
    for key in sorted(rows, key=lambda x: (x < 0, abs(x))):
        source = fills[key - 1] if key > 0 else lines[-key - 1]
        # 8240 has collapsed edges at ratio 0 that open when it stretches.
        # Join using both endpoints to preserve each contour's shared topology.
        paired = [(a + u, b + v, c + w if c else None) for a, b, c, u, v, w in rows[key]]
        before, _ = joined(paired, key > 0)
        after, _ = joined(paired, key > 0, axis=2)
        check(len(before) == len(after), "Morph path lengths")
        item["p"].append({**source, "d": before, "end": after})
    return item

def static_text(tag, data):
    r = Reader(data, 2)
    item = {"bounds": r.rect(), "matrix": r.matrix(), "runs": [], "static": True}
    ng, na = r.u8(), r.u8()
    font = height = x = y = 0
    color = [0, 0, 0, 255]
    while True:
        flags = r.u8()
        if not flags:
            break
        check(flags & 128, "Static text record flags")
        if flags & 8:
            font = r.u16()
        if flags & 4:
            color = r.color(tag == 33)
        if flags & 1:
            x = r.s16()
        if flags & 2:
            y = r.s16()
        if flags & 8:
            height = r.u16()
        glyphs = []
        for _ in range(r.u8()):
            glyphs.append([r.ub(ng), px(x)])
            x += r.sb(na)
        item["runs"].append({"font": font, "height": px(height), "color": color,
                             "y": px(y), "glyphs": glyphs})
    r.end()
    return item


def edit_text(data):
    r = Reader(data, 2)
    item = {"bounds": r.rect()}
    flags = item["flags"] = int.from_bytes(r.block(2), "big")
    if flags & 256:
        item["font"] = r.u16()
    if flags & 128:
        item["fontClass"] = r.string()
    if flags & 256:
        item["height"] = px(r.u16())
    if flags & 1024:
        item["color"] = r.color()
    if flags & 512:
        item["maxLength"] = r.u16()
    if flags & 32:
        item["align"] = r.u8()
        item["leftMargin"] = px(r.u16())
        item["rightMargin"] = px(r.u16())
        item["indent"] = px(r.u16())
        item["leading"] = px(r.s16())
    item["variable"] = r.string()
    item["text"] = r.string() if flags & 32768 else ""
    r.end()
    return item


def delta(out, n):
    """Zigzag variable-length integer, relative to the last path coordinate."""
    v = (n << 1) ^ (n >> 31)
    while v >= 128:
        out.append((v & 127) | 128)
        v >>= 7
    out.append(v)


def outline(data, first, end):
    # Convert font shapes to an independent local seekable delta path.
    # 0 = end, 1 = move, 2 = line, 3 = quadratic via a control point.
    if first == end:
        return b"\0"
    r = Reader(data, first)
    out = bytearray()
    nf, nl = r.ub(4), r.ub(4)
    x = y = 0
    while True:
        if r.ub(1):
            if not out:
                out.extend((1, 0, 0))
            tx, ty, bend = edge(r, x, y)
            if bend:
                out.append(3)
                delta(out, bend[0] - x)
                delta(out, bend[1] - y)
                x, y = bend
            else:
                out.append(2)
            delta(out, tx - x)
            delta(out, ty - y)
            x, y = tx, ty
            continue
        flags = r.ub(5)
        if not flags:
            break
        check(not flags & 16, "Glyph style change")
        if flags & 1:
            n = r.ub(5)
            tx, ty = r.sb(n), r.sb(n)
            out.append(1)
            delta(out, tx - x)
            delta(out, ty - y)
            x, y = tx, ty
        if flags & 2:
            r.ub(nf)
        if flags & 4:
            r.ub(nf)
        if flags & 8:
            r.ub(nl)
    check(r.pos() == end, f"Glyph length {r.pos()} != {end}")
    out.append(0)
    return bytes(out)


def font_face(data, dst):
    r = Reader(data, 2)
    flags = r.u8()
    r.u8()
    name = r.block(r.u8()).rstrip(b"\0").decode()
    count = r.u16()
    start = r.pos()
    if count==0:return {"name":name,"count":0,"em":20480,"at":dst.tell()}
    read = r.u32 if flags & 8 else r.u16
    offsets = [start + read() for _ in range(count + 1)]
    check(offsets[0] == r.pos(), "Font offset table")
    r.p = offsets[-1] * 8
    code = r.u16 if flags & 4 else r.u8
    chars = [code() for _ in range(count)]
    check(sorted(set(chars)) == chars, "Font code order")
    face = {"name": name, "count": count, "em": 20480, "at": dst.tell()}
    adv = [0] * count
    if flags & 128:
        face.update(ascent=r.s16(), descent=r.s16(), leading=r.s16())
        adv = [r.s16() for _ in range(count)]
        for _ in range(count):
            r.rect()
        # Some fonts contain pairs for thousands of non-embedded glyphs.
        valid = set(chars)
        pairs = {}
        for _ in range(r.u16()):
            a, b, amount = code(), code(), r.s16()
            if amount and a in valid and b in valid:
                pairs[(a << 16) | b] = amount
        if pairs:
            face["kern"] = pairs
    r.end()
    # The glyph directory stores <u16 code, i16 advance, u32 file position>.
    # This avoids parsing ~45k outline objects before the first menu opens.
    directory = bytearray(count * 8)
    begin = dst.tell() + len(directory)
    paths = bytearray()
    for i, c in enumerate(chars):
        struct.pack_into("<HhI", directory, i * 8, c, adv[i], begin + len(paths))
        paths += outline(data, offsets[i], offsets[i + 1])
    dst.write(directory)
    dst.write(paths)
    return face


def export(source=SOURCE, dest=DEST):
    source, dest = Path(source).resolve(), Path(dest).resolve()
    # Source bytes are verified by tags() before writing. Permit a fresh
    # private build outside the test machine's fixed directories.
    check(dest in (DEST, QA_DEST) or not dest.exists() or (dest.is_dir() and not any(dest.iterdir())),
          "Choose a fresh private graphics directory")
    check(dest != source.parent and dest != Path.home(), "Separate source and output")
    check("steamapps" not in {s.casefold() for s in dest.parts}, "Private export directory")
    # Read, validate and inflate before opening any destination file.
    records = tags(source)
    first = next(records)
    dest.mkdir(parents=True, exist_ok=True, mode=0o700)
    for name in ("images.bin", "fonts.bin", "index.json"):
        check(not (dest / name).is_symlink(), "Unexpected output link")
    images, shapes, texts, fonts = {}, {}, {}, {}
    counts = Counter()
    with (dest / "images.bin").open("wb") as imagefile, (dest / "fonts.bin").open("wb") as fontfile:
        from itertools import chain
        for tag, data in chain([first], records):
            sid = struct.unpack_from("<H", data)[0]
            counts[tag] += 1
            try:
                if tag in (6, 20, 21, 35, 36):
                    w, h, kind, body = pixels(tag, data)
                    images[sid] = [w, h, kind, imagefile.tell(), len(body)]
                    imagefile.write(body)
                elif tag == 75:
                    fonts[sid] = font_face(data, fontfile)
                    print(f"Font {sid}: {fonts[sid]['count']:,} glyphs", flush=True)
                elif tag == 37:
                    texts[sid] = edit_text(data)
                elif tag in (11, 33):
                    texts[sid] = static_text(tag, data)
                elif tag == 46:
                    shapes[sid] = morph(data)
                else:
                    shapes[sid] = shape(tag, data)
            except Exception as exc:
                raise ValueError(f"tag={tag} symbol={sid}") from exc
    used = {p["bitmap"] for q in shapes.values() for p in q["p"] if "bitmap" in p}
    check(used == images.keys(), "Bitmap references")
    check((len(images), len(shapes), len(texts), len(fonts)) == (3178, 3853, 29, 9),
          "Incomplete C2 drawing library")
    for t in texts.values():
        for run in t.get("runs", [t]):
            check(run.get("font") in fonts, "Text glyph source")
    archive = {"version": 1, "images": images, "shapes": shapes, "texts": texts, "fonts": fonts}
    with (dest / "index.json").open("w", encoding="utf8") as output:
        json.dump(archive, output, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
    print("Art inventory", dict(sorted(counts.items())))
    print("Private Canvas library", {file: (dest / file).stat().st_size
                                       for file in ("index.json", "images.bin", "fonts.bin")})
    return archive


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=Path, default=SOURCE)
    parser.add_argument("--dest", type=Path, default=DEST)
    args = parser.parse_args()
    export(args.source, args.dest)

