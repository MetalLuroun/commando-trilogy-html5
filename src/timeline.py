"""Compile a local AVM1 SWF into frame deltas. No player or multimedia decoder.

Frames start at 1. Placement depth, ratio, button state bits and sound IDs retain
their SWF values. Matrices follow Canvas order (translation in px). Colours are
RGBA, cx multipliers precede the four additive channels. Action offsets are
absolute byte positions in the uncompressed FWS file, including its 8-byte header.
"""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path
import struct
from typing import Iterator
import zlib


class FormatError(ValueError):
    """A record was truncated, malformed or unsupported."""


def fws(raw: bytes) -> bytes:
    if len(raw) < 8 or raw[:3] not in (b"CWS", b"FWS"):
        raise FormatError("expected a complete CWS or FWS file")
    expected = int.from_bytes(raw[4:8], "little")
    if not 14 <= expected <= 256 * 1024 * 1024:
        raise FormatError(f"invalid SWF length {expected}")
    if raw[:3] == b"CWS":
        decoder = zlib.decompressobj()
        data = decoder.decompress(memoryview(raw)[8:], expected - 7)
        if not decoder.eof or decoder.unused_data or decoder.unconsumed_tail:
            raise FormatError("invalid compressed SWF extent")
        raw = b"FWS" + raw[3:8] + data
    if len(raw) != expected:
        raise FormatError(f"file length {len(raw)} instead of {expected}")
    return raw


class Reader:
    """A bounded record within the original file, never a rebased offset."""

    __slots__ = ("raw", "pos", "end", "bit")

    def __init__(self, raw: bytes, pos: int, end: int):
        if not 0 <= pos <= end <= len(raw):
            raise FormatError(f"invalid range at {pos}")
        self.raw, self.pos, self.end, self.bit = raw, pos, end, 0

    def _check(self, n):
        if self.pos + n > self.end or n < 0:
            raise FormatError(f"record overrun at {self.pos} (+{n} > {self.end})")

    def done(self):
        if self.pos != self.end or self.bit:
            raise FormatError(f"unexpected data at {self.pos}, record ends at {self.end}")

    def u8(self):
        self._check(1)
        val = self.raw[self.pos]
        self.pos += 1
        return val

    def u16(self):
        self._check(2)
        val = struct.unpack_from("<H", self.raw, self.pos)[0]
        self.pos += 2
        return val

    def u32(self):
        self._check(4)
        val = struct.unpack_from("<I", self.raw, self.pos)[0]
        self.pos += 4
        return val

    def i16(self):
        return (self.u16() ^ 0x8000) - 0x8000

    def fixed(self):
        return ((self.u32() ^ 0x80000000) - 0x80000000) / 65536

    def f32(self):
        self._check(4)
        val = struct.unpack_from("<f", self.raw, self.pos)[0]
        self.pos += 4
        return val

    def string(self):
        end = self.raw.find(b"\0", self.pos, self.end)
        if end < 0:
            raise FormatError(f"unterminated string at {self.pos}")
        data = self.raw[self.pos:end]
        self.pos = end + 1
        return data.decode("utf-8")

    def bytes(self, n):
        self._check(n)
        start = self.pos
        self.pos += n
        return list(self.raw[start:self.pos])

    def bits(self, n, signed=False):
        if n == 0:
            return 0
        end = self.bit + n
        size = (end + 7) >> 3
        self._check(size)
        val = int.from_bytes(self.raw[self.pos:self.pos + size], "big")
        val = (val >> (size * 8 - end)) & ((1 << n) - 1)
        self.pos += end >> 3
        self.bit = end & 7
        return val - (1 << n) if signed and val & (1 << (n - 1)) else val

    def align(self):
        if self.bit:
            self.pos += 1
            self.bit = 0

    def rect(self):
        n = self.bits(5)
        x0, x1, y0, y1 = [self.bits(n, True) / 20 for _ in range(4)]
        self.align()
        return [x0, y0, x1, y1]

    def pair(self, scale):
        n = self.bits(5)
        return self.bits(n, True) / scale, self.bits(n, True) / scale

    def matrix(self):
        a, d = self.pair(65536) if self.bits(1) else (1, 1)
        b, c = self.pair(65536) if self.bits(1) else (0, 0)
        x, y = self.pair(20)
        self.align()
        return [a, b, c, d, x, y]

    def cx(self, alpha=True):
        add, mul, n = self.bits(1), self.bits(1), self.bits(4)
        mult, offset = [1] * 4, [0] * 4
        if mul:
            for i in range(4 if alpha else 3):
                mult[i] = self.bits(n, True) / 256
        if add:
            for i in range(4 if alpha else 3):
                offset[i] = self.bits(n, True)
        self.align()
        return mult + offset

    def tags(self):
        while self.pos < self.end:
            head = self.u16()
            code, n = head >> 6, head & 63
            if n == 63:
                n = self.u32()
            self._check(n)
            tag = Reader(self.raw, self.pos, self.pos + n)
            self.pos += n
            if not code:
                tag.done()
                self.done()
                return
            yield code, tag
        raise FormatError(f"no End tag before {self.end}")


def header(data):
    r = Reader(data, 8, len(data))
    bounds = r.rect()
    return r, dict(version=data[3], bounds=bounds, rate=r.u16() / 256, count=r.u16())


def action_records(raw: bytes) -> Iterator[tuple[int, bytes]]:
    """Yield every AVM1 action block in file order, including its terminating End.

    The slice starts at the first opcode, not the SWF tag, clip flags, button
    condition, keycode or SpriteID. Function bodies stay inside their blocks.
    """
    data = fws(raw)
    root, meta = header(data)

    def walk(r):
        for code, tag in r.tags():
            if code == 39:
                tag.u16()
                tag.u16()
                yield from walk(tag)
            elif code in (12, 59):
                if code == 59:
                    tag.u16()
                start = tag.pos
                action(tag)
                yield start, data[start:tag.end]
            elif code in (7, 34, 26, 70):
                if code in (26, 70) and not (tag.raw[tag.pos] & 128):
                    continue
                records = []
                if code in (7, 34):
                    button(tag, code, records)
                else:
                    place(tag, code, meta["version"], records)
                tag.done()
                for start, end in records:
                    yield start, data[start:end]

    yield from walk(root)


def action(r, records=None):
    start = r.pos
    if r.end <= start or r.raw[r.end - 1] != 0:
        raise FormatError(f"missing End action for block {start}")
    if records is not None:
        records.append((start, r.end))
    r.pos = r.end
    return start


def filters(r):
    out = []
    for _ in range(r.u8()):
        kind = r.u8()
        if kind not in range(8):
            raise FormatError(f"unknown filter {kind} at {r.pos - 1}")
        f = dict(type=kind)
        if kind == 6:
            f["matrix"] = [r.f32() for _ in range(20)]
        elif kind == 5:
            w, h = r.u8(), r.u8()
            f.update(width=w, height=h, divisor=r.f32(), bias=r.f32())
            f["matrix"] = [r.f32() for _ in range(w * h)]
            f.update(color=r.bytes(4), flags=r.u8())
        else:
            if kind in (0, 2, 3):
                f["color"] = r.bytes(4)
                if kind == 3:
                    f["highlight"] = r.bytes(4)
            if kind in (4, 7):
                n = r.u8()
                f["colors"] = [r.bytes(4) for _ in range(n)]
                f["ratios"] = r.bytes(n)
            f.update(blurX=r.fixed(), blurY=r.fixed())
            if kind in (0, 3, 4, 7):
                f.update(angle=r.fixed(), distance=r.fixed())
            if kind != 1:
                f["strength"] = r.i16() / 256
            f["flags"] = r.u8()
        out.append(f)
    return out


def clip_actions(r, version, records=None):
    r.u16()  # reserved
    read_flags = r.u32 if version >= 6 else r.u16
    read_flags()  # aggregate event flags
    entries = []
    while True:
        flags = read_flags()
        if not flags:
            break
        size = r.u32()
        r._check(size)
        sub = Reader(r.raw, r.pos, r.pos + size)
        key = sub.u8() if flags & 0x20000 else 0
        entries.append(dict(flags=flags, key=key, at=action(sub, records)))
        r.pos += size
    return entries


def place(r, code, version, records=None):
    if code == 4:
        row = dict(op="place", id=r.u16(), depth=r.u16(), move=False, matrix=r.matrix())
        if r.pos < r.end:
            row["cx"] = r.cx(False)
        return row
    f = r.u8()
    g = r.u8() if code == 70 else 0
    row = dict(op="place", depth=r.u16(), move=bool(f & 1))
    if g & 8 or (g & 16 and f & 2):
        row["className"] = r.string()
    if f & 2:
        row["id"] = r.u16()
    if f & 4:
        row["matrix"] = r.matrix()
    if f & 8:
        row["cx"] = r.cx()
    if f & 16:
        row["ratio"] = r.u16()
    if f & 32:
        row["name"] = r.string()
    if f & 64:
        row["clipDepth"] = r.u16()
    if g & 1:
        row["filters"] = filters(r)
    if g & 2:
        row["blend"] = r.u8()
    if g & 4:
        row["cache"] = r.u8()
    if g & 32:
        row["visible"] = bool(r.u8())
    if g & 64:
        row["background"] = r.bytes(4)
    if f & 128:
        row["clipActions"] = clip_actions(r, version, records)
    return row


def button(r, code, records=None):
    symbol = r.u16()
    modern = code == 34
    menu = bool(r.u8() & 1) if modern else False
    origin = r.pos
    offset = r.u16() if modern else 0
    states, actions = [], []
    while True:
        flag = r.u8()
        if not flag:
            break
        item = dict(states=flag & 15, id=r.u16(), depth=r.u16(), matrix=r.matrix())
        if modern:
            item["cx"] = r.cx()
            if flag & 16:
                item["filters"] = filters(r)
            if flag & 32:
                item["blend"] = r.u8()
        states.append(item)
    if not modern and r.pos < r.end:
        actions.append(dict(flags=8, key=0, at=action(r, records)))
    if modern and offset:
        if r.pos != origin + offset:
            raise FormatError(f"wrong Button2 action offset in {symbol}")
        while True:
            start = r.pos
            size = r.u16()
            end = start + size if size else r.end
            flags = r.u16()
            r._check(end - r.pos)
            sub = Reader(r.raw, r.pos, end)
            actions.append(dict(flags=flags, key=flags >> 9, at=action(sub, records)))
            r.pos = end
            if size == 0:
                break
    return symbol, dict(menu=menu, records=states, actions=actions)


def edit_text(r):
    symbol = r.u16()
    bounds = r.rect()
    flags = r.u8() << 8 | r.u8()
    text = dict(bounds=bounds, flags=flags, wordWrap=bool(flags & 0x4000),
                multiline=bool(flags & 0x2000), password=bool(flags & 0x1000),
                readOnly=bool(flags & 0x800), autoSize=bool(flags & 64),
                selectable=not bool(flags & 16), border=bool(flags & 8),
                wasStatic=bool(flags & 4), html=bool(flags & 2), outlines=bool(flags & 1))
    if flags & 256:
        text["font"] = r.u16()
    if flags & 128:
        text["fontClass"] = r.string()
    if flags & 256:
        text["height"] = r.u16() / 20
    if flags & 1024:
        text["color"] = r.bytes(4)
    if flags & 512:
        text["maxLength"] = r.u16()
    if flags & 32:
        text.update(align=r.u8(), leftMargin=r.u16() / 20, rightMargin=r.u16() / 20,
                    indent=r.u16() / 20, leading=r.i16() / 20)
    text["variable"] = r.string()
    text["text"] = r.string() if flags & 0x8000 else ""
    return symbol, text


def start_sound(r, code):
    # Keep only the trigger, loop/stop semantics and envelope, never samples.
    event = dict(op="sound")
    if code == 15:
        event["id"] = r.u16()
    else:
        event["className"] = r.string()
    flags = r.u8()
    if flags & 32:
        event["stop"] = True
    if flags & 16:
        event["noMultiple"] = True
    if flags & 1:
        event["inPoint"] = r.u32()
    if flags & 2:
        event["outPoint"] = r.u32()
    if flags & 4:
        event["loops"] = r.u16()
    if flags & 8:
        event["envelope"] = [[r.u32(), r.u16(), r.u16()] for _ in range(r.u8())]
    return event


# Non-timeline tags: bitmap, shape, sound, static text, font definitions and
# settings. This file records no graphic, font glyph, audio, or action bytes.
DEFINITIONS = {2, 6, 10, 11, 14, 20, 21, 22, 32, 33, 35, 36, 46, 48, 75, 83, 84, 90, 91}
ANCILLARY = {8, 13, 17, 18, 19, 24, 41, 45, 58, 64, 65, 66, 69, 73, 74, 77, 78, 86, 88}


def extract(raw: bytes):
    data = fws(raw)
    root, meta = header(data)
    clips, links, texts, buttons, types = {}, {}, {}, {}, {}
    records = []

    def declare(symbol, kind):
        if symbol in types or symbol == 0:
            raise FormatError(f"duplicate character {symbol}")
        types[symbol] = kind

    def clip(r, symbol, count):
        frames, labels = {}, {}
        clips[symbol] = dict(count=count, labels=labels, frames=frames)
        frame = 1
        for code, tag in r.tags():
            event = None
            if code == 1:
                frame += 1
            elif code == 39:
                sid, size = tag.u16(), tag.u16()
                declare(sid, code)
                clip(tag, sid, size)
            elif code in (4, 26, 70):
                event = place(tag, code, meta["version"], records)
            elif code in (5, 28):
                char = tag.u16() if code == 5 else None
                event = dict(op="remove", depth=tag.u16())
                if char is not None:
                    event["id"] = char
            elif code == 12:
                event = dict(op="action", at=action(tag, records))
            elif code == 59:
                event = dict(op="init", id=tag.u16(), at=action(tag, records))
            elif code == 43:
                label = tag.string()
                if label in labels:
                    raise FormatError(f"duplicate label {symbol}:{label!r}")
                labels[label] = frame
                if tag.pos < tag.end:
                    tag.u8()  # named anchor
            elif code in (7, 34):
                sid, attrs = button(tag, code, records)
                declare(sid, code)
                buttons[sid] = attrs
            elif code == 37:
                sid, attrs = edit_text(tag)
                declare(sid, code)
                texts[sid] = attrs
            elif code in (15, 89):
                event = start_sound(tag, code)
            elif code == 9:
                meta["background"] = tag.bytes(3)
            elif code in (56, 76):
                for _ in range(tag.u16()):
                    sid, name = tag.u16(), tag.string()
                    if name in links and links[name] != sid:
                        raise FormatError(f"duplicate export {name!r}")
                    links[name] = sid
            elif code in DEFINITIONS:
                declare(tag.u16(), code)
                continue
            elif code in (72,82):
                # The AS3 compiler consumes these blocks separately.
                continue
            elif code in ANCILLARY:
                continue
            else:
                raise FormatError(f"unsupported SWF tag {code} at {tag.pos}")
            tag.done()
            if event:
                frames.setdefault(frame, []).append(event)
        if frame - 1 != count or any(n > count for n in (*labels.values(), *frames)):
            raise FormatError(f"frame count mismatch for {symbol}: {frame - 1} != {count}")

    clip(root, 0, meta["count"])
    return dict(clips=clips, links=links, texts=texts, buttons=buttons, header=meta), types, records


def parse(raw: bytes):
    """Return the JSON-ready display-list model with integer IDs and frames."""
    return extract(raw)[0]


def replay(clip):
    """Step only authored display-list edits, not game scripts or child clocks.

    A missing property on a move retains its old value. An initial placement or
    a new placement after removal starts from defaults. Returned snapshots are
    shallow copies, suitable for non-mutating tests of jumps to labelled frames.
    """
    slots = {}
    for number in range(1, clip["count"] + 1):
        for e in clip["frames"].get(number, ()):
            if e["op"] not in ("place", "remove"):
                continue
            d = e["depth"]
            if d <= 0:
                raise FormatError(f"invalid display depth {d}")
            if e["op"] == "remove":
                item = slots.pop(d, None)
                if not item or ("id" in e and e["id"] != item["id"]):
                    raise FormatError(f"missing removal target on frame {number}, depth {d}")
                continue
            if e["move"] != (d in slots):
                raise FormatError(f"wrong placement mode on frame {number}, depth {d}")
            layer = {**slots.get(d, {}), **e}
            if not layer.get("id") or ("clipDepth" in layer and layer["clipDepth"] <= d):
                raise FormatError(f"invalid placement on frame {number}, depth {d}")
            slots[d] = layer
        yield number, dict(slots)


def validate(movie, types, records):
    """Resolve all static references, including every state of each button."""
    counts = Counter()
    actions = []
    display = set()
    filters_seen = Counter()
    max_depth = 0
    texts = movie["texts"]
    for name, sid in movie["links"].items():
        if sid != 0 and sid not in types:
            raise FormatError(f"invalid linkage {name!r}: {sid}")
    for sid, text in texts.items():
        if "font" in text and types.get(text["font"]) not in (10, 48, 75, 91):
            raise FormatError(f"invalid text font in {sid}")
    for sid, b in movie["buttons"].items():
        for part in b["records"]:
            display.add(part["id"])
            counts["buttonRecords"] += 1
        for state in (1, 2, 4, 8):
            ds = [p["depth"] for p in b["records"] if state & p["states"]]
            if len(ds) != len(set(ds)) or any(d <= 0 for d in ds):
                raise FormatError(f"bad state {state} in button {sid}")
        actions.extend(a["at"] for a in b["actions"])
    for sid, c in movie["clips"].items():
        try:
            for _, slots in replay(c):
                max_depth = max(max_depth, max(slots, default=0))
        except FormatError as exc:
            raise FormatError(f"clip {sid}: {exc}") from exc
        counts["frames"] += c["count"]
        counts["labels"] += len(c["labels"])
        for fr, events in c["frames"].items():
            counts["multiActionFrames"] += int(sum(e["op"] == "action" for e in events) > 1)
            for e in events:
                op = e["op"]
                counts[op] += 1
                if op in ("action", "init"):
                    actions.append(e["at"])
                    if op == "init" and types.get(e["id"]) != 39:
                        raise FormatError(f"missing initializer target in {sid}:{fr}")
                if op == "sound" and "id" in e and types.get(e["id"]) != 14:
                    raise FormatError(f"missing sound in {sid}:{fr}")
                if op == "place":
                    actions.extend(a["at"] for a in e.get("clipActions", ()))
                    if "id" in e:
                        display.add(e["id"])
                    counts["move"] += int(e["move"])
                    counts["replace"] += int(e["move"] and "id" in e)
                    counts["masks"] += int("clipDepth" in e)
                    counts["named"] += int("name" in e)
                    filters_seen.update(f["type"] for f in e.get("filters", ()))
    for sid in display:
        if sid not in types or types[sid] in (10, 14, 48, 75, 91):
            raise FormatError(f"invalid display character {sid}")
    if sorted(actions) != [offset for offset, _ in records] or len(set(actions)) != len(actions):
        raise FormatError("action references differ from source order or alias one another")
    return dict(clips=len(movie["clips"]), characters=len(types), links=len(movie["links"]),
                texts=len(texts), buttons=len(movie["buttons"]), maxDepth=max_depth,
                actionBlocks=len(records), actionBytes=sum(q-p for p, q in records),
                filters=dict(sorted(filters_seen.items())), **counts)


def check_c2(movie):
    """Verify the four campaign label sequences and both weapon timelines."""
    clips, links = movie["clips"], movie["links"]
    section_frames = {}
    arms = {}
    for n, expected in enumerate((3, 7, 16, 24), start=1):
        name = f"stage{n}_bg"
        c = clips[links[name]]
        expected_labels = [f"s{i}" for i in range(1, expected + 1)]
        frames = [c["labels"][key] for key in expected_labels]
        if (list(c["labels"]) != expected_labels or frames[0] != 1 or
                frames != sorted(set(frames)) or frames[-1] > c["count"]):
            raise FormatError(f"invalid section labels in {name}")
        section_frames[name] = frames

    def child(sid, name):
        _, first = next(replay(clips[sid]))
        match = [p["id"] for p in first.values() if p.get("name") == name]
        if len(match) != 1:
            raise FormatError(f"ambiguous or missing {sid}.{name}")
        return match[0]

    for actor in ("player1", "player2"):
        sid = links[actor]
        down, up = child(sid, "down"), child(sid, "up")
        arm = child(up, "r_arm")
        if not {"man", "die1", "die2", "die3"}.issubset(clips[sid]["labels"]):
            raise FormatError(f"no actor poses for {actor}")
        if not {"jump", "stand", "fly"}.issubset(clips[down]["labels"]):
            raise FormatError(f"missing movement states for {actor}")
        weapons = [n for n, slots in replay(clips[arm])
                   if any(s.get("name") == "mc" and s["id"] in clips for s in slots.values())]
        if clips[arm]["count"] != 61 or len(weapons) != 39:
            raise FormatError(f"wrong weapon slots for {actor}")
        arms[actor] = dict(id=sid, down=down, up=up, arm=arm, weaponFrames=weapons)
    if arms["player1"]["weaponFrames"] != arms["player2"]["weaponFrames"]:
        raise FormatError("different weapon layouts for the two players")
    for sid, button_ in movie["buttons"].items():
        states = 0
        for part in button_["records"]:
            states |= part["states"]
        if states != 15:
            raise FormatError(f"button {sid} lacks one or more states")
    return dict(sectionFrames=section_frames, sections=sum(map(len, section_frames.values())),
                players=arms)


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("swf", type=Path)
    p.add_argument("-o", "--out", "--output", type=Path, help="write private timeline JSON")
    p.add_argument("--report", type=Path, help="write an aggregate validation report")
    p.add_argument("--check-c2", action="store_true", help="require all 50 C2 sections and both weapon racks")
    args = p.parse_args()
    outputs = [f.resolve() for f in (args.out, args.report) if f]
    if len(set(outputs)) != len(outputs) or args.swf.resolve() in outputs:
        p.error("choose separate input and output files")
    raw = args.swf.read_bytes()
    movie, types, records = extract(raw)
    stats = validate(movie, types, records)
    if args.check_c2:
        stats.update(check_c2(movie))
    data = json.dumps(movie, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode()
    stats.update(bytes=len(data), inputSHA256=hashlib.sha256(raw).hexdigest(),
                 outputSHA256=hashlib.sha256(data).hexdigest())
    if args.out:
        args.out.parent.mkdir(exist_ok=True, parents=True)
        if not args.out.exists() or args.out.read_bytes() != data:
            args.out.write_bytes(data)
    if args.report:
        args.report.parent.mkdir(exist_ok=True, parents=True)
        args.report.write_text(json.dumps(stats, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    basic = {k: v for k, v in stats.items() if k not in ("sectionFrames", "players")}
    print(json.dumps(basic, ensure_ascii=False))


if __name__ == "__main__":
    main()

