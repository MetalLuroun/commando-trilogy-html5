"""Verify supplied inputs and stage exact private copies. Never search an install."""
import hashlib, json, sys, zipfile
from pathlib import Path

C2 = '950b93a7a65f839ef3afc2c5d0197938bc7c7184224dcabede7807ed2d9f4351'
X3 = {name:sha for sha,name in (line.split() for line in Path(__file__).with_name('x3.sha256').read_text().splitlines())}

def verify(raw, digest):
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError('unexpected source revision')
    return raw

def put(path, content):
    path.parent.mkdir(parents=True, exist_ok=True)
    if path.exists():
        if path.read_bytes() != content:
            raise FileExistsError(path)
        return
    with path.open('xb') as f:
        f.write(content)

def import_sources(c2, archive, destination):
    sources={'C2/C2.swf':C2,**X3}
    with zipfile.ZipFile(archive) as z:
        checked={}
        for name,digest in X3.items():
            found=[i for i in z.infolist() if i.filename in (name,'library/'+name)]
            if len(found)!=1 or found[0].file_size>50<<20:
                raise ValueError(name)
            checked[name]=verify(z.read(found[0]),digest)
        checked['C2/C2.swf']=verify(c2.read_bytes(), C2)
        for name, data in checked.items():
            put(destination/name,data)
    return {'inputs':sources, 'bytes':sum(map(len,checked.values())), 'archive':hashlib.sha256(archive.read_bytes()).hexdigest()}

if __name__=='__main__':
    print(json.dumps(import_sources(*map(Path,sys.argv[1:])),indent=2))
