"""Compile C2 host and guest with browser-native co-op. No old multiplayer images."""
import argparse, ast, json, sys, struct
from pathlib import Path
from sources import C2,verify
import actions,timeline
ROOT=Path(__file__).resolve().parents[1]

def resources(tags,owned):
    from gamebuild import partsmap,link_table
    from guestbuild import palettes
    from ownlibrary import symbols
    out={}
    for src in [partsmap()[1]]+([palettes()[1]] if owned is not None else []):
        for stmt in ast.parse(src).body:
            out[stmt.targets[0].attr]=ast.literal_eval(stmt.value)
    links=out['links']=link_table(tags)
    if owned is None:
        sounds={int.from_bytes(d[:2],'little') for k,d in tags if k==14}
        out['daSafeSound']={str(i):k for k,i in links.items() if i in sounds}
        out['daSafeFx']={str(i):'echo'+str(i) for k,i in symbols(tags).items() if k!='player2'}
    else:
        out['ownedLabel']={str(k):1 for k in owned}
        out['assets']={str(i):k for k,i in links.items()}
    return out

def compile_pair(original,tooling,dest):
    import os
    sys.path.insert(0,str(tooling.resolve()/'src'))
    import recipe as r, c2, intensity, ownlibrary as lib
    verify(original,C2)
    c2.initialize(original)
    _,ver,body=r.unpack_swf(original)
    h,tags=r.split_swf_header_and_tags(body)
    assert len(tags[1531][1])==391239
    a,v=r.Recipe(body),r.Recipe(body)
    rect=r.encode_rect(0,11800,0,8000)+bytes([0,35])
    a.lit(rect+h[-2:])
    v.lit(rect+bytes([1,0]))
    records=list(r.records(body,len(h)))
    for j,(k,start,p,b) in enumerate(records):
        if j==1531:v.rawtag(start,p,k,b)
        if j==1534:
            intensity.append(a)
            intensity.append(v,True)
        if j==3271:
            for key,data in lib.passive_effects(tags):
                a.lit(r.encode_swf_tag(key,data))
        intensity.stage(a,start,p,k,b)
        if k==39 and int.from_bytes(b[:2],'little') in lib.masks:
            v.rawtag(start,p,k,b)
        elif k not in (0,1,12,15,26,28,43,45,59,70):
            v.passive(start,p,k,b)
    owned=lib.clones(v,r.records,tags,records)
    for k in (1,0):v.lit(r.encode_swf_tag(k,b''))
    for role,plan in (('host',a),('view',v)):
        # A transient input stream for the original animation compiler. Only
        # the resulting timelines, render data and JavaScript leave this step.
        payload=b''.join(data if off==r.LIT else body[off:off+n] for off,n,data in plan.plan)
        stream=b'FWS'+struct.pack('<BI',ver,len(payload)+8)+payload
        doc=timeline.parse(stream)
        doc['native']={'role':role,'tables':resources(tags,None if role=='host' else owned)}
        js,stats=actions.translate(stream)
        for name in ('coBoot','daAdvance','daApplyHit','c2frame','c2view'):
            if '"'+name+'"' in js:raise ValueError(('Unexpected old multiplayer hook',name))
        folder=dest/role
        folder.mkdir(parents=True,exist_ok=True)
        (folder/'timeline.json').write_text(json.dumps(doc,ensure_ascii=False,separators=(',',':')))
        (folder/'code.js').write_text(js)
        (folder/'actions.js').write_bytes((ROOT/'web/actions.js').read_bytes())
        print(role,len(doc['clips']),stats['entries'],stats['functions'],len(js),flush=True)

if __name__=='__main__':
    source,tools,dest=map(Path,sys.argv[1:])
    if 'steamapps' in str(dest.resolve()).lower():raise ValueError(dest)
    compile_pair(source.read_bytes(),tools,dest)
