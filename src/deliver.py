"""Verify an unpacked private build, then place a copy in a new local folder."""
from pathlib import Path
import os, argparse, json, shutil, subprocess
from package import verify, digest, NAME, WIN, VERSION, MAC

def deliver(job,target):
    if target.exists() or 'steamapps' in str(target).lower():
        raise ValueError('Use an unused private destination outside Steam')
    report=json.loads((job/'release.json').read_bytes())
    archive=job/(NAME+'-Portable.zip')
    current=job/'stage'/NAME
    if report['version']!=VERSION or report['sha256']!=digest(archive) or report['files']!=verify(current):
        raise ValueError('Unexpected release content')
    target.parent.mkdir(exist_ok=True,parents=True)
    shutil.copytree(current,target)
    shutil.copyfile(archive,target/archive.name)
    for rel in list(report['files'])+[archive.name]:
        if digest(target/rel)!=(report['sha256'] if rel==archive.name else report['files'][rel]):
            raise ValueError('copy verification failed')
    subprocess.run(['codesign','--verify','--strict','--deep',str(target/'CommandoH5.app')],check=True)
    sums={archive.name:report['sha256'], 'CommandoH5.app/Contents/Resources/Campaign.pack':report['files']['CommandoH5.app/Contents/Resources/Campaign.pack'], WIN:report['files'][WIN], MAC:report['files'][MAC]}
    (target/'SHA256.txt').write_text(''.join(v+'  '+k+'\n' for k,v in sums.items()))
    print(report['build'],report['bytes'],report['sha256'])
if __name__=='__main__':
    os.umask(0o077)
    p=argparse.ArgumentParser()
    p.add_argument('job',type=Path)
    p.add_argument('dest',type=Path)
    a=p.parse_args()
    deliver(a.job.resolve(),a.dest.resolve())
