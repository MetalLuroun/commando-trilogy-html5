"""Complete the browser's C2 loadout sheet with the movie's own anchors,
Chinese first-issue stamp and glyphs for locked rows and ready cancellation.
The stock panels use a shared registration point, not centered thumbnails.
"""
import base64
import json
import struct


def path_at(data, pos):
    def delta():
        nonlocal pos
        value = shift = 0
        while shift < 35:
            b = data[pos]
            pos += 1
            value |= (b & 127) << shift
            if b < 128:
                return (value >> 1) ^ -(value & 1)
            shift += 7
        raise ValueError('invalid font delta')

    path = []
    x = y = 0
    while data[pos]:
        op = data[pos]
        pos += 1
        if op not in (1, 2, 3):
            raise ValueError('invalid glyph')
        x += delta()
        y += delta()
        path.append(f'{" MLQ"[op]}{x} {y}')
        if op == 3:
            x += delta()
            y += delta()
            path.append(f' {x} {y}')
    return ''.join(path)


def supplement(root):
    art = root / 'art'
    index = json.loads((art / 'index.json').read_bytes())
    ui = json.loads((root / 'sheet.json').read_bytes())
    assets = json.loads((root / 'assets.json').read_bytes())
    frame = json.loads((root / 'solo/timeline.json').read_bytes())['clips']['3302']['frames']
    icons = json.loads((root / 'armory.json').read_bytes())
    anchors = {}
    for item, png in icons.items():
        nodes = [el for el in frame[item] if str(el.get('id')) in index['shapes']]
        if len(nodes) != 1 or nodes[0].get('matrix', [1,0,0,1,0,0]) != [1,0,0,1,0,0]:
            raise ValueError('weapon frame '+item)
        x, y, r, b = index['shapes'][str(nodes[0]['id'])]['b']
        assert (r-x, b-y) == struct.unpack_from('>II',base64.b64decode(png),16)
        anchors[item] = [x, y]
    assert set(anchors) == set(assets['weapons'])
    assets['rack'] = anchors

    width, height, kind, start, count = index['images']['3305']
    assert (width,height,kind) == (21,18,'png')
    with (art/'images.bin').open('rb') as stream:
        stream.seek(start)
        ui['images']['3305'] = base64.b64encode(stream.read(count)).decode('ascii')
    font = (art/'fonts.bin').read_bytes()
    for key, chars in [('3309','?'),('3311','?'),('1457','取消准备')]:
        face = index['fonts'][key]
        letters = ui['faces'][key]
        for i in range(face['count']):
            cp, advance, pos = struct.unpack_from('<HhI',font,face['at']+i*8)
            if chr(cp) in chars:
                letters[chr(cp)] = {'a':advance,'d':path_at(font,pos)}
        if not set(chars) <= letters.keys():
            raise ValueError('missing native letter')
    return {k:json.dumps(v,ensure_ascii=False,separators=(',',':')).encode()
            for k,v in [('sheet.json',ui),('assets.json',assets)]}
