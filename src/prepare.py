"""Build the private H5 client in a new tree, from the isolated C2 campaign.

The exporter alone reads the supplied source movie. The app serves static JS,
templates, art and audio, with a separate campaign directory for this edition.
"""
import argparse
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VERSION = '0.2.3'
ROLES = ['solo','host','view']
CODE = ['art.js','audio.js','engine.js','movie.js','player.js']
CODE += sorted(str(p.relative_to(ROOT/'web')) for group in ('c2','shared') for p in (ROOT/'web'/group).glob('*.js'))
APP_UI = ['index.html','style.css','core.js','cuts.js','net.js','authority.js',
          'gear.js','campaign.js','solo.js','original.js','play.js','assets.json']
APP_FILES = ['go.mod','go.sum','internal/player/bridge.go','internal/player/relay.crt',
             'internal/transport/wire.go','cmd/client/main.go','cmd/client/start_darwin.go',
             'cmd/client/start_other.go','cmd/client/lock_unix.go','cmd/client/lock_windows.go',
             'cmd/client/campaign.go']
MEDIA = ['art/index.json','art/images.bin','art/fonts.bin','audio/index.json','audio/data.bin']
ASSETS = {'art':'sheet.json','armory':'armory.json'}

def write(path,data):
    if isinstance(data,str):data=data.encode('utf8')
    if path.is_symlink(): raise ValueError(path)
    if path.is_file() and path.stat().st_size==len(data) and path.read_bytes()==data:return
    path.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
    path.write_bytes(data)

def replace(s,a,b):
    if s.count(a)!=1:raise ValueError(('Unexpected upstream version',a,s.count(a)))
    return s.replace(a,b)

def cut(s,start,end,insert=''):
    i=s.index(start)
    j=s.index(end,i+len(start))
    return s[:i]+insert+s[j:]

def main_go(s):
    s=replace(s,'\t"c2duo/internal/game"\n','')
    s=replace(s,'\tlib            game.Library\n','')
    s=replace(s,'\t"io"\n','\t"io"\n\t"io/fs"\n')
    s=replace(s," 'wasm-unsafe-eval'",'')
    s=cut(s,'\tif path == "import"','\tif r.Method != "GET"')
    s=replace(s,'s.lib.Ready()','true')
    s=cut(s,'\tcase "armory", "art":','\n}\nfunc launch',r'''
    default:
        if path == "art" || path == "armory" {
            name := map[string]string{"art":"sheet.json","armory":"armory.json"}[path]
            b, err := ui.Files.ReadFile(name)
            if err != nil {
                http.Error(w,"界面资源读取失败",500)
                return
            }
            w.Header().Set("Content-Type","application/json")
            w.Header().Set("Content-Length",fmt.Sprint(len(b)))
            if r.Method == "GET" {w.Write(b)}
            return
        }
        if path!="" {
            if !fs.ValidPath(path) || strings.ContainsAny(path,"\\") {
                http.NotFound(w,r)
                return
            }
            mime:=map[string]string{".js":"text/javascript; charset=utf-8",".json":"application/json",".css":"text/css; charset=utf-8",".bin":"application/octet-stream"}[filepath.Ext(path)]
            if mime=="" {http.NotFound(w,r);return}
            w.Header().Set("Content-Type",mime)
            w.Header().Set("Cache-Control","private, max-age=86400, immutable")
        }
        s.static.ServeHTTP(w,r)
    }''')
    s=cut(s,'\tio.WriteString(hash, game.BuildID())','\n}\n\nfunc main()',r'''    io.WriteString(hash, "C2-HTML5-v1")
    err:=fs.WalkDir(ui.Files,".",func(name string,entry fs.DirEntry,err error)error {
        if err!=nil{return err}
        if entry.IsDir(){return nil}
        file,err:=ui.Files.Open(name)
        if err!=nil{return err}
        fmt.Fprintf(hash,"\x00%s\x00",name)
        _,err=io.Copy(hash,file)
        file.Close()
        return err
    })
    if err!=nil{panic(err)}
    return fmt.Sprintf("C2H5-%x",hash.Sum(nil)[:7])''')
    s=cut(s,'\tsource := flag.String','\tidle := flag.Duration')
    s=cut(s,'\tif *source == ""','\tbin, _ := os.Executable()')
    s=replace(s,'\tdir := filepath.Dir(bin)\n','')
    s=replace(s,'"saves", "C2"','"saves", "C2-H5-v2"')
    s=cut(s,'\t// Finder starts','\tif !*guest {')
    s=replace(s,'战役 1.4.4','HTML5 '+VERSION)
    return subprocess.run(['gofmt'],input=s.encode(),stdout=subprocess.PIPE,check=True).stdout

def frontend(name,s):
    if name in ('play.js','solo.js','gear.js'):return (ROOT/'web/campaign'/name).read_text()
    if name=='original.js':
        # C2 places the original new-item stamp on first-issue gear too.
        s=replace(s,'this.rank>1&&item.unlock===this.rank','item.unlock===this.rank')
        s=replace(s,"qty.textContent='任务 '+(item.unlock-1)+' 后解锁';",
            "qty.textContent='??? / ???';stockText(name,3309);stockText(qty,3311);")
    if name=='index.html':
        s=replace(s,'战役</title>','HTML5 战役</title>')
        s=replace(s,'<script defer src="ruffle.js">','<script type="module" src="player.js">')
        s=cut(s,'  <section id="locate"',' </main>')
    if name=='authority.js':
        # Mounted pursuit in 2-7, the train in 3-16 and the convoy in
        # 4-6 can pass X=50,000 before the encounter ends. Keep
        # the corresponding authoritative camera for the 64-frame receive
        # window. A late report must use the scene that the guest played.
        s=replace(s,' function ghost(text,origin=0){',""" const pursuit=h=>(h?.[64]===2&&h[2]===7)||(h?.[64]===3&&h[2]===16)||(h?.[64]===4&&h[2]===6)
 const inRangeX=(value,frame,margin,scale=10,limit=500000)=>{
    if(Math.abs(value)<limit)return true
    if(!pursuit(frame))return false
    const x=value/scale+frame[15]/10
    return x>=-margin&&x<=590+margin
 }
 function ghost(text,origin=0,frame){""")
        # The local camera can pan by 170 px. Effects have an additional
        # 500 px drawing margin. Absolute aim accepts ±1200 px from a body.
        s=replace(s,'Math.abs(h[5])<500000','inRangeX(h[5],frame,671)')
        s=replace(s,' function event(t,origin=0){',' function event(t,origin=0,frameAt){')
        s=replace(s,'Math.abs(a[8])<500000','inRangeX(a[8],frameAt(a[7]),171,20)')
        s=replace(s,'this.key=null;this.epoch=-1;', 'this.pursuit=[];this.key=null;this.epoch=-1;')
        s=replace(s,'    envelope(w,meta){',"""    pursuitFrame(tick){
       const h=this.pursuit[tick%65]
       return h&&h[1]===tick&&h[0]===this.epoch?h:null
    }
    envelope(w,meta){""")
        save_header='this.ack=h[22];this.hostInfo=h'
        if s.count(save_header)!=2:raise ValueError('Unexpected authority frame handlers')
        s=s.replace(save_header,save_header+';if(pursuit(h))this.pursuit[h[1]%65]=h')
        s=replace(s,'const origin=climbOrigin(base)','const origin=climbOrigin(base),frame=this.pursuitFrame(u[1])')
        s=replace(s,'Math.abs(u[7])<500000','inRangeX(u[7],frame,171)')
        s=replace(s,'Math.abs(u[15])<60000','inRangeX(u[15],frame,1371,1,60000)')
        # A body can remain off screen while the train or convoy keeps
        # moving. Never apply a fresh position or a new shot on this path.
        # Match the immediately preceding, validated downed pose, including
        # its epoch, section, death, rescue counter, both axes and shots.
        s=replace(s,'this.pursuit=[];this.key=null;', 'this.pursuit=[];this.downPose=null;this.key=null;')
        s=replace(s,'frame=this.pursuitFrame(u[1])',"""frame=this.pursuitFrame(u[1])
          const down=pursuit(frame)&&frame[9]===0&&frame[3]===u[3]&&frame[4]===u[4]
          const held=down&&this.downPose&&[0,2,3,4,7,8,10].every(i=>this.downPose[i]===u[i])""")
        s=replace(s,'inRangeX(u[7],frame,171)','(inRangeX(u[7],frame,171)||held)')
        s=replace(s,'inRangeX(u[15],frame,1371,1,60000)',
                    '(inRangeX(u[15],frame,1371,1,60000)||(held&&Math.abs(u[15]-u[7]/10)<=1201))')
        s=replace(s,'this.latest=u;this.stats.accepted++',
                    'this.downPose=down?u:null;this.latest=u;this.stats.accepted++')
        s=replace(s,'ghost(item,origin)','ghost(item,origin,frame)')
        s=replace(s,'ghost(text,origin)','ghost(text,origin,this.meta.h)')
        s=replace(s,'map(s=>event(s,origin))','map(s=>event(s,origin,t=>this.pursuitFrame(t)))')
        s=replace(s,'const m=event(s,origin);','const m=event(s,origin,t=>this.pursuitFrame(t));')
        # Projectile interception segments are also encoded in tenths.
        s=replace(s,'entry.slice(2,6).every((x,i)=>Math.abs(x+(i%2?origin:0))<500000)',
                    'entry.slice(2,6).every((x,i)=>i%2?Math.abs(x+origin)<500000:inRangeX(x,h,671))')
        s=replace(s,'u[17]>=0&&u[17]<=3','u[17]>=0&&u[17]<=7')
        s=replace(s,'e[1]!==8||base[64]>=3','e[1]!==8||base[64]>=3||base[64]===2&&[6,7].includes(base[2])')
        s=replace(s,'w.stage>=3&&entry.length===5&&entry[0]>0&&[7124,6379,6343,7905,882,7914,3574,8174,8158].includes(entry[2])',
            'entry.length===5&&entry[0]>0&&((w.stage===2&&((w.section===6&&entry[2]===6043)||(w.section===7&&entry[2]===5296)))||(w.stage===3&&[7124,6379,6343].includes(entry[2]))||(w.stage===4&&[7905,882,7914,3574,8174,8158].includes(entry[2])))')
        # A render step may consume two coalesced poses. Carry both sound
        # lists in accepted arrival order, and never replay them on resume.
        s=replace(s,'this.pending.u[11]=0',"this.pending.u[11]=0;this.pending.sounds=''")
        s=replace(s,'this.pending={status:asleep?u.join(\',\'):status,parts,objects,sounds,u}',"""const played=asleep?'':[this.pending?.sounds,sounds].filter(Boolean).join(',').split(',').slice(-24).join(',')
          this.pending={status:asleep?u.join(','):status,parts,objects,sounds:played,u}""")
    if name=='style.css':
        s=s.replace('ruffle-player','c2-stage')
        s+='\nc2-stage,c2-stage canvas{display:block;width:100%;height:100%;outline:none;touch-action:none;image-rendering:pixelated}\n'
        s+="""
c2-stage{position:relative}
.c2-name{position:absolute;opacity:0;pointer-events:none;user-select:text;font-size:3cqw;text-align:center}
.c2-notice{position:absolute;z-index:4;top:3%;left:50%;transform:translateX(-50%);width:max-content;max-width:78%;padding:.8cqw 1.8cqw;color:var(--cream);font-size:2cqw;line-height:1.4;font-weight:700;background:#221a13ec;border:.17cqw solid #c6ab76;box-shadow:var(--press);pointer-events:none}
"""
    if name=='play.js':
        s=replace(s,";show('locate',!info.ready)","")
        s=replace(s,";show('locate',false)","")
        s=replace(s,"'1.4.4 · '","'H5 "+VERSION+" · '")
        s=cut(s,' async function selectFile(){',' async function readWorkshop(){')
        s=cut(s," $('chooseFile').onclick=", " $('workshop').onclick=")
        s=cut(s,"    const style=document.createElement('style');","   }catch(e){console.error(e);fault(g,'游戏加载失败", """    p.addEventListener('stageerror',()=>fault(g,'游戏暂停。请返回首页后重试。'));
    await p.load(g.role==='guest'?'view':'host');
""")
        s=replace(s,'载入超时。请检查浏览器是否启用了 WebAssembly。','载入超时。请重新打开游戏。')
        s=s.replace('原版二代已就绪。','HTML5 版已就绪。')
    if name=='solo.js':
        s=replace(s,'if(!player||!ready||!(e.code', 'if(e.isComposing||e.keyCode===229||player?.composing||!player||!ready||!(e.code')
        s=cut(s,"      const style=document.createElement('style');","      if(player!==p)return;", """      p.addEventListener('stageerror',async()=>{
        if(player!==p)return;
        await leave();
        $('error').textContent='单人战役已暂停，请重新打开游戏。';
      });
      await p.load('solo');
""")
    if name=='play.js':
        s=replace(s,"document.body.classList.remove('active');","document.body.classList.remove('active');window.dispatchEvent(new Event('c2-end'));")
    if name=='solo.js':
        s=replace(s,"old.remove();","old.remove();window.dispatchEvent(new Event('c2-end'));")
    if name in ('solo.js','play.js'):
        s=replace(s,'window.RufflePlayer.newest().createPlayer()',"""document.createElement('c2-stage')""")
        s=s.replace('.ruffle()','').replace('Ruffle','The renderer')
    if name.endswith('.js'):
        s=s.replace('the SWF call stack','the render callback').replace("guest's AS2","guest's")
        s=s.replace('SWF updates','simulation steps').replace('before AS2','before the engine')
    return s

def prepare(o):
    source,lab=o.campaign.resolve(),o.lab.resolve()
    if source==lab or 'steamapps' in str(lab).lower() or lab in [ROOT,Path.home()]:raise ValueError('Use a separate work folder')
    work=lab/'client'
    ui=work/'ui'
    for name in APP_FILES:
        b=(source/'app'/name).read_bytes()
        if name=='cmd/client/main.go':b=main_go(b.decode())
        write(work/name,b)
    for name in APP_UI:
        s=frontend(name,(source/'app/ui'/name).read_text())
        write(ui/name,s)
    for name in CODE:write(ui/name,(ROOT/'web'/name).read_bytes())
    for role in ROLES:
        for name in ('actions.js','timeline.json','code.js'):
            p=(ROOT/'web'/name) if name=='actions.js' else lab/'web'/role/name
            write(ui/role/name,p.read_bytes())
    for name in MEDIA+list(ASSETS.values()):write(ui/name,(lab/'web'/name).read_bytes())
    # Embed only this closed list. Do not include other sessions, keys, sources,
    # browser caches, development telemetry or test fixtures.
    items=APP_UI+CODE+MEDIA+list(ASSETS.values())+[r+'/'+p for r in ROLES for p in ['actions.js','timeline.json','code.js']]
    assert len(items)==len(set(items))
    for name in items:
        if Path(name).suffix not in ['.css','.html','.js','.json','.bin']:raise ValueError(name)
    write(ui/'ui.go','package ui\n\nimport "embed"\n\n//go:embed '+' '.join(items)+'\nvar Files embed.FS\n')
    print('HTML5',VERSION,'assets',len(items),'bytes',sum((ui/k).stat().st_size for k in items))

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('campaign',type=Path)
    p.add_argument('lab',type=Path)
    prepare(p.parse_args())
