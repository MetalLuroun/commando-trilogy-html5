"""Compile the three supplied games and the existing co-op adapters into an
offline HTML5 client. Inputs, game install and output stay separate.
"""
import argparse, os, shutil, subprocess, sys
from pathlib import Path
import prepare, convert, package, sources, json

HERE=Path(__file__).resolve().parent

def cli():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('source',type=Path)
    p.add_argument('campaign',type=Path,help='existing, isolated 1.4.4 changes')
    p.add_argument('lab',type=Path,help='new private output directory')
    p.add_argument('--assets',type=Path,required=True,help='private C2x and C3 library.zip')
    p.add_argument('--peer',type=Path,required=True,help='isolated X/3 adapter sources')
    p.add_argument('--verify',action='store_true',help='read-only verification of a completed build')
    p.add_argument('--package-icon',type=Path,help='also build both clients on macOS')
    p.add_argument('--expect-assets',help='optional build ID for reproducibility checks')
    a=p.parse_args()
    for k in ('source','campaign','lab','assets','peer'):
        setattr(a,k,getattr(a,k).expanduser().resolve())
    if not __debug__:p.error('do not disable Python assertions')
    if any('steamapps' in str(k).lower() for k in [a.lab,a.campaign,a.source,a.assets,a.peer]):p.error('use isolated copies, outside Steam')
    if a.lab.exists()!=a.verify:p.error('use an unused directory to build, or --verify with an existing directory')
    if a.verify and a.package_icon:p.error('verification is read-only')
    if any(x==a.lab or x in a.lab.parents for x in [a.campaign,HERE.parent,a.source,a.assets,a.peer]):p.error('choose an isolated destination')
    if package.digest(a.source)!=convert.HASH:p.error('different C2 source revision')
    if a.package_icon and (sys.platform!='darwin' or a.package_icon.suffix!='.icns' or not a.package_icon.is_file()):
        p.error('the combined release needs a Mac and an existing application icon')
    if a.expect_assets and not a.expect_assets.startswith('CTH5-'):p.error('invalid build ID')
    return a

def run(a):
    os.umask(0o077)
    env=dict(os.environ,CGO_ENABLED='0',GOWORK='off',GOFLAGS='',GOMAXPROCS='2',GOMEMLIMIT='200MiB',GOPROXY='off')
    if a.verify:
        if package.digest(a.assets)!=json.loads((a.lab/'inputs.json').read_text())['archive']:raise ValueError('different archive')
        for rel,digest in {'C2/C2.swf':sources.C2,**sources.X3}.items():
            if package.digest(a.lab/'library'/rel)!=digest:raise ValueError(rel)
        build=package.check_ui(a.lab/'client')
        if a.expect_assets and a.expect_assets!=build:raise ValueError(('build',build,a.expect_assets))
        print('Verified',build)
        return
    lib=a.lab/'library'
    inputs=sources.import_sources(a.source,a.assets,lib)
    (a.lab/'inputs.json').write_text(json.dumps(inputs,indent=2))
    front=a.lab/'c2'
    web=front/'web'
    overlay=a.campaign/'app'
    plans=overlay/'internal/game'
    web.mkdir(parents=True)
    # Keep peak memory bounded. Each compiler pass exits before the next.
    compiler=[sys.executable,'-B']
    subprocess.run(['node','--disable-warning=ExperimentalWarning',HERE/'rules.mjs'],check=True,env=env)
    for script,args in [('art.py',['--source',a.source,'--dest',web/'art']),
                        ('audio.py',[a.source,'-o',web/'audio']),
                        ('convert.py',[a.source,plans,web,'solo']),
                        ('classic2.py',[a.source,a.campaign,web])]:
        subprocess.run(compiler+[HERE/script]+args,check=True,env=env)
    tools=front/'tools'
    (tools/'internal/game').mkdir(parents=True)
    for item in ['art.go','armory.go','lettering.go']:
        shutil.copyfile(plans/item,tools/'internal/game'/item)
    shutil.copyfile(HERE/'menu_source.go',tools/'internal/game/library.go')
    shutil.copyfile(HERE/'menu.go',tools/'menu.go')
    (tools/'go.mod').write_text('module c2duo\n\ngo 1.26\n')
    subprocess.run(['go','run','-mod=readonly','-trimpath','-buildvcs=false','menu.go',a.source,web],
                   check=True,cwd=tools,env=env)
    for item in prepare.CODE+['actions.js']:
        (web/item).parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(HERE.parent/'web'/item,web/item)
    t=a.lab/'x3'
    for script,args in [
            ('aot.py',[t/'js',*(lib/rel for rel in sorted(sources.X3))]),
            ('collections3.py',[lib,t/'assets']),
            ('ports3.py',[a.peer,lib,t]),
            ('trilogy.py',['--lab',a.lab,'--campaign',a.campaign,'--peer',a.peer])]:
        subprocess.run(compiler+[HERE/script]+args,check=True,env=env)
    client=a.lab/'client'
    build=package.check_ui(client)
    if a.expect_assets and a.expect_assets!=build:raise ValueError(('Different assets',build,a.expect_assets))
    print('Content verified',build,flush=True)
    (a.lab/'bin').mkdir()
    if a.package_icon:
        os.environ.update(GOPROXY='off',GOMAXPROCS='2',GOMEMLIMIT='200MiB')
        package.create(a.lab,'private',a.package_icon.resolve(),a.campaign/'LICENSE')
    else:
        subprocess.run(['go','build','-mod=readonly','-trimpath','-buildvcs=false','-ldflags=-s -w',
                        '-o',a.lab/'bin'/('CommandoH5.exe' if sys.platform=='win32' else 'CommandoH5'),'./cmd/client'],
                       check=True,env=env,cwd=client)
    if package.digest(a.source)!=convert.HASH or package.digest(a.assets)!=inputs['archive']:raise ValueError('source changed')

if __name__=='__main__':
    run(cli())
