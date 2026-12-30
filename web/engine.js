import {Tree, paint, pick, colorIdentity, probe, inverse, at} from './movie.js'

const alive=o=>o&&!o.__d?.gone
const call=(o,name,...args)=>{if(alive(o)&&typeof o[name]==='function')return o[name](...args)}
class Color{
 constructor(clip){this.clip=clip}
 setRGB(n){this.setTransform({ra:0,ga:0,ba:0,rb:n>>16&255,gb:n>>8&255,bb:n&255})}
 getRGB(){const c=this.getTransform();return c.rb<<16|c.gb<<8|c.bb}
 getTransform(){
    const m=this.clip?.__d?.cx||colorIdentity()
    return {ra:m[0]*100,ga:m[1]*100,ba:m[2]*100,aa:m[3]*100,rb:m[4],gb:m[5],bb:m[6],ab:m[7]}
 }
 setTransform(change){
    if(!this.clip?.__d||!change)return
    const c=Object.assign(this.getTransform(),change)
    this.clip.__d.cx=[c.ra/100,c.ga/100,c.ba/100,c.aa/100,+c.rb,+c.gb,+c.bb,+c.ab].map(v=>Number.isFinite(v)?v:0)
 }
}
class Point{
 constructor(x=0,y=0){this.x=x;this.y=y}
}
class Matrix{
 constructor(a=1,b=0,c=0,d=1,tx=0,ty=0){Object.assign(this,{a,b,c,d,tx,ty})}
 scale(x,y){this.a*=x;this.c*=x;this.tx*=x;this.b*=y;this.d*=y;this.ty*=y}
 translate(x,y){this.tx+=x;this.ty+=y}
 rotate(angle){
  const c=Math.cos(angle),s=Math.sin(angle),{a,b,c:h,d,tx,ty}=this
  Object.assign(this,{a:a*c-b*s,b:a*s+b*c,c:h*c-d*s,d:h*s+d*c,tx:tx*c-ty*s,ty:tx*s+ty*c})
 }
}
class ColorMatrixFilter{
 constructor(m){this.type=6;this.matrix=m}
}
// get_ground_hit samples just one texel from the hidden terrain layer.
// Resolve the same local point instead of painting a new raster on every step.
class BitmapData{
 constructor(w,h,transparent=true,fill=0xffffffff){
   this.width=w;this.height=h;this.transparent=transparent;this.fill=fill
 }
 surface(){
    if(!this.canvas){
      const c=this.canvas=document.createElement('canvas')
      c.width=this.width;c.height=this.height
      this.ctx=c.getContext('2d',{alpha:this.transparent})
      const a=this.transparent?(this.fill>>>24)/255:1
      this.ctx.fillStyle='rgba('+(this.fill>>16&255)+','+(this.fill>>8&255)+','+(this.fill&255)+','+a+')'
      this.ctx.fillRect(0,0,this.width,this.height)
    }
    return this.ctx
 }
 draw(clip,m=new Matrix()){
   if(!clip?.__d)return
   const t=[m.a,m.b,m.c,m.d,m.tx,m.ty]
   if(this.width===2&&this.height===2){
     this.clip=clip;this.transform=inverse(t)
     return
   }
   const ctx=this.surface()
   ctx.save()
   ctx.imageSmoothingEnabled=false
   ctx.transform(...t)
   paint(clip,ctx,clip.__d.engine.art,null,true,true)
   ctx.restore()
 }
 noise(seed,low=0,high=255,channels=7,gray=false){
    const ctx=this.surface(),img=this.pixels??(this.pixels=ctx.createImageData(this.width,this.height))
    const px=img.data,range=Math.max(1,high-low+1)
    const next=()=>{seed=Math.imul(16807,seed||1)>>>0;return low+(seed>>>8)%range}
    for(let j=0;j<px.length;j+=4){
       px[j]=gray||channels&1?next():0
       px[j+1]=gray?px[j]:channels&2?next():0
       px[j+2]=gray?px[j]:channels&4?next():0
       px[j+3]=this.transparent&&channels&8?next():255
    }
    ctx.putImageData(img,0,0)
 }
 getPixel32(x,y){
   if(!this.clip?.__d||x<0||y<0||x>=this.width||y>=this.height)return 0
   const p=at(this.transform,Math.floor(x)+.5,Math.floor(y)+.5)
   const color=probe(this.clip,p[0],p[1],true)
   return color==null?this.fill:(0xff000000|color)>>>0
 }
 getPixel(x,y){return this.getPixel32(x,y)&0xffffff}
 dispose(){this.clip=this.canvas=this.ctx=this.pixels=null}
}
class Silent{
 attachSound(){}
 stop(){}
 start(){}
 setVolume(){}
}
function observer(){
 const all=new Set()
 return {
    addListener(target){if(!target)return false;all.add(target);return true},
    removeListener(target){return all.delete(target)},
    emit(method,...args){for(const o of Array.from(all))call(o,method,...args)}
 }
}
const empty=function(){}
import {installCoop} from './c2/index.js'
export class Engine extends Tree{
 installCoop(){installCoop(this)}
 constructor(data,art,Actions,audio=null,options={}){
   super()
   this.data=data;this.art=art;this.audio=audio
   this.x=295;this.y=200;this.hover=null;this.down=null
   this.bridge=options.bridge||Object.create(null)
   this.cursor=true;this.focused=null
   this.callbacks=Object.create(null)
   this.pressed=new Set();this.lastKey=0;this.lastChar=0
   this.seed=options.seed
   this.missing=new Map();this.onTrace=options.onTrace
   this.timers=new Map();this.timerCount=0
   this.setup()
   this.globals=this.services()
   this.actions=new Actions(this)
   this.start()
 }
 services(){
   const e=this,stores=new Map()
   const ExternalInterface={
     available:true,
     addCallback(name,target,fn){
        if(typeof fn!=='function')return false
        e.callbacks[name]=fn.bind(target)
        return true
     },
     call(name,...args){
        if(Object.hasOwn(e.bridge,name)&&typeof e.bridge[name]==='function')
          return e.bridge[name](...args)
     }
   }
   const Key={...observer(),isDown(n){return e.pressed.has(+n)},getCode(){return e.lastKey},getAscii(){return e.lastChar},
     LEFT:37,UP:38,RIGHT:39,DOWN:40,ENTER:13,ESCAPE:27,SPACE:32,SHIFT:16,CONTROL:17,BACKSPACE:8,TAB:9,DELETEKEY:46}
   const Mouse={...observer(),hide(){const v=e.cursor;e.cursor=false;return +v},show(){const v=e.cursor;e.cursor=true;return +v}}
   const Selection={...observer(),getFocus(){return e.focused?String(e.focused):null},
     setFocus(o){e.focus(o);return true},setSelection(start,end){e.selection=[start,end]}}
   const SharedObject={getLocal(name){
     if(!stores.has(name))stores.set(name,{data:{},flush(){return true},clear(){this.data={}}})
     return stores.get(name)
   }}
   return {MovieClip:this.MovieClip,Sound:this.audio?.soundClass(this.data.links)||Silent,Color,Key,Mouse,Selection,SharedObject,
       Stage:{width:590,height:400,showMenu:false,scaleMode:'noScale',align:'TL',...observer()},
       System:{capabilities:{language:'zh-CN'},security:{allowDomain:empty}},
       TextFormat:class TextFormat{},
       flash:{external:{ExternalInterface},geom:{Matrix,Point},display:{BitmapData},filters:{ColorMatrixFilter}},
       setInterval:(...a)=>this.timer(true,a),setTimeout:(...a)=>this.timer(false,a),
       clearInterval:n=>this.timers.delete(n),clearTimeout:n=>this.timers.delete(n),
       updateAfterEvent:empty}
 }
 timer(repeat,args){
    const target=args.shift(),fn=typeof target==='function'?target:target?.[args.shift()]
    if(typeof fn!=='function')return 0
    const delay=Math.max(1,Math.round((Number(args.shift())||0)*.035)),id=++this.timerCount
    this.timers.set(id,{fn,owner:target===fn?this.root:target,args,delay,repeat,at:this.tick+delay})
    return id
 }
 time(){return Math.round(this.tick*1000/35)}
 random(){
    if(this.seed==null)return Math.random()
    this.seed=(Math.imul(1664525,this.seed)+1013904223)>>>0
    return this.seed/4294967296
 }
 trace(s){this.onTrace?.(String(s))}
 keys(obj){return Object.keys(obj)}
 stopSounds(){this.audio?.stopAll()}
 missingAction(key,receiver,entry){
    const name=String(key)+'@'+(receiver?.__d?.id??'')+':'+entry
    if(this.missing.size<80||this.missing.has(name))this.missing.set(name,(this.missing.get(name)||0)+1)
 }
 api(name,...args){
    const ret=this.callbacks[name]?.(...args)
    this.flush()
    return ret
 }
 focus(o){
    if(typeof o==='string'){
       let t=this.root
       for(const k of o.split(/[.\/]/))if(k&&k!=='_root'&&k!=='_level0')t=t?.[k]
       o=t
    }
    if(!o?.__d||o.__d.gone)o=null
    const prev=this.focused
    if(o===prev)return
    this.focused=o
    this.focusAt=this.tick
    this.selection=null
    call(prev,'onKillFocus',o)
    call(o,'onSetFocus',prev)
    this.globals.Selection.emit('onSetFocus',prev,o)
 }
 type(s){
    const o=this.focused
    if(!alive(o)||o.type!=='input')return
    let text=o.text
    const [a,b]=this.selection||[text.length,text.length]
    if(s==='\b')s='',text=text.slice(0,a===b?Math.max(0,a-1):a)+text.slice(b)
    else text=text.slice(0,a)+s+text.slice(b)
    this.edit(o,text,null)
 }
 edit(o,text,selection){
    if(!alive(o)||o!==this.focused||o.type!=='input')return
    if(o.maxChars>0)text=text.slice(0,o.maxChars)
    this.selection=selection
    this.focusAt=this.tick
    if(text!==o.text){o.text=text;call(o,'onChanged');this.flush()}
 }
 key(code,down,letter=''){
    this.lastKey=code;this.lastChar=letter.length===1?letter.charCodeAt(0):code===13?13:0
    if(down)this.pressed.add(code)
    else this.pressed.delete(code)
    if(down&&(letter.length===1||code===8))this.type(code===8?'\b':letter)
    this.globals.Key.emit(down?'onKeyDown':'onKeyUp')
    this.flush()
 }
 motion(x,y,move=true){
    if(!Number.isFinite(x)||!Number.isFinite(y))return
    this.x=x;this.y=y
    const next=pick(this.root,x,y)
    if(next!==this.hover){
       const last=this.hover;this.hover=next
       if(alive(last)){
          last.__d.state=1
          call(last,this.down?'onDragOut':'onRollOut')
       }
       if(alive(next)){
          next.__d.state=next===this.down?4:2
          if(!this.down||this.down===next)call(next,this.down?'onDragOver':'onRollOver')
       }
    }
    if(move)this.broadcast('onMouseMove')
    this.flush()
 }
 broadcast(name,...args){
    this.globals.Mouse.emit(name,...args)
    const all=Array.from(this.live)
    for(let i=all.length-1;i>=0;i--)call(all[i],name,...args)
 }
 button(down,x=this.x,y=this.y){
    this.motion(x,y,false)
    if(down){
       const target=this.down=this.hover
       this.focus(target?.type==='input'?target:null)
       if(alive(target)){target.__d.state=4;call(target,'onPress')}
       this.broadcast('onMouseDown')
    }else{
       const target=this.down
       this.down=null
       if(alive(target)){
          const inside=this.hover===target
          target.__d.state=inside?2:1
          call(target,inside?'onRelease':'onReleaseOutside')
       }
       this.broadcast('onMouseUp')
    }
    this.flush()
 }
 wheel(delta){this.globals.Mouse.emit('onMouseWheel',delta,this.hover);this.flush()}
 reset(){
   this.pressed.clear()
   if(this.down)this.down.__d.state=1
   this.hover=this.down=null
   this.focus(null)
   this.broadcast('onMouseUp')
   this.flush()
 }
 step(){
   super.step()
   if(this.timers.size){
      for(const [id,t] of this.timers)if(this.tick>=t.at){
        if(t.repeat)t.at+=t.delay
        else this.timers.delete(id)
        if(alive(t.owner))t.fn.apply(t.owner,t.args)
      }
      this.flush()
   }
 }
 draw(ctx,scale=1,tail=0){
   ctx.setTransform(scale,0,0,scale,0,0)
   ctx.imageSmoothingEnabled=false
   ctx.fillStyle='#000';ctx.fillRect(0,0,590,400)
   paint(this.root,ctx,this.art)
   this.poses?.draw(ctx,tail)
 }
}
