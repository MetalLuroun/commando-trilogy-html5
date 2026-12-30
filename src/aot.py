"""Trilogy browser compiler. Emits code only to a private build tree."""
import sys, os, hashlib
from pathlib import Path
from abcjs.reader import ABCFile,extract_abcs
from abcjs.compiler import emit

def generate(files,folder):
    folder.mkdir(parents=True,exist_ok=True)
    if 'steamapps' in str(folder.resolve()).lower():raise ValueError(folder)
    for path in files:
        for i,(name,data) in enumerate(extract_abcs(path)):
            q=ABCFile(data)
            code=emit(q,title=path.stem)
            file=folder/(path.stem+('' if not i else '-'+str(i))+'.mjs')
            file.write_text(code)
            print(file.name,len(q.instances),len(q.bodies),len(code),flush=True)
if __name__=='__main__':generate(list(map(Path,sys.argv[2:])),Path(sys.argv[1]))
