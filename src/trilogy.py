"""Stage a single portable H5 client. Only whitelisted generated resources
are served. Source movies, compilers, credentials and play records stay out."""
from pathlib import Path
import argparse, subprocess, os, json, re
from armory import supplement
from prepare import write, replace, APP_FILES, ROOT, VERSION, prepare

LIBRARIES = ('Enemy','Goods','LV1','LV2','LV3','LV4','LV5','SFX','UI')
PACKS = ('C2x','C3',*LIBRARIES)
MENUS = {'c2-plate':('C2',3029),'c2-label':('C2',3033),'c2-lit':('C2',3038),
         'c2-scene':('C2',3002),'c2-logo':('C2',3019),'x-scene':('C2x',762),
         'x-button':('C2x',3666),'x-cast':('C2x',3712),'x-logo':('C2x',3647),'c3-scene':('UI',17),
         'c3-cast':('UI',30),'c3-logo':('UI',89),'button':('UI',93),'wood':('C2',3220)}
EXTRA = ('index.html','home.css','home.js','battle.html','battle.css')
TYPES = {'.css','.html','.js','.mjs','.json','.bin','.png','.jpg'}

def server(s):
    s=replace(s, 'bridge         player.Bridge', '''bridge         player.Bridge
    second player.Bridge
    saves, localSaves campaignFile
    nativeX, native3 campaignStore''')
    s=replace(s,'if path == "campaign" || path == "single-save" {','''if path == "progress" || path == "progress-local" {
      s.serveProgress(w,r)
      return
    }
    if path == "campaign" || path == "single-save" || path == "solo-x" || path == "solo-3" {''')
    s=replace(s,'case "link":','''case "link3":
        s.second.ServeHTTP(w,r)
    case "link":''')
    s=replace(s,'"ready": true,','"ready": true, "titles":3, "edition":"'+VERSION+'",')
    s=replace(s,'map[string]string{".js":','''map[string]string{".mjs":"text/javascript; charset=utf-8",".html":"text/html; charset=utf-8",".jpg":"image/jpeg",".png":"image/png",".js":''')
    s=replace(s,'C2-HTML5-v1','Commando-Trilogy-HTML5-v2')
    s=replace(s,'C2H5-%x','CTH5-%x')
    s=replace(s,'Commando 2  /','Commando Trilogy  /')
    s=replace(s,'s.store.path =','''s.localSaves.path=filepath.Join(*saves,"x3-local.json")
    s.saves.path=filepath.Join(*saves,"x3-duo.json")
    s.nativeX.path=filepath.Join(*saves,"x-single.json")
    s.native3.path=filepath.Join(*saves,"3-single.json")
    s.store.path =''')
    s=replace(s,'ln, e := net.Listen','''s.second.HostKey=s.bridge.HostKey
    s.second.Certificate=s.bridge.Certificate
    s.second.Endpoint=s.bridge.Endpoint
    s.second.Build="X3"+s.bridge.Build[2:]
    ln, e := net.Listen''')
    return replace(s,'s.bridge.Active.Load() == 0','s.bridge.Active.Load() == 0 && s.second.Active.Load() == 0')

def saves(s):
    s=replace(s,'if strings.TrimPrefix(r.URL.Path, s.prefix) == "single-save" {','''switch strings.TrimPrefix(r.URL.Path, s.prefix) {
    case "solo-x":
        store=&s.nativeX
    case "solo-3":
        store=&s.native3
    case "single-save":''')
    return replace(s,'store == &s.soloStore &&','store != &s.store &&')

def posters(lab):
    for name,(pack,key) in MENUS.items():
        base=lab/'c2/web/art' if pack=='C2' else lab/'x3/assets'/pack
        index=json.loads((base/'index.json').read_bytes())
        _,_,kind,start,size=index['images'][str(key)]
        with (base/'images.bin').open('rb') as f:
            f.seek(start)
            data=f.read(size)
        assert len(data)==size and kind in ('png','jpg')
        yield 'menu/'+name+'.'+kind,data

def copy_project(lab,peer):
    c2=lab/'c2/client'
    out=lab/'client'
    ui=out/'ui'
    base=c2/'ui'
    for name in APP_FILES:
        data=(c2/name).read_bytes()
        if name=='cmd/client/main.go':data=server(data.decode())
        if name=='cmd/client/campaign.go':data=saves(data.decode())
        write(out/name,data)
    code=(peer/'app/cmd/client/checkpoint.go').read_text()
    code=replace(code,'if s.saves.path == "" || len(s.bridge.HostKey) != 43 {','''store:=&s.saves
    if strings.TrimPrefix(r.URL.Path,s.prefix)=="progress-local"{store=&s.localSaves}
    if store.path=="" || (store==&s.saves&&len(s.bridge.HostKey)!=43) {''')
    code=replace(code,'s.saves.transact(change)','store.transact(change)')
    write(out/'cmd/client/checkpoint.go',replace(code,'(s *client) serveProgress','(s *local) serveProgress'))
    subprocess.run(['gofmt','-w',*(str(out/'cmd/client'/f) for f in ['campaign.go','main.go','checkpoint.go'])],check=True)
    seen=set()
    def stage(name,b):
        if name in seen or Path(name).suffix not in TYPES or not re.fullmatch('[A-Za-z0-9/_-]+[.][a-z0-9]+',name):
            raise ValueError(name)
        seen.add(name)
        write(ui/name,b)
    extras=supplement(base)
    for item in (base/'ui.go').read_text().split('//go:embed ')[1].splitlines()[0].split():
        b=extras[item] if item in extras else (base/item).read_bytes()
        if item=='index.html':
            item='classic.html'
            b=replace(b.decode(),'<div id="setup" hidden>', '''<div id="setup" hidden>
     <a class="collection" href="./" aria-label="返回三部曲">‹ 三部曲</a>''')
            b=b.replace('<button data-mode="local" class="plate active" aria-pressed="true">本地双打</button>','')
            b=replace(b,'id="singleMode" class="plate">单人游戏','id="singleMode" class="plate">返回标题')
            b=replace(b,'正在载入单人游戏…','正在载入战役…')
            b=replace(b,'<div id="nativePlayer"></div>','<div id="nativePlayer"></div><button class="plate" id="coopTitle" hidden>双人游戏</button>')
        if item=='style.css':
            b+=b'\n'+(ROOT/'web/campaign/armory.css').read_bytes()+b'\n'
            b+=b'\n#play.opening .bars,#play.opening #pause,#play.opening #surface{visibility:hidden}.defeated .counter,.defeated .gun{visibility:hidden}#coopTitle{position:absolute;left:67.65%;top:65.5%;width:31.31cqw;height:6.44cqw;background-image:url(menu/c2-plate.png);image-rendering:pixelated;font-size:3.62cqw;padding:0 2.15cqw .22cqw 0;line-height:1;z-index:4;letter-spacing:.04em;-webkit-text-stroke:.5cqw white}#coopTitle:after{inset:15% 7.5% 16% 22%;clip-path:inset(0 0 0 72%);background:url(menu/c2-label.png) center/100% 100% no-repeat}#coopTitle:is(:hover,:focus-visible):enabled{translate:0 -.16cqw}#coopTitle:is(:hover,:focus-visible):enabled:after{background-image:url(menu/c2-lit.png)}.homeOnline #modes .plate{width:28.8cqw}#coopTitle:not([hidden])~#soloBack,#soloLoading:not([hidden])~#soloBack{display:none}#soloBack{opacity:.2}#soloBack:hover{opacity:1}\n'
            b+=b'\n.collection{z-index:6;position:absolute;right:2%;top:3%;padding:.32em .75em;color:#fff0c6;font:bold clamp(13px,1.25vw,20px) sans-serif;text-decoration:none;text-shadow:1px 2px 2px #000;background:#16130c99;border:1px solid #99855e}.collection:hover,.collection:focus{color:white;background:#50241b}\n'
        stage(item,b)
    for group in ('avm2','front'):
        for p in sorted((ROOT/'web'/group).glob('*.js')):stage(group+'/'+p.name,p.read_bytes())
    for name in EXTRA:stage(name,(ROOT/'web'/name).read_bytes())
    for name,b in posters(lab):stage(name,b)
    def include(name):stage(name,(lab/'x3'/name).read_bytes())
    for pack in PACKS:
        include('js/'+pack+'.mjs')
        for item in ('index.json','images.bin','fonts.bin','timeline.json'):
            include('assets/'+pack+'/'+item)
        if pack in ('C2x','C3','SFX'):
            for item in ('audio/index.json','audio/data.bin'):
                include('assets/'+pack+'/'+item)
    for name in ('C2x','C3','Adapter'):include('duo/'+name+'.mjs')
    write(ui/'ui.go','package ui\n\nimport "embed"\n\n//go:embed '+' '.join(sorted(seen))+'\nvar Files embed.FS\n')
    print('Trilogy',VERSION,len(seen),'files',sum((ui/k).stat().st_size for k in seen),'bytes')
    return out

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--lab',type=Path,default=os.environ.get('TL'))
    p.add_argument('--campaign',type=Path,default=os.environ.get('C2SRC'))
    p.add_argument('--peer',type=Path,default=os.environ.get('ROOT'))
    p.add_argument('--build',action='store_true')
    opt=p.parse_args()
    if not opt.lab or not opt.peer or not opt.campaign:p.error('supply a lab and both source directories')
    lab=opt.lab.resolve()
    if lab in [ROOT,Path.home()] or 'steamapps' in str(lab).lower() or not (lab/'x3/duo/Adapter.mjs').is_file():
        raise ValueError('Use the private trilogy build folder')
    subprocess.run(['node','--disable-warning=ExperimentalWarning',str(ROOT/'src/rules.mjs')],check=True)
    prepare(argparse.Namespace(campaign=opt.campaign,lab=lab/'c2'))
    out=copy_project(lab,opt.peer)
    if opt.build:
        (lab/'bin').mkdir(exist_ok=True)
        subprocess.run(['go','build','-trimpath','-o',str(lab/'bin/CommandoH5'),'./cmd/client'],cwd=out,check=True)
if __name__=='__main__':main()
