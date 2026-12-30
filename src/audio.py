"""Index the user's existing C2 DefineSound MP3 frames for local Web Audio.

No transcoding or generated samples. data.bin is the concatenation of the
original payloads after the SWF SeekSamples field, including any trailing bytes.
"""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import json
from pathlib import Path

if __package__:
    from .timeline import fws, header
else:
    from timeline import fws, header


C2_HASH = "950b93a7a65f839ef3afc2c5d0197938bc7c7184224dcabede7807ed2d9f4351"
LAYER3_KBPS = (0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320)
LSF_KBPS = (0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160)


def require(ok, error):
    if not ok:
        raise ValueError(error)


def mp3_extent(data, rate, channels, trailing=False):
    """Validate all frame boundaries and retain the SWF's native sample clock."""
    pos = samples = 0
    while pos + 4 <= len(data):
        a, b, c, d = data[pos:pos + 4]
        if a != 255 or b & 224 != 224:
            break
        version, index, freq = (b >> 3) & 3, c >> 4, (c >> 2) & 3
        require(version != 1 and b & 6 == 2 and 0 < index < 15 and freq < 3,
                f"invalid MP3 header at {pos}")
        hz = (44100, 48000, 32000)[freq] // {0: 4, 2: 2, 3: 1}[version]
        require(hz == rate and channels == (1 if d >> 6 == 3 else 2),
                f"SWF and MP3 formats disagree at {pos}")
        kbps = (LAYER3_KBPS if version == 3 else LSF_KBPS)[index]
        pos += (144000 if version == 3 else 72000) * kbps // hz + ((c >> 1) & 1)
        samples += 1152 if version == 3 else 576
    # Four original tags have an extra seven-byte trailer. It is part of
    # the private copy but not a frame and is never fed to decodeAudioData.
    tail = len(data) - pos
    require(pos > 0 and (tail == 0 or (trailing and 0<tail<1024) or (tail == 7 and data[pos:pos+3] == b"\xff\x03\x03")),
            f"invalid MP3 extent {pos}/{len(data)}")
    return pos, samples


def extract(raw):
    digest = hashlib.sha256(raw).hexdigest()
    require(digest == C2_HASH, "expected the user-supplied C2.swf revision")
    swf = fws(raw)
    root, _ = header(swf)
    sounds = {}
    stream = bytearray()
    exported = set()
    for kind, tag in root.tags():
        if kind == 56:
            for _ in range(tag.u16()):
                exported.add(tag.u16())
                tag.string()
        if kind != 14:
            continue
        sid, flags, samples = tag.u16(), tag.u8(), tag.u32()
        require(flags >> 4 == 2 and flags & 2 and sid not in sounds, f"invalid sound {sid}")
        seek = tag.i16()
        rate = 44100 >> (3 - ((flags >> 2) & 3))
        channels = 1 + (flags & 1)
        data = memoryview(swf)[tag.pos:tag.end]
        play, count = mp3_extent(data, rate, channels)
        require(samples > 0 and 0 <= seek <= count - samples, f"invalid sample window {sid}")
        sounds[sid] = dict(offset=len(stream), bytes=len(data), playBytes=play,
                           rate=rate, channels=channels, seek=seek, samples=samples)
        stream.extend(data)
    require(len(sounds) == 182 and set(sounds) <= exported, "incomplete C2 sound library")
    index = dict(version=1, codec="mp3", bytes=len(stream),
                 sha256=hashlib.sha256(stream).hexdigest(), sounds=sounds)
    return index, stream


def export(source, directory):
    source, directory = Path(source).resolve(), Path(directory).resolve()
    if "steamapps" in (part.lower() for part in directory.parts):
        raise ValueError("use the private HTML5 work directory")
    index, stream = extract(source.read_bytes())
    directory.mkdir(parents=True, exist_ok=True)
    meta = json.dumps(index, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    outputs = ((directory / "data.bin", stream), (directory / "index.json", meta))
    for path, content in outputs:
        if path.is_symlink() or (path.exists() and path.read_bytes() != content):
            raise ValueError(f"choose a fresh audio directory, {path.name} differs")
    for path, content in outputs:
        if not path.exists():
            with path.open("xb") as f:
                f.write(content)
    sounds = list(index["sounds"].values())
    return dict(sounds=len(sounds), bytes=len(stream), sha256=index["sha256"],
                rates=dict(Counter(item["rate"] for item in sounds)),
                trailers=sum(item["bytes"] > item["playBytes"] for item in sounds))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("-o", "--out", required=True, type=Path)
    args = parser.parse_args()
    print(json.dumps(export(args.source, args.out)))

