import {unlock} from './stage.js'

// A game session uses its own native progress store, independent of the
// co-op host and of the randomly assigned loopback address.
async function profile(game) {
  const url='solo-'+game
  const response=await fetch(url,{cache:'no-store'})
  if(!response.ok)throw Error('存档读取失败，未写入新进度')
  const data=await response.json()
  if(data.version!==1||!data.native)throw Error('存档不兼容')
  let revision=data.revision,scheduled=false,writes=Promise.resolve(),last=JSON.stringify(data.native)
  const slots=Object.assign(Object.create(null),data.native)
  let issue='',used=false
  const commit=()=>{
    scheduled=false
    // Booting the original title initializes default key and volume
    // settings. Visiting it en route to an online room is read-only.
    if(issue||!used)return writes
    try{
      const bytes=JSON.stringify(slots)
      if(bytes===last)return writes
      last=bytes
      const native=JSON.parse(bytes)
      writes=writes.then(async()=>{
        if(issue)return
        const req=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json','X-C2-Local':'save'},
          keepalive:bytes.length<48000,body:JSON.stringify({type:'native',revision,native})})
        if(!req.ok)throw Error(req.status===409?'另一窗口已更新存档':'存档写入失败')
        const c=await req.json()
        revision=c.revision
      }).catch(e=>{issue=e.message})
    }catch{issue='单人存档写入失败'}
    return writes
  }
  return {
    interact:()=>{used=true},
    load:key=>slots[key]??(slots[key]={}),
    save:(key,value)=>{slots[key]=value;if(!scheduled){scheduled=true;queueMicrotask(commit)}},
    commit,get issue(){return issue}
  }
}
export function soloSession(ui) {
  const {$,text,show,makePlayer,settings,wipe,menu,volume,notify}=ui
  let surface=null,store=null,token=0,inMenu=false,failed=false
  let paused=false
  function gate(fn){if(surface&&!$('settings').open&&!paused&&!failed)fn(surface)}
  function suspend(){surface?.suspend()}
  function resume(){if(surface&&!paused&&!failed&&!$('settings').open)surface.resume()}
  function fault(error){
    console.error(String(error?.stack??error).slice(0,750))
    failed=true
    suspend();show('soloHold',true)
    text('soloTitle','游戏已暂停')
    show('soloContinue',false)
    text('soloSave','载入中断，原进度已保留')
  }
  function pause(value) {
    if(failed||!surface?.world)return
    paused=value
    if(paused){
      suspend();text('soloTitle','战斗暂停');show('soloContinue',true)
      store?.commit()
    }else resume()
    show('soloHold',paused)
  }
  async function leave(toRoom=false){
    if(!surface)return
    const id=++token
    suspend();wipe()
    if($('settings').open)$('settings').close()
    const old=store
    show('soloHold',false)
    show('soloBack',false)
    $('surface').replaceChildren()
    surface=store=null
    document.body.classList.remove('solo')
    show('field',false)
    await old?.commit()
    if(token!==id)return
    show('leave',false);show('soloSave',false)
    if(toRoom===true){menu();return}
    location.assign('./')
  }
  async function open(game) {
    if(surface)return
    const id=++token,f=settings[game]
    paused=inMenu=failed=false
    wipe();unlock(game,'js')
    show('home',false);show('notice',false);show('field',true)
    document.body.classList.add('solo')
    $('field').style.setProperty('--ratio',f.width/f.height)
    show('leave',true);text('leave','返回首页')
    show('pause',false);show('tuning',false)
    show('soloBack',true)
    const elem=surface=makePlayer()
    $('surface').replaceChildren(elem)
    show('soloSave',true);text('soloSave','正在载入…')
    try{
      const current=await profile(game)
      if(token!==id)return
      store=current
      elem.volume=volume()
      const saveSoon=(o,args,run)=>{const value=run();queueMicrotask(current.commit);return value}
      const hooks=game==='x'?{C2x:{55:saveSoon}}:{C3:{59:saveSoon}}
      await elem.load(game,'js',{load:current.load,save:current.save,failed:fault,hooks,
        progress:(i,n)=>text('soloSave','载入战役　'+i+' / '+n),
        stepped:(world)=>{
          title(world)
          if(world.tick%350===0)current.commit()
          if(current.issue){text('soloSave',current.issue);show('soloSave',true)}
        }})
      if(token!==id)return
      show('soloSave',false);wipe()
    }catch(error){
      if(id!==token)return
      if(!store){notify(error.message);menu();surface=null;document.body.classList.remove('solo')}
      else fault(error)
    }
  }
  const moved=new WeakSet()
  function title(w){
    const isX=w.game==='x',key=isX?3687:116
    const ui=w.root.$children.find(x=>x.$children?.some(y=>y.$symbol?.id===key))
    const panel=ui?.$children.find(y=>y.$symbol?.id===key)
    const button=isX?panel?.playBtn:panel?.start
    const present=!!button?.stage&&ui.visible&&panel.visible&&button.visible&&button.alpha>.26
    // The intro settles start on frame 84, after a scripted slide that
    // replaces the placement matrix on every intermediate drawing.
    if(present&&(isX||panel.currentFrame>=84)&&(!moved.has(button)||button.scaleX>.9)){
      // Keep the native play action and timeline, including menu animation.
      // Reserve one adjacent plate for the online mode.
      const k=isX?.765:.72
      const before=button.getBounds(w.stage)
      if(before.width>50){
        button.scaleX*=k;button.scaleY*=k
        const after=button.getBounds(w.stage)
        const scale=panel.localToGlobal({x:1,y:0}).x-panel.localToGlobal({x:0,y:0}).x
        const sy=panel.localToGlobal({x:0,y:1}).y-panel.localToGlobal({x:0,y:0}).y
        if(scale&&sy){
          button.x+=((isX?219:93)-after.x)/scale
          button.y+=((isX?300:287)-after.y-.5*after.height)/sy
        }
        moved.add(button)
      }
    }
    show('dualTitle',present&&moved.has(button))
    show('soloBack',!present)
    show('options',false)
  }
  $('dualTitle').onclick=async()=>{
    if(!surface||paused||failed)return
    show('dualTitle',false)
    await leave(true)
    show('options',true)
    ui.duo()
  }
  $('soloBack').onclick=()=>pause(true)
  $('soloContinue').onclick=()=>pause(false)
  $('soloExit').onclick=()=>leave()
  const key=(e,b)=>{
    if(!surface||$('settings').open||e.isComposing)return
    if(e.code==='Escape'){
      e.preventDefault()
      if(b&&!e.repeat)pause(!paused)
      return
    }
    gate(p=>{if(b&&(e.key.length===1||e.code==='Enter'))store?.interact();p.key(e,b)})
  }
  addEventListener('keydown',e=>key(e,true),true)
  addEventListener('keyup',e=>key(e,false),true)
  addEventListener('blur',()=>surface?.clearInput())
  addEventListener('pagehide',()=>store?.commit())
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&surface){surface.clearInput();store?.commit();if(!paused)pause(true)}
  })
  $('field').addEventListener('pointerdown',e=>{if(e.button===0&&!e.target.closest('button'))gate(p=>{store?.interact();p.point(e,'mouseDown')})})
  $('field').addEventListener('pointermove',e=>gate(p=>p.point(e,'mouseMove')))
  addEventListener('pointerup',e=>{if(e.button===0&&!e.target.closest('button'))gate(p=>p.point(e,'mouseUp'))})
  $('field').addEventListener('wheel',e=>gate(p=>p.point(e,'mouseWheel',-Math.sign(e.deltaY))),{passive:true})
  return {open,leave,suspend,settingsClosed:resume,sound:mute=>{if(surface)surface.volume=mute?0:.65},get active(){return !!surface}}
}
