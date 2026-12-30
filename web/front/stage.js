import {loadPacks,reprofile} from '../avm2/load.js'
import {World} from '../avm2/world.js'
import {AudioBank} from '../audio.js'

let cache=null
const soundNames=game=>game==='x'?['C2x']:['C3','SFX']
function clear() {
  if(cache)for(const bank of cache.banks.values())bank.dispose()
  cache=null
}
function audio(game,profile) {
  if(cache&&cache.game!==game)clear()
  return cache??={game,variants:new Map(),banks:new Map(soundNames(game).map(name=>[name,new AudioBank()]))}
}
export function unlock(game,profile,e){
  for(const bank of audio(game,profile).banks.values())if(!bank.unlocked)bank.unlock(e)
}
export class GameSurface extends HTMLElement {
  constructor(){
    super()
    this.canvas=document.createElement('canvas')
    this.canvas.setAttribute('aria-label','战役画面')
    this.ctx=this.canvas.getContext('2d',{alpha:false})
    this.go=t=>this.frame(t)
    this.live=true;this.until=0
    this.metrics={steps:0,frames:0,cost:0,slow:0}
    this.held=new Set()
    this._volume=.65
    this.gesture=e=>{if(this.live&&this.game)unlock(this.game,this.profile,e)}
  }
  connectedCallback(){
    if(!this.firstChild)this.append(this.canvas)
    for(const name of ['pointerdown','keydown'])window.addEventListener(name,this.gesture,true)
  }
  disconnectedCallback(){
    this.live=false
    if(this.loop)cancelAnimationFrame(this.loop)
    for(const name of ['pointerdown','keydown'])window.removeEventListener(name,this.gesture,true)
    for(const p of this.data?.banks.values()||[])p.stopAll()
    this.clearInput()
    this.world=null;this.data=null;this.options=null
  }
  get volume(){return this._volume}
  set volume(v){
    this._volume=v
    for(const bank of this.data?.banks.values()||[])bank.volume=v
  }
  async load(game,profile,opts){
    this.game=game
    this.profile=profile
    const data=this.data=audio(game,profile)
    this.options=opts
    if(!data.variants.has(profile)){
      const initial=data.variants.values().next().value
      data.variants.set(profile,initial
        ?initial.then(p=>reprofile(game,'./',profile,p))
        :loadPacks(game,'./',(n,total)=>this.live&&opts.progress?.(n,total),profile,data.banks))
    }
    let packs
    try{packs=await data.variants.get(profile)}catch(err){if(cache===data)clear();throw err}
    if(!this.live)return
    for(const bank of data.banks.values()){
      bank.volume=this.volume
      bank.stopAll()
      if(!this.frozen)bank.resume()
    }
    const w=this.world=new World(game,packs,opts)
    this.canvas.width=w.width;this.canvas.height=w.height
    this.ms=1000/w.rate
    w.mount()
    this.draw()
    if(!this.frozen)this.resume()
  }
  suspend(){
    this.frozen=true
    this.clearInput()
    if(this.loop)cancelAnimationFrame(this.loop)
    this.loop=0
    for(const bank of this.data?.banks.values()||[])bank.pause()
  }
  resume(){
    this.frozen=false
    this.until=0
    for(const bank of this.data?.banks.values()||[])bank.resume()
    if(this.live&&this.world&&!this.loop)this.loop=requestAnimationFrame(this.go)
  }
  draw(){
    if(!this.world)return
    this.world.render(this.ctx)
    this.metrics.frames++
  }
  frame(time){
    this.loop=0
    if(!this.live||this.frozen||!this.world)return
    try{
      if(!this.until||time-this.until>this.ms*6)this.until=time
      const now=performance.now()
      let advanced=0
      while(time+.12>=this.until&&advanced<3&&!this.frozen&&this.live){
        this.until+=this.ms
        this.world.step()
        this.metrics.steps++;advanced++
        this.options.stepped?.(this.world)
      }
      if(advanced&&this.live){
        this.draw()
        const spent=performance.now()-now
        this.metrics.cost+=spent
        if(spent>this.ms)this.metrics.slow++
      }
    }catch(e){
      this.suspend()
      this.options?.failed?.(e)
      return
    }
    if(this.live&&!this.frozen&&!this.loop)this.loop=requestAnimationFrame(this.go)
  }
  point(e,type,delta=0){
    if(this.profile!=='js'||this.frozen||!this.world)return
    const w=this.world,b=this.canvas.getBoundingClientRect()
    if(b.width<=0||b.height<=0)return
    const x=(e.clientX-b.left)*w.width/b.width,y=(e.clientY-b.top)*w.height/b.height
    try {
      w.mouse(type,x,y,delta)
      if(type==='mouseDown'&&w.pressed?.type==='input')w.stage.focus=w.pressed
    }catch(err){this.suspend();this.options.failed?.(err)}
  }
  key(e,b){
    if(this.profile!=='js'||this.frozen||!this.world||e.ctrlKey||e.metaKey||e.altKey)return
    const w=this.world,focus=w.stage.focus
    const typing=focus?.type==='input'&&focus.stage
    if(b&&typing){
      if(e.key==='Backspace')focus.text=Array.from(focus.text).slice(0,-1).join('')
      else if(e.key.length===1&&focus.text.length<(focus.maxChars>0?focus.maxChars:16))focus.text+=e.key
    }
    const code=typing?e.keyCode:e.code==='Space'?87:
      w.game==='x'&&e.code==='KeyB'?32:e.keyCode
    if(!code||code>255)return
    if(!typing&&e.repeat)return
    if(e.code==='Space'||/^(Arrow|Key|Digit)/.test(e.code))e.preventDefault()
    if(b)this.held.add(code);else this.held.delete(code)
    try{w.keyboard(code,b,e.key.length===1?e.key.charCodeAt(0):0)}
    catch(err){this.suspend();this.options.failed?.(err)}
  }
  clearInput(){
    if(this.profile!=='js'||!this.world)return
    const w=this.world
    for(const k of this.held)try{w.keyboard(k,false)}catch{}
    this.held.clear()
    if(w.pressed)try{w.mouse('mouseUp',-8,-8)}catch{}
  }
}
customElements.define('game-surface',GameSurface)
export function makePlayer(){return document.createElement('game-surface')}
