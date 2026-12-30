"""Compile the supplied campaign into static HTML5 data and JavaScript.
Build-time only. Input files and the generated site must stay separate.
"""
import argparse, json, sys, os, struct, zlib, hashlib
from pathlib import Path
import timeline
import actions

HASH='950b93a7a65f839ef3afc2c5d0197938bc7c7184224dcabede7807ed2d9f4351'
def combined(source, plan):
    if hashlib.sha256(source).hexdigest()!=HASH:raise ValueError("Please supply the verified C2 revision")
    if not plan:return source
    buf=zlib.decompress(plan.read_bytes())
    assert buf[:4]==b'C2P1' and buf[4:36]==hashlib.sha256(source).digest()
    version,length,count=struct.unpack_from('<BII',buf,68)
    orig=memoryview(zlib.decompress(source[8:]))
    payload=bytearray(b'FWS'+struct.pack('<BI',version,length))
    pos=77
    for _ in range(count):
        start,n=struct.unpack_from('<II',buf,pos)
        pos+=8
        if start==0xffffffff:
            payload.extend(buf[pos:pos+n]);pos+=n
        else:
            assert start+n<=len(orig)
            payload.extend(orig[start:start+n])
    assert pos==len(buf) and len(payload)==length and hashlib.sha256(payload).digest()==buf[36:68]
    return bytes(payload)

def compile_one(raw,folder):
    folder.mkdir(parents=True,exist_ok=True)
    doc=timeline.parse(raw)
    (folder/'timeline.json').write_text(json.dumps(doc,ensure_ascii=False,separators=(',',':')),encoding='utf-8')
    js,stats=actions.translate(raw)
    (folder/'code.js').write_text(js,encoding='utf-8')
    (folder/'actions.js').write_bytes((Path(__file__).resolve().parents[1]/'web/actions.js').read_bytes())
    print(folder.name,len(doc['clips']),stats['entries'],stats['functions'],len(js),flush=True)

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('source',type=Path)
    parser.add_argument('plans',type=Path)
    parser.add_argument('output',type=Path)
    parser.add_argument('modes',nargs='*',default=['solo','host','view'])
    o=parser.parse_args()
    if 'steamapps' in str(o.output.resolve()).lower():raise ValueError('Use a private output directory')
    raw=o.source.read_bytes()
    for mode in o.modes:
        if mode not in ['solo','host','view','classic']:raise ValueError(mode)
        compile_one(combined(raw,None if mode=='classic' else o.plans/(mode+'.c2p')),o.output/mode)

if __name__=='__main__':main()
