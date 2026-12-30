import {paintBitmap} from './bitmap.js'
import {installDuo} from './duo.js'
import {installDifficulty} from './combat.js'
import {Domain} from './domain.js'
import {GameEvent,MouseEvent,KeyboardEvent} from './events.js'
import {nativeDisplay,rectangle} from './display.js'
import {services} from './services.js'
import {Matrix,Point,Rectangle,ColorTransform} from './geometry.js'
import {slots,colors} from '../movie.js'

const ROOT={x:'C2x','3':'C3'}
export const libraries=['UI','SFX','LV1','LV2','LV3','LV4','LV5','Enemy','Goods']
const tickEvents=['enterFrame','frameConstructed','exitFrame']
function walk(c,fn){fn(c);for(const child of c.$children.slice())walk(child,fn)}
const sheet=(p,id)=>p.doc.clips[id]
const defaults=[1,1,1,1,0,0,0,0]

export class World {
  constructor(game,packs,options={}){
    this.game=game;this.packs=packs;this.options=options
    this.main=packs.get(ROOT[game])
    const [width,height,rate]=this.main.doc.stage
    Object.assign(this,{width,height,rate})
    this.tick=0;this.time=0;this.count=0
    this.readyLibraries=new Set()
    this.seed=options.seed??0x23354660
    this.pointer=new Point(width/2,height/2)
    this.timers=new Map();this.nextTimer=0
    this.queue=[];this.watching=new Map()
    this.keys=new Set()
    this.pressed=null;this.hover=null
    this.hooks={...options.hooks}
    this.domain=new Domain(this)
    this.domain.natives(nativeDisplay(this))
    this.domain.natives(services(this))
    const transport=options.transport
    this.domain.natives({'flash.external.ExternalInterface':{
      available:!!transport,
      call(name,...args){
        if(!transport||!['c2config','c2frame','c2view'].includes(name))return ''
        return transport[name](...args)
      }
    }})
    if(this.main.adapter)this.domain.load(this.main.adapter)
    this.stage=new this.classes.Stage(width,height,rate)
    for(const pack of packs.values()) {
      const u=this.domain.load(pack.source)
      u.pack=pack
      if(!pack.names)pack.names=new Map(Object.entries(pack.doc.links).map(([name,id])=>[+id,name]))
    }
    this.resolve=n=>this.domain.resolve(n)
    this.frame=()=>this.step()
    this.registeredLibraries=[...this.packs.keys()].filter(x=>x!==ROOT[this.game])
    this.domain.vars.Math.random=()=>this.random()
    this.domain.vars['flash.utils.getTimer']=()=>this.time|0
    if(game==='x'&&!this.main.adapter){
      // The original hint is baked into an image and asks for Space to
      // buy allies. Space now jumps, B buys allies. Never show a wrong key.
      const prior=this.hooks.C2x?.[1633]
      this.hooks.C2x={...this.hooks.C2x,1633:(panel,args,go,unit)=>{
        const result=prior?prior(panel,args,go,unit):go()
        if(panel.tipMC?.mc?.currentLabel==='space')panel.tipMC.visible=false
        return result
      }}
    }
    if(game==='3') {
      // A one-frame weapon arm never changes frames after the turret is
      // attached. Bind its nested firing movie before the first trigger.
      const prior=this.hooks.C3?.[239]
      this.hooks.C3={...this.hooks.C3,239:(gun,args,go,unit)=>{
        const result=prior?prior(gun,args,go,unit):go()
        const hand=gun._r_hand,mc=hand?.mc
        if(hand?.totalFrames===1&&mc?.totalFrames>1&&!mc.$scripts?.has(1)&&
          hand.$scripts?.has(1)&&hand.$dispatched===hand.$revision)
          this.queue.push({obj:hand,n:1,revision:hand.$revision})
        return result
      }}
    }
    installDifficulty(this)
    if(this.main.adapter&&options.coop!==false)installDuo(this)
  }
  now(){return this.time|0}
  random(){
    let s=this.seed|0
    s^=s<<13;s^=s>>>17;s^=s<<5
    this.seed=s>>>0
    return this.seed/4294967296
  }
  trace=(...a)=>this.options.trace?.(...a)
  delay(ms,fn){const id=++this.nextTimer;this.timers.set(id,{at:this.time+Math.max(1,+ms||0),fn});return id}
  watch(o,name,enable){
    if(!tickEvents.includes(name))return
    if(!this.watching.has(name))this.watching.set(name,new Set())
    const set=this.watching.get(name)
    if(enable)set.add(o);else set.delete(o)
  }
  emit(name){
    for(const o of Array.from(this.watching.get(name)||[])) {
      if(o.hasEventListener(name))o.dispatchEvent(new GameEvent(name))
    }
  }
  mount() {
    this.domain.reset()
    const name=this.main.names.get(0)
    const Document=this.resolve(name)
    this.root=new Document()
    this.root.$root=true
    this.stage.addChild(this.root)
    this.flush()
    return this
  }
  define(C,d){this.options.define?.(C,d,this)}
  before(obj,d,args) {
    const pack=d.unit.pack
    const id=pack?.doc.links[d.name]
    if(id!=null)this.decorate(obj,pack,id,d.name)
    this.options.before?.(obj,d,args,this)
  }
  after(obj,d,args) {
    this.options.after?.(obj,d,args,this)
  }
  symbol(pack,id,link=true){
    const name=pack.names.get(id),doc=pack.doc
    if(link&&name&&this.domain.defs.has(name)){
      const T=this.resolve(name)
      return new T()
    }
    let T=this.classes.Shape
    if(doc.clips[id])T=this.classes.MovieClip
    else if(doc.buttons[id])T=this.classes.SimpleButton
    else if(doc.texts[id])T=this.classes.TextField
    const obj=new T()
    this.decorate(obj,pack,id,name)
    return obj
  }
  decorate(obj,pack,id,name) {
    const doc=pack.doc,art=pack.art
    this.count++
    obj.$symbol={pack,id,name,sound:pack.audio?.sounds?.[id]}
    if(obj instanceof this.classes.Sound) return
    if(obj instanceof this.classes.BitmapData){
      const img=art.bitmap?.(id)
      if(img){obj.$init(img.naturalWidth,img.naturalHeight,true,0);obj.ctx?.drawImage(img,0,0)}
      return
    }
    if(doc.clips[id]){
      const track=doc.clips[id]
      obj.$track=track;obj.$frames=track.count;obj.$timeline=new Map()
      obj.$labels=Object.entries(track.labels).map(([k,n])=>new this.classes.FrameLabel(k,n)).sort((a,b)=>a.frame-b.frame)
      if(!obj.$scripts)obj.$scripts=new Map()
      obj.$first=true;this.seek(obj,1)
    } else if(doc.buttons[id]){
      obj.$buttons=doc.buttons[id].records.map(row=>{
        const c=this.symbol(pack,row.id)
        this.place(c,row);c.$states=row.states
        c.$parent=obj;obj.$children.push(c)
        return c
      })
      obj.$buttonState=1
    } else {
      const b=art.bounds(id)
      obj.$box=rectangle(b)
      if(doc.texts[id]){
        const t=doc.texts[id]
        obj.$text=t.text??''
        obj.$format.size=t.height||12
        obj.$format.align=['left','right','center','justify'][t.align||0]
        if(t.color)obj.$format.color=t.color[0]<<16|t.color[1]<<8|t.color[2]
        obj.$dirty=false
        obj.wordWrap=t.wordWrap;obj.multiline=t.multiline
      }
    }
  }
  place(child,row,old) {
    child.$depth=row.depth
    if(row.name!=null)child.name=row.name
    if(row.matrix&&row.matrix!==old?.matrix)child.$matrix(new Matrix(...row.matrix))
    if(row.cx&&row.cx!==old?.cx)child.$cx=new ColorTransform(...row.cx)
    if(row.ratio!==old?.ratio) {
      child.$ratio=row.ratio
      if(child.$box&&row.ratio){const {pack,id}=child.$symbol; child.$box=rectangle(pack.art.bounds(id,row.ratio))}
    }
    if(row.filters!==old?.filters)child.$filters=row.filters||[]
    if(row.visible!=null&&row.visible!==old?.visible)child.visible=row.visible
    child.$clipDepth=row.clipDepth
    child.$row=row
  }
  seek(obj,n) {
    const track=obj.$track
    if(!track)return
    const state=slots(track,n),pack=obj.$symbol.pack,live=obj.$timeline
    obj.$first=false;obj.$frame=n;obj.$lastTick=this.tick
    const revision=obj.$revision=(obj.$revision||0)+1
    for(const [z,c] of live) {
      const row=state.get(z)
      if(!row||c.$row.first!==row.first||c.$row.id!==row.id) {
        if(c.$row.name&&obj[c.$row.name]===c)obj[c.$row.name]=null
        if(c.parent===obj)obj.removeChild(c)
        live.delete(z)
      }
    }
    for(const [z,row] of state){
      let c=live.get(z)
      if(c?.$row===row)continue
      const prev=c?.$row
      if(!c) c=this.symbol(pack,row.id)
      this.place(c,row,prev)
      if(!prev){
        live.set(z,c)
        const index=obj.$children.findIndex(u=>u.$depth==null||u.$depth>row.depth)
        if(row.name) {
          if(!Reflect.set(obj,row.name,c))Object.defineProperty(obj,row.name,{value:c,writable:true,configurable:true})
        }
        obj.addChildAt(c,index<0?obj.numChildren:index)
      }
    }
    for(const e of track.frames[n]||[]) if(e.op==='sound')pack.bank?.event(e)
    this.queue.push({obj,n,revision})
    if(!this.domain.constructing.length&&!this.inStep&&!this.flushing)this.flush()
  }
  flush(){
    if(this.flushing)return
    this.flushing=true
    try{
      for(let i=0;i<this.queue.length;i++) {
        if(i>=100000)throw Error('Frame scripts did not settle')
        const {obj,n,revision}=this.queue[i]
        if(revision===obj.$revision) {
          obj.$dispatched=revision
          obj.$scripts.get(n)?.call(obj)
        }
      }
    }finally{this.queue.length=0;this.flushing=false}
  }
  step() {
    this.tick++
    this.time+=1000/this.rate
    this.domain.reset()
    this.inStep=true
    try {
      for(const [key,task] of [...this.timers]) if(task.at<=this.time) {
        this.timers.delete(key)
        task.fn()
      }
      this.options.beforeStep?.(this)
      if(this.rules)for(const fn of this.rules.before)fn()
      this.emit('enterFrame')
      const movies=[]
      walk(this.stage,o=>{if(o.$playing&&o.$frames>1&&o.$lastTick!==this.tick)movies.push(o)})
      for(const o of movies)if(o.$playing&&o.$lastTick!==this.tick&&o.stage)
        this.seek(o,o.$frame===o.$frames?1:o.$frame+1)
      this.emit('frameConstructed')
      this.flush()
      this.emit('exitFrame')
      if(this.rules)for(const fn of this.rules.after)fn()
      this.options.afterStep?.(this)
      this.flush()
    }finally{this.inStep=false}
  }
  keyboard(code,down,char=0) {
    if(down)this.keys.add(code);else this.keys.delete(code)
    const e=new KeyboardEvent(down?'keyDown':'keyUp',true,false,char,code)
    ;(this.stage.focus||this.stage).dispatchEvent(e)
    this.flush()
  }
  mouse(type,x,y,delta=0) {
    this.pointer.setTo(x,y)
    let target=this.pick(this.stage,{x,y})||this.stage
    const send=(o,t,related=null)=>{
      if(o)o.dispatchEvent(new MouseEvent(t,!t.startsWith('roll'),false,x,y,related,false,false,false,!!this.pressed,delta))
    }
    if(target!==this.hover) {
      const was=this.hover
      if(was?.$buttons)was.$buttonState=1
      this.hover=target
      send(was,'mouseOut',target);send(was,'rollOut',target)
      if(target?.$buttons)target.$buttonState=2
      send(target,'mouseOver',was);send(target,'rollOver',was)
    }
    if(type==='mouseDown'){this.pressed=target;if(target.$buttons)target.$buttonState=4}
    send(target,type)
    if(type==='mouseUp'){
      const prior=this.pressed
      this.pressed=null
      if(prior?.$buttons)prior.$buttonState=prior===target?2:1
      if(prior===target)send(target,'click')
    }
    this.flush()
    return target
  }
  pick(o,p) {
    if(!o.visible||o.$masked)return null
    if(o.$scroll&&!o.$scroll.containsPoint(p))return null
    if(o.$buttons) {
      if(!o.mouseEnabled||!o.enabled)return null
      for(const c of o.$buttons)if((c.$states&8)&&this.hit(c,local(c,p)))return o
      if(o.hitTestState&&this.hit(o.hitTestState,p))return o
      return null
    }
    if(o.mouseChildren!==false)for(let i=o.$children.length-1;i>=0;i--){
      const child=o.$children[i]
      if(!child.$clipDepth) {
        const item=this.pick(child,local(child,p))
        if(item)return item
      }
    }
    if(o.mouseEnabled&&this.hit(o.hitArea||o,p))return o
    return null
  }
  hit(o,p) {
    if(!o || o.$scroll&&!o.$scroll.containsPoint(p))return false
    if(o.$graphics?.rect?.containsPoint(p))return true
    if(o.bitmapData && (o.bitmapData.getPixel32(p.x,p.y)>>>24))return true
    if(o.$box?.containsPoint(p)){
      const sym=o.$symbol
      if(!sym || !sym.pack.art.query)return true
      return !!sym.pack.art.query(sym.id,p.x,p.y,o.$ratio,true,o.$text)
    }
    for(let i=o.$children.length-1;i>=0;i--){
      const c=o.$children[i]
      if(!c.$clipDepth&&this.hit(c,local(c,p)))return true
    }
    return false
  }
  paint(o,ctx,cx=null,localOnly=false) {
    if(!o||!localOnly&&(!o.visible||o.$masked||o.alpha<=0||this.rules?.hiddenHUD.has(o)))return
    ctx.save()
    try {
      if(!localOnly) {
        const m=o.$m
        if(!Number.isFinite(m.tx+m.ty+m.a+m.d))return
        ctx.transform(m.a,m.b,m.c,m.d,m.tx,m.ty)
        cx=colors(cx,o.$cx.values())
        if(this.rules)cx=this.rules.tint(o,cx)
        if(o.blendMode==='add')ctx.globalCompositeOperation='lighter'
        else if(o.blendMode==='screen'||o.blendMode==='multiply')ctx.globalCompositeOperation=o.blendMode
      }
      if(o.$scroll) {
        const b=o.$scroll
        ctx.beginPath();ctx.rect(0,0,b.width,b.height);ctx.clip();ctx.translate(-b.x,-b.y)
      }
      if(o.$mask) {
        const path=o.$mask.$graphics?.clipPath(o.$mask,o)
        if(path)ctx.clip(path,'evenodd')
        else{
          const b=o.$mask.getBounds(o)
          ctx.beginPath();ctx.rect(b.x,b.y,b.width,b.height);ctx.clip()
        }
      }
      if(o.$graphics?.ops.length)o.$graphics.draw(ctx)
      if(o.bitmapData?.canvas){
        ctx.imageSmoothingEnabled=!!o.smoothing
        paintBitmap(ctx,o.bitmapData,cx)
      }
      if(o.$box) {
        const sym=o.$symbol
        if(o.$format&&(!sym||o.$dirty&&!sym.pack.art.texts?.[sym.id]?.font)) {
          const f=o.$format
          ctx.fillStyle='#'+((f.color??0)&0xffffff).toString(16).padStart(6,'0')
          ctx.globalAlpha=Math.min(1,Math.max(0,cx?.[3]??1))
          ctx.font=(f.bold?'bold ':'')+f.size+'px '+(f.font||'Arial')+',sans-serif'
          ctx.textBaseline='top'
          ctx.textAlign=f.align||'left'
          let y=2+o.$box.y
          const x=o.$box.x+(f.align==='right'?o.width-2:f.align==='center'?o.width/2:2)
          for(const row of o.$text.split(/\r?\n/)){ctx.fillText(row,x,y);y+=+f.size+(f.leading||1)}
        }else if(sym)sym.pack.art.draw(ctx,sym.id,cx,o.$ratio,o.$format?o.$text:undefined)
      }
      let until=0
      for(const c of o.$children) {
        if(until && (c.$depth??1e9)>until){ctx.restore();until=0}
        if(c.$clipDepth) {
          if(until)ctx.restore()
          ctx.save();until=c.$clipDepth
          const b=c.getBounds(o)
          ctx.beginPath();ctx.rect(b.x,b.y,b.width,b.height);ctx.clip()
          continue
        }
        if(c.$states&&!(c.$states&o.$buttonState))continue
        this.paint(c,ctx,cx)
      }
      if(until)ctx.restore()
    } finally {ctx.restore()}
  }
  render(ctx,tail=0) {
    ctx.save()
    const color=this.main.doc.header.background||[0,0,0]
    ctx.fillStyle='rgb('+color.join(',')+')'
    ctx.fillRect(0,0,this.width,this.height)
    this.rules?.collectHUD()
    this.paint(this.stage,ctx)
    this.rules?.drawFalls(ctx,tail)
    this.rules?.overlay(ctx)
    this.rules?.drawHUD(ctx)
    ctx.restore()
    this.options.hud?.(ctx,this)
  }
}
function local(o,p){const m=o.$m.clone();m.invert();return m.transformPoint(p)}
