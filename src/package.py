"""Package private native HTML5 clients without the input movie or play data."""
from __future__ import annotations
import argparse, hashlib, json, mmap, os, plistlib, re, shutil, stat, subprocess, zipfile
from pathlib import Path
from prepare import VERSION, APP_UI, CODE, MEDIA, ASSETS, ROLES

from trilogy import PACKS, EXTRA, posters

HERE=Path(__file__).resolve().parent
NAME='CommandoH5-'+VERSION
MAC='CommandoH5.app/Contents/MacOS/CommandoH5'
WIN='CommandoH5.exe'
MENU='先读我.txt'
APP_DATA='CommandoH5.app/Contents/Resources/Campaign.pack'
ALLOWED={APP_DATA,MENU,WIN,MAC,'CommandoH5.app/Contents/Info.plist',
         'CommandoH5.app/Contents/Resources/Duo.icns','CommandoH5.app/Contents/Resources/ThirdParty.txt',
         'CommandoH5.app/Contents/_CodeSignature/CodeResources','许可/第三方许可.txt','许可/GPL-3.0.txt'}
def digest(f):
    h=hashlib.sha256()
    with f.open('rb') as stream:
        for chunk in iter(lambda:stream.read(1<<20),b''):h.update(chunk)
    return h.hexdigest()

def manifest(client):
    files=['classic.html' if f=='index.html' else f for f in APP_UI]+CODE+MEDIA+list(ASSETS.values())+[m+'/'+n for m in ROLES for n in ['actions.js','timeline.json','code.js']]
    files.extend(EXTRA)
    for group in ('avm2','front'):
        files.extend(group+'/'+p.name for p in (HERE.parent/'web'/group).glob('*.js'))
    files.extend(n for n,_ in posters(client.parent))
    for library in PACKS:
        files.append(f'js/{library}.mjs')
        files.extend(f'assets/{library}/{n}' for n in ['index.json','images.bin','fonts.bin','timeline.json'])
        if library in ('C3','C2x','SFX'):
            files.extend(f'assets/{library}/audio/{n}' for n in ['index.json','data.bin'])
    files.extend(f'duo/{name}.mjs' for name in ('C2x','C3','Adapter'))
    return sorted(files)

def check_ui(client):
    folder=client/'ui'
    files=manifest(client)
    assert len(files)==len(set(files))
    expected=set(files)|{'ui.go'}
    assert set(f.relative_to(folder).as_posix() for f in folder.rglob('*') if f.is_file())==expected
    content=(folder/'ui.go').read_text()
    assert content.count('//go:embed ')==1 and '//go:embed '+' '.join(files)+'\n' in content
    h=hashlib.sha256(b'Commando-Trilogy-HTML5-v2')
    for name in sorted(files,key=lambda s:s.split('/')):
        p=folder/name
        assert not p.is_symlink()
        if name in CODE or name in EXTRA or name.startswith(('avm2/','front/')):assert digest(p)==digest(HERE.parent/'web'/name)
        if name.endswith('/actions.js'):assert digest(p)==digest(HERE.parent/'web/actions.js')
        if name.endswith(('.js','.html','.css')):
            s=p.read_text()
            if re.search(r'''(?i)ruffle(?:\.js|-player)|WebAssembly\.|https?://localhost|\.wasm['"]|\.swf['"]''',s):raise ValueError(name)
        h.update(b'\0'+name.encode()+b'\0')
        with p.open('rb') as fh:
            for chunk in iter(lambda:fh.read(1<<20),b''):h.update(chunk)
    return 'CTH5-'+h.hexdigest()[:14]

def binary_check(p, app_data=False):
    with p.open('rb') as f,mmap.mmap(f.fileno(),0,access=mmap.ACCESS_READ) as data:
        assert (p.suffix!='.exe' or data[:2]==b'MZ')
        for token in [b'-----BEGIN PRIVATE KEY-----',b'-----BEGIN EC PRIVATE KEY-----',
                      b'-----BEGIN RSA PRIVATE KEY-----',b'-----BEGIN OPENSSH PRIVATE KEY-----',
                      b'-----BEGIN ENCRYPTED PRIVATE KEY-----',b'ruffle-player',b'ruffle.js',
                      b'wasm-unsafe-eval',str(Path.home()).encode()+b'/']:
            if data.find(token)>=0:raise ValueError(('disallowed content',p.name))
        tokens=[] if app_data else [b'Commando-Trilogy-HTML5-v2']
        if app_data or p.suffix=='.exe':
            tokens += [b"customElements.define('c2-stage'",b'art/images.bin',b'view/code.js',b'solo/code.js',
                       b'assets/C2x/images.bin',b'assets/C3/index.json',b'duo/Adapter.mjs',b'front/room.js']
        else:tokens.append(b'Campaign.pack')
        for key in tokens:
            if data.find(key)<0:raise ValueError((key,p.name))

def verify(tree):
    got={p.relative_to(tree).as_posix() for p in tree.rglob('*') if not p.is_dir()}
    if got!=ALLOWED:raise ValueError(got^ALLOWED)
    assert all(not p.is_symlink() for p in tree.rglob('*'))
    assert os.access(tree/MAC,os.X_OK)
    subprocess.run(['codesign','--verify','--deep','--strict',str(tree/'CommandoH5.app')],check=True)
    assert set(subprocess.check_output(['lipo','-archs',str(tree/MAC)],text=True).split())=={'arm64','x86_64'}
    binary_check(tree/MAC)
    binary_check(tree/WIN)
    binary_check(tree/APP_DATA,True)
    return {k:digest(tree/k) for k in sorted(got)}

def create(lab,version_job,icon,license_file):
    client=lab/'client'
    build=check_ui(client)
    job=lab/'pack'/version_job
    content=job/'stage'/NAME
    app=content/'CommandoH5.app'
    resources=app/'Contents/Resources'
    if job.exists():raise ValueError('Use a new job name')
    resources.mkdir(parents=True)
    (content/MAC).parent.mkdir()
    (content/'许可').mkdir()
    print('HTML5',VERSION,build,flush=True)
    shutil.copyfile(icon,resources/'Duo.icns')
    info=dict(CFBundleDevelopmentRegion='zh_CN',CFBundleDisplayName='二战前线三部曲 H5',
        CFBundleName='二战前线三部曲 H5',CFBundleExecutable='CommandoH5',CFBundleIconFile='Duo.icns',
        CFBundleInfoDictionaryVersion='6.0',CFBundleIdentifier='local.commandor.trilogyh5',
        CFBundleShortVersionString=VERSION,CFBundleVersion=VERSION,CFBundlePackageType='APPL',
        LSMinimumSystemVersion='12.0',LSUIElement=True,NSHighResolutionCapable=True)
    (app/'Contents/Info.plist').write_bytes(plistlib.dumps(info))
    go_env=json.loads(subprocess.check_output(['go','env','-json','GOROOT','GOMODCACHE'],cwd=client))
    gokit=Path(go_env['GOROOT'])/'LICENSE'
    if not gokit.is_file():gokit=gokit.parent.parent/'LICENSE'
    dep=Path(go_env['GOMODCACHE'])/'github.com/coder/websocket@v1.8.17/LICENSE.txt'
    terms=('Go\n\n'+gokit.read_text()+'\n\ngithub.com/coder/websocket v1.8.17\n\n'+dep.read_text())
    (resources/'ThirdParty.txt').write_text(terms)
    (content/'许可/第三方许可.txt').write_text(terms)
    shutil.copyfile(license_file,content/'许可/GPL-3.0.txt')
    note=(HERE/'portable.txt').read_text().replace('@VERSION@',VERSION+'   '+build).replace('exe 。','exe。')
    (content/MENU).write_bytes(note.replace('\n','\r\n').encode('utf-8-sig'))
    # Share one immutable data pack between arm64 and amd64. The Windows
    # executable retains its own embedded copy and runs by itself.
    with zipfile.ZipFile(content/APP_DATA,'x',zipfile.ZIP_STORED) as z:
        for rel in manifest(client):
            z.write(client/'ui'/rel,rel)
    stub=job/'resources.go'
    stub.write_text((HERE/'resources_darwin.go').read_text().replace('EXPECTED_PACK_DIGEST',digest(content/APP_DATA)))
    overlay=job/'mac.json'
    overlay.write_text(json.dumps({'Replace':{str(client/'ui/ui.go'):str(stub)}}))
    for goos,arch,out in [('darwin','arm64',job/'arm64'),('darwin','amd64',job/'amd64'),('windows','amd64',content/WIN)]:
        env=dict(os.environ,CGO_ENABLED='0',GOWORK='off',GOFLAGS='',GOOS=goos,GOARCH=arch)
        args=['go','build','-trimpath','-buildvcs=false','-mod=readonly','-ldflags=-s -w'+(' -H=windowsgui' if goos=='windows' else ''),'-o',str(out),'./cmd/client']
        if goos=='darwin':args[2:2]=['-overlay',str(overlay)]
        subprocess.run(args,cwd=client,env=env,check=True)
        print(goos,arch,out.stat().st_size,flush=True)
    assert build==check_ui(client)
    subprocess.run(['lipo','-create',str(job/'arm64'),str(job/'amd64'),'-output',str(content/MAC)],check=True)
    (content/MAC).chmod(0o755)
    subprocess.run(['codesign','--force','--sign','-','--timestamp=none',str(app)],check=True)
    hashes=verify(content)
    archive=job/(NAME+'-Portable.zip')
    with zipfile.ZipFile(archive,'x',zipfile.ZIP_DEFLATED,compresslevel=5) as out:
        for k in sorted(hashes):
            out.write(content/k,NAME+'/'+k)
    with zipfile.ZipFile(archive) as z:
        assert len(z.namelist())==len(ALLOWED) and set(z.namelist())=={NAME+'/'+k for k in ALLOWED}
        assert z.getinfo(NAME+'/'+MAC).external_attr>>16 & stat.S_IXUSR
        # Stream every file through decompression and compare to its signed
        # source, without retaining another uncompressed copy of the games.
        for rel,sha in hashes.items():
            h=hashlib.sha256()
            with z.open(NAME+'/'+rel) as f:
                for chunk in iter(lambda:f.read(1<<20),b''):h.update(chunk)
            assert sha==h.hexdigest()
    target=job/'windows-alone'
    target.mkdir()
    os.link(content/WIN,target/WIN)
    assert digest(target/WIN)==hashes[WIN]
    report=dict(sha256=digest(archive),version=VERSION,bytes=archive.stat().st_size,build=build,files=hashes)
    (job/'release.json').write_text(json.dumps(report,ensure_ascii=False,indent=2))
    print('PASS',report['bytes'],report['sha256'],flush=True)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    for arg in ('lab','icon','license'):
        p.add_argument(arg,type=Path)
    p.add_argument('job')
    a=p.parse_args()
    if not re.fullmatch(r'[A-Za-z0-9_-]+',a.job):p.error('job')
    if 'steamapps' in str(a.lab.resolve()).lower() or HERE.parent in a.lab.resolve().parents:p.error('separate output lab required')
    create(a.lab.resolve(),a.job,a.icon.resolve(),a.license.resolve())
