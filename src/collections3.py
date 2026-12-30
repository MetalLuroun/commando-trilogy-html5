"""Offline art, display, text, sound and linkage export for AS3 modules."""
from pathlib import Path
from io import BytesIO
import hashlib, sys, json, struct, time
import timeline, art, audio, sources

def write(path,doc):
    data=doc if isinstance(doc,(bytes,bytearray)) else json.dumps(doc,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
    sources.put(path,data)

def compile_library(source,dest):
    orig=source.read_bytes()
    movie=timeline.fws(orig)
    doc,types,_=timeline.extract(movie)
    data,meta=timeline.header(movie)
    doc['types']=types
    if source.stem in ('C3','C2x'):
        dims=[590,450,35] if source.stem=='C2x' else [608,400,40]
        doc['stage']=dims
    text,images,shapes,fonts,sounds={},{},{},{},{}
    pictures=BytesIO();fontfile=BytesIO();mp3=BytesIO()
    for code,r in data.tags():
        if code not in (2,6,11,14,20,21,22,32,33,35,36,37,46,75,83):continue
        b=movie[r.pos:r.end]
        sid=int.from_bytes(b[:2],'little')
        try:
            if code in (6,20,21,35,36):
                w,h,kind,stream=art.pixels(code,b)
                images[sid]=[w,h,kind,pictures.tell(),len(stream)]
                pictures.write(stream)
            elif code in (2,22,32,83):shapes[sid]=art.shape(code,b)
            elif code==46:shapes[sid]=art.morph(b)
            elif code==75:fonts[sid]=art.font_face(b,fontfile)
            elif code==37:text[sid]=art.edit_text(b)
            elif code in (11,33):text[sid]=art.static_text(code,b)
            elif code==14:
                flags,num,seek=struct.unpack_from('<BIh',b,2)
                assert flags>>4==2
                rate=44100>>(3-((flags>>2)&3))
                channels=1+(flags&1)
                sound=b[9:]
                play,total=audio.mp3_extent(sound,rate,channels,trailing=True)
                sounds[sid]=dict(offset=mp3.tell(),bytes=len(sound),playBytes=play,
                    seek=seek,rate=rate,channels=channels,samples=num,decoded=total)
                mp3.write(sound)
        except Exception as e:raise ValueError((source.stem,code,sid)) from e
    used={p['bitmap'] for shape in shapes.values() for p in shape['p'] if 'bitmap' in p}
    assert used<=images.keys(),sorted(used-images.keys())
    write(dest/'timeline.json',doc)
    write(dest/'index.json',dict(version=1,images=images,shapes=shapes,texts=text,fonts=fonts))
    write(dest/'images.bin',pictures.getvalue())
    write(dest/'fonts.bin',fontfile.getvalue())
    if sounds:
        raw=mp3.getvalue()
        write(dest/'audio/data.bin',raw)
        write(dest/'audio/index.json',dict(version=1,codec='mp3',bytes=len(raw),
            sha256=hashlib.sha256(raw).hexdigest(),sounds=sounds))
    return [len(doc['clips']),len(images),len(shapes),len(text),len(fonts),len(sounds)]

def export(base,dest,names):
    if 'steamapps' in str(dest.resolve()).lower():raise ValueError(dest)
    for name,digest in sources.X3.items():
        src=base/name
        if names and src.stem not in names:continue
        sources.verify(src.read_bytes(),digest)
        started=time.monotonic()
        info=compile_library(src,dest/src.stem)
        print(src.stem,info,round(time.monotonic()-started,1),flush=True)

if __name__=='__main__':export(Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3:])
