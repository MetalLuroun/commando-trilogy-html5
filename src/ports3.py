"""Emit the multiplayer entry points as independent JavaScript modules.
The Haxe source shares the tested projectile, carrier and room protocol math
with the previous build. Its compiler output is only a build-time input.
"""
import os,sys,argparse
from pathlib import Path
from abcjs.reader import ABCFile,extract_abcs
from abcjs.compiler import emit

def run(project,lib,out):
    for p in (project,lib,out):
        if 'steamapps' in str(p.resolve()).lower(): raise ValueError('only the isolated working library')
    sys.path.insert(0,str(project.resolve()/'tools'))
    from assemble import compile_duo,patch,GAMES,verified
    dest=out/'duo'
    dest.mkdir(parents=True,exist_ok=True)
    cache=out/'adapter-build'
    cache.mkdir(parents=True,exist_ok=True)
    def export(data,name):
        q=ABCFile(data)
        src=emit(q,title=name)
        (dest/(name+'.mjs')).write_text(src)
        print(name,len(q.instances),len(q.bodies),len(src),flush=True)
    for game,(file,*_) in GAMES.items():
        verified(lib,file)
        unit,=extract_abcs(lib/file)
        export(patch(unit[1],game)[0],Path(file).stem)
    export(compile_duo(cache/'adapter.swf'),'Adapter')
if __name__=='__main__':run(*map(Path,sys.argv[1:]))
