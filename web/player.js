import {Art} from './art.js'
import {AudioBank} from './audio.js'
import {Engine} from './engine.js'

const tickMs=1000/35
let sharedArt,sessionBank,library
// A host may spend several seconds waiting for the guest's loadout.
// Arm Web Audio while the user is actually clicking. Keep the context
// through automatic chapter changes, and release it on leaving the game.
function audioForSession(){
  if(!sessionBank){
    sessionBank=new AudioBank()
    sessionBank.volume=0
  }
  return sessionBank
}
document.addEventListener('click',ev=>{
  if(ev.isTrusted&&ev.target.closest?.('#start,#go,#singleMode'))audioForSession().unlock(ev)
},true)
window.addEventListener('c2-end',()=>{
   sessionBank?.dispose()
   sessionBank=library=null
})
function audioData(bank){
   const load=bank.load.bind(bank)
   return library??=load().catch(e=>{if(sessionBank===bank)library=null;throw e})
}
import {lastFrames} from './shared/poses.js'
const scripts={solo:()=>import('./solo/actions.js'),host:()=>import('./host/actions.js'),view:()=>import('./view/actions.js')}
const handlers=['c2config','c2frame','c2view','c2SoloNew','c2SoloData','c2SoloStore','c2SoloCut','c2SoloReady','c2SoloExit']
const loadArt=()=>sharedArt??=(new Art()).load().catch(e=>{sharedArt=null;throw e})
async function loadTrack(mode){
 const response=await fetch(mode+'/timeline.json',{mode:'same-origin'})
 if(!response.ok)throw Error('Timeline unavailable')
 const data=await response.json()
 if(data.header.rate!==35||data.header.count!==(mode==='view'?1:115)||data.clips[0]?.count!==data.header.count)throw Error('Wrong campaign revision')
 return data
}

export class StagePlayer extends HTMLElement{
 connectedCallback(){
   if(this.events)return
   this.tabIndex=0
   this.closed=false
   this.events=new AbortController()
   this.screen=document.createElement('canvas')
   this.screen.width=590
   this.screen.height=400
   this.screen.setAttribute('aria-label','二战前线 2 游戏画面')
   this.context=this.screen.getContext('2d',{alpha:false})
   this.replaceChildren(this.screen)
   this.bank=audioForSession()
   this.bank.volume=0
   this.active=false
   this.frame=now=>this.advance(now)
   this.backlog=0
   this.last=0
   this.suspended=false
   this.dirty=true
   this.dropped=0
   this.frames=0
 }
 on(target,name,fn,options={}){
    target.addEventListener(name,fn,{...options,signal:this.events.signal})
 }
 arm(){
   const bank=this.bank
   for(const kind of ['pointerdown','click','keydown'])this.on(window,kind,event=>{
     bank.unlock(event)
   },{capture:true})
   bank.unlock(null)
   bank.resume()
 }
 // A real edit control is required to activate Chinese IMEs, paste and
 // selection. The stage still draws the original embedded typeface.
 bindInput(){
   const box=this.editor=document.createElement('input')
   box.type='text'
   box.autocomplete='off'
   box.spellcheck=false
   box.setAttribute('aria-label','角色姓名')
   box.className='c2-name'
   box.hidden=true
   this.append(box)
   const update=()=>{
      if(!this.editing||this.editing!==this.engine?.focused)return
      this.engine.edit(this.editing,box.value,[box.selectionStart,box.selectionEnd])
      this.dirty=true
   }
   this.on(box,'compositionstart',()=>{this.composing=true})
   this.on(box,'compositionend',()=>{this.composing=false;update()})
   this.on(box,'input',update)
   this.on(box,'select',update)
   this.on(box,'keyup',update)
 }
 syncInput(){
    const e=this.engine,o=e.focused,box=this.editor
    if(o?.type!=='input'||o.__d.gone){
       if(this.editing){
          this.composing=false
          this.editing=null
          box.hidden=true
          box.value=''
       }
       return
    }
    if(this.editing!==o){
       this.editing=o
       const b=o.getBounds(e.root)
       box.maxLength=o.maxChars>0?o.maxChars:512
       box.style.left=(100*b.xMin/590)+'%'
       box.style.width=(100*(b.xMax-b.xMin)/590)+'%'
       box.style.top=(100*b.yMin/400)+'%'
       box.style.height=(100*(b.yMax-b.yMin)/400)+'%'
       box.hidden=false
       box.value=o.text
       const n=box.value.length
       box.setSelectionRange(...(e.selection||[n,n]))
       box.focus({preventScroll:true})
    }else if(!this.composing&&box.value!==o.text)box.value=o.text
 }
 message(text){
   if(!this.note){
      this.note=document.createElement('div')
      this.note.setAttribute('role','status')
      this.note.className='c2-notice'
      this.append(this.note)
   }
   clearTimeout(this.noteTimeout)
   this.note.textContent=text
   this.note.hidden=false
   this.noteTimeout=setTimeout(()=>{this.note.hidden=true},2600)
 }
 listen(){
   this.bindInput()
   const canvas=this.screen,engine=this.engine
   const point=e=>{
     const b=canvas.getBoundingClientRect()
     return [(e.clientX-b.left)*590/(b.width||590),(e.clientY-b.top)*400/(b.height||400)]
   }
   const key=event=>{
     if(event.target===this.editor&&event.key!=='Enter')return
     if(event.altKey||event.metaKey||event.ctrlKey||event.isComposing||event.key==='Process')return
     if(!this.active||this.suspended)return
     if(event.key==='Tab'||/^F\d+$/.test(event.key))return
     event.preventDefault()
     engine.key(event.keyCode,event.type==='keydown',event.key)
     this.dirty=true
   }
   this.on(window,'keydown',key)
   this.on(window,'keyup',key)
   this.on(canvas,'contextmenu',e=>e.preventDefault())
   this.on(canvas,'pointerdown',event=>{
     if(event.button||!event.isPrimary)return
     event.preventDefault()
     if(this.note)this.note.hidden=true
     canvas.setPointerCapture(event.pointerId)
     engine.button(true,...point(event))
     this.syncInput()
     if(this.editing)this.editor.focus({preventScroll:true})
     else this.focus({preventScroll:true})
     this.dirty=true
   })
   this.on(canvas,'pointermove',event=>{
     if(!event.isPrimary)return
     engine.motion(...point(event))
     this.dirty=true
   })
   this.on(canvas,'pointerleave',event=>{
     if(!canvas.hasPointerCapture(event.pointerId)){
       engine.motion(...point(event));this.dirty=true
     }
   })
   this.on(canvas,'pointerup',event=>{
     if(event.button||!event.isPrimary)return
     const target=engine.down
     engine.button(false,...point(event))
     const title=engine.root.game_intro
     if(target&&engine.hover===target&&title?._currentframe===1){
        if(target===title.btn_play3)this.message('独立版未接入 Steam 创意工坊。')
        if(target===title.btn_ending)this.message('请从原版合集打开大结局。')
        if(target===title.btn_achieve)this.message('独立版不连接 Steam 成就。')
        if(target===title.btn_leader)this.message('独立版不连接 Steam 排行榜。')
     }
     this.dirty=true
   })
   this.on(canvas,'wheel',event=>{
     event.preventDefault()
     if(event.deltaY)engine.wheel(event.deltaY>0?-1:1)
     this.dirty=true
   },{passive:false})
   const clear=()=>{engine.reset();this.last=0;this.dirty=true}
   this.on(window,'blur',clear)
   this.on(canvas,'pointercancel',clear)
   this.on(document,'visibilitychange',()=>{
      if(document.hidden){clear();this.bank.pause()}
      else if(!this.suspended){this.last=0;this.bank.resume()}
   })
 }
 async load(mode){
   if(!Object.hasOwn(scripts,mode)||this.engine||this.closed)throw Error('Invalid stage')
   this.mode=mode
   this.arm()
   const [art,data,{Actions},audio]=await Promise.all([loadArt(),loadTrack(mode),scripts[mode](),audioData(this.bank)])
   if(this.closed)return
   const bridge=Object.create(null)
   for(const name of handlers)bridge[name]=(...args)=>this.closed?undefined:window[name]?.(...args)
   this.engine=new Engine(data,art,Actions,audio,{bridge})
   if(mode==='solo')this.listen()
   this.active=true
   this.draw()
   this.request()
 }
 request(){
   if(!this.handle&&!this.closed&&!this.suspended)this.handle=requestAnimationFrame(this.frame)
 }
 advance(now){
   this.handle=0
   if(this.suspended||!this.active||this.closed)return
   try{
     if(this.last){
       this.backlog+=Math.max(0,now-this.last)
       // Retain fractional frame time. A delayed tab may catch up only a few
       // steps at once. Never apply a long backlog of held input after blur.
       if(this.backlog>3*tickMs){
           this.dropped+=Math.floor(this.backlog/tickMs)-3
           this.backlog=this.backlog%tickMs+3*tickMs
       }
     }
     this.last=now
     let changed=false
     while(this.backlog+1e-5>=tickMs&&this.active&&!this.suspended&&!this.closed){
       this.backlog-=tickMs
       this.engine.step()
       changed=true
     }
     if((changed||this.dirty)&&!this.closed)this.draw()
     this.request()
   }catch(err){
      this.suspend()
      this.dispatchEvent(new CustomEvent('stageerror',{detail:err}))
      console.error('游戏画面更新失败',err)
   }
 }
 // A separate timeline keeps the original chapter introduction out of
 // simulation time. In particular, enemy AI and pickup timers cannot run
 // while the other machine is still displaying its last few frames.
 async opening(chapter,alive){
    const guest=this.mode==='view'
    const [data,{Actions}]=guest
       ?await Promise.all([loadTrack('host'),scripts.host()])
       :[this.engine.data,{Actions:this.engine.actions.constructor}]
    if(this.closed||!alive())return
    const bridge={openingSeat:guest?2:1,c2config:()=>chapter+',1,0,0,0,0'}
    const story=new Engine(data,this.engine.art,Actions,this.bank,{bridge,seed:chapter})
    this.bank.resume()
    let last=0,budget=tickMs,frame=0
    try{
       while(!this.closed&&alive()){
         const t=await new Promise(requestAnimationFrame)
         if(this.closed||!alive())return
         if(last)budget+=Math.min(3*tickMs,Math.max(0,t-last))
         last=t
         if(budget<tickMs)continue
         while(budget>=tickMs){
            story.step()
            budget-=tickMs
            if(story.root.openingFinished)return
            if(++frame>210)throw Error('Chapter opening did not reach level_start')
         }
         story.draw(this.context)
       }
    }finally{
       if(!this.closed&&this.suspended&&alive())this.bank.pause()
    }
 }
 defeat(done){
    if(!this.engine?.poses?.fallen.some(Boolean)){done();return}
    lastFrames(()=>!this.closed,n=>this.engine.draw(this.context,1,n),35,done)
 }
 draw(){
    this.engine.draw(this.context)
    if(this.mode==='solo'){
       this.syncInput()
       const e=this.engine
       const title=document.getElementById('coopTitle')
       if(title) {
         const intro=e.root.game_intro
         title.hidden=!(intro?._currentframe===1&&intro?.btn_play3&&!intro.__d?.gone&&intro._visible!==false)
       }
       const cursor=!e.cursor?'none':e.hover?.type==='input'?'text':e.hover?'pointer':'default'
       if(this.style.cursor!==cursor)this.style.cursor=cursor
    }
    this.frames++
    this.dirty=false
 }
 callExternalInterface(name,...args){
    if(this.engine&&!this.closed)return this.engine.api(name,...args)
 }
 set volume(v){if(this.bank)this.bank.volume=v}
 get volume(){return this.bank?.volume??0}
 suspend(){
   this.suspended=true
   cancelAnimationFrame(this.handle);this.handle=0
   this.last=0;this.backlog=0
   this.bank?.pause()
 }
 resume(){
   if(this.closed)return
   this.suspended=false
   this.last=0;this.backlog=0
   this.bank?.resume()
   this.request()
 }
 disconnectedCallback(){
   this.closed=true
   clearTimeout(this.noteTimeout)
   this.active=false
   cancelAnimationFrame(this.handle)
   this.handle=0
   this.events?.abort()
   this.bank?.stopAll()
   this.bank?.pause()
   this.events=this.engine=this.bank=null
 }
}
customElements.define('c2-stage',StagePlayer)
