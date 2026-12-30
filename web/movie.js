// Display-list geometry for the C2 HTML5 build. Matrices are in CSS pixels.
export const identity=()=>[1,0,0,1,0,0]
export const colorIdentity=()=>[1,1,1,1,0,0,0,0]
const deg=180/Math.PI, rad=1/deg
export function matrix(A,B){
 if(!A)return B
 if(!B)return A
 return [A[0]*B[0]+A[2]*B[1],A[1]*B[0]+A[3]*B[1],
         A[0]*B[2]+A[2]*B[3],A[1]*B[2]+A[3]*B[3],
         A[0]*B[4]+A[2]*B[5]+A[4],A[1]*B[4]+A[3]*B[5]+A[5]]
}
export function colors(A,B){
 if(!A)return B
 if(!B)return A
 return [A[0]*B[0],A[1]*B[1],A[2]*B[2],A[3]*B[3],
         A[0]*B[4]+A[4],A[1]*B[5]+A[5],A[2]*B[6]+A[6],A[3]*B[7]+A[7]]
}
export function inverse(m){
 const [a,b,c,d,x,y]=m,k=a*d-b*c
 if(!k)return [0,0,0,0,1e8,1e8]
 return [d/k,-b/k,-c/k,a/k,(y*c-x*d)/k,(x*b-y*a)/k]
}
export function at(m,x,y){
 return [x*m[0]+y*m[2]+m[4],x*m[1]+y*m[3]+m[5]]
}
const quant=v=>Math.round(v*20)/20
const angle=x=>{x%=360;return x>180?x-360:x<-180?x+360:x}
const active=o=>o?.__d&&!o.__d.gone
function update(d){
 d.version++
 d.engine.stamp++
 for(let a=d.parent; a&&a.__d.box!==undefined; a=a.__d.parent)a.__d.box=undefined
}
export function world(o){
 const d=o.__d
 if(d.cacheStamp===d.engine.stamp)return d.world
 d.cacheStamp=d.engine.stamp
 return d.world=d.parent?matrix(world(d.parent),d.m):d.m
}
const merge=(b,x,y,X,Y)=>b?[Math.min(x,b[0]),Math.min(y,b[1]),Math.max(X,b[2]),Math.max(Y,b[3])]:[x,y,X,Y]
export function boundsIn(b,m){
 if(!b)return null
 const x=m[4]+m[0]*b[0]+m[2]*b[1],y=m[5]+m[1]*b[0]+m[3]*b[1]
 const w=b[2]-b[0],h=b[3]-b[1]
 const u=m[0]*w,v=m[2]*h,k=m[1]*w,l=m[3]*h
 return [x+Math.min(u,0)+Math.min(v,0),y+Math.min(k,0)+Math.min(l,0),
         x+Math.max(u,0)+Math.max(v,0),y+Math.max(k,0)+Math.max(l,0)]
}
export function bounds(o){
 const d=o.__d
 if(d.box!==undefined)return d.box
 let b=null
 if(d.bitmap)b=[0,0,d.bitmap.width,d.bitmap.height]
 else if(d.kind==='text')b=d.text.bounds
 else if(d.kind==='shape')b=d.engine.art.bounds(d.id,d.ratio)
 else{
   for(const c of d.kids.values()){
      const q=boundsIn(bounds(c),c.__d.m)
      if(q)b=merge(b,...q)
   }
 }
 return d.box=b
}
export function list(o) {
 const d=o.__d
 return d.order??(d.order=[...d.kids.values()].sort((a,b)=>a.__d.depth-b.__d.depth))
}
function transform(d,t){
 d.m=t.slice()
 d.sx=Math.hypot(t[0],t[1])
 d.sy=Math.hypot(t[2],t[3])
 if(t[0]*t[3]<t[1]*t[2]){if(t[0]<0)d.sx*=-1;else d.sy*=-1}
 d.rot=d.sx?angle(Math.atan2(t[1]/d.sx,t[0]/d.sx)*deg):0
 d.skew=d.sy?angle(Math.atan2(-t[2]/d.sy,t[3]/d.sy)*deg)-d.rot:0
 update(d)
}
function reshape(d){
 const a=d.rot*rad,b=a+d.skew*rad
 d.m[0]=Math.cos(a)*d.sx
 d.m[1]=Math.sin(a)*d.sx
 d.m[2]=-Math.sin(b)*d.sy
 d.m[3]=Math.cos(b)*d.sy
 update(d)
}
function rename(o,name){
 const d=o.__d,p=d.parent
 if(p&&d.name&&p[d.name]===o)delete p[d.name]
 d.name=name
 if(p&&name&&d.kind!=='shape'&&name!=='__proto__'){
   // Name lookup is case-sensitive in this revision of the game.
   if(!(name in p)||p[name]?.__d||p[name]===undefined||p[name]===null)
      Object.defineProperty(p,name,{value:o,writable:true,enumerable:true,configurable:true})
 }
}
function covers(b,x,y){return b&&x>=b[0]&&x<=b[2]&&y>=b[1]&&y<=b[3]}
export function probe(o,x,y,pixel=false){
 const d=o.__d
 if(d.gone||!covers(bounds(o),x,y))return null
 if(d.bitmap)return pixel?null:1
 if(d.kind==='shape'||d.kind==='text'){
   if(pixel)return d.engine.art.pixel(d.id,x,y,d.ratio,d.kind==='text'?o.text:undefined)
   return d.engine.art.hit(d.id,x,y,d.ratio,d.kind==='text'?o.text:undefined)?1:null
 }
 const items=list(o)
 for(let i=items.length-1;i>=0;i--){
    const c=items[i],t=c.__d
    if(d.kind==='button'&&t.stateMask&&!(t.stateMask&8))continue
    const m=t.m,det=m[0]*m[3]-m[1]*m[2]
    if(!det)continue
    const u=x-m[4],v=y-m[5]
    const result=probe(c,(u*m[3]-v*m[2])/det,(v*m[0]-u*m[1])/det,pixel)
    if(result!==null&&result!==undefined)return result
 }
 return null
}
function collision(a,b){
 const p=boundsIn(bounds(a),world(a)),q=boundsIn(bounds(b),world(b))
 return !!(p&&q&&p[0]<q[2]&&p[1]<q[3]&&q[0]<p[2]&&q[1]<p[3])
}
export function textValue(o){
 const d=o.__d
 const v=d.text?.variable
 if(v){
   const parts=v.split('.')
   let q=d.parent
   for(const k of parts)q=q?.[k]
   if(q!=null&&typeof q!=='object')return String(q)
 }
 return d.value||''
}
function textSet(o,value){
 const d=o.__d
 d.value=value==null?'':String(value)
 if(d.text?.variable){
   const path=d.text.variable.split('.')
   const key=path.pop()
   let p=d.parent
   for(const k of path)p=p?.[k]
   if(p&&key!=='__proto__')p[key]=d.value
 }
}
function plain(t){
 return String(t??'').replace(/<br\s*\/?\s*>/gi,'\n').replace(/<[^>]*>/g,'').replace(/&(?:amp|lt|gt|quot|nbsp);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&nbsp;':' '})[x])
}
const noFrame={count:1,frames:{},labels:{}}
export class Clip {
 constructor(engine,id=-1,parent=null,depth=0){
    const {clips,texts,buttons}=engine.data
    const track=clips[id]??noFrame
    const kind=id<0||clips[id]?'movie':texts[id]?'text':buttons[id]?'button':'shape'
    const d={id,engine,parent,depth,kind,track,kids:new Map(),order:null,name:'',frame:0,frameChange:-1,auto:kind==='movie'&&track.count>1,
        clipDepth:0,ratio:0,state:1,visible:true,sx:1,sy:1,rot:0,skew:0,m:identity(),cx:null,box:undefined,
        serial:++engine.serial,version:1,gone:false,born:engine.tick,authored:false,last:null,filters:null,enabled:true}
    Object.defineProperty(this,'__d',{value:d})
    if(kind==='text'){
      d.text=texts[id]
      d.value=d.text.html?plain(d.text.text):d.text.text||''
      d.html=d.text.text
      d.readonly=d.text.readOnly
      d.maxChars=d.text.maxLength||0
    }
    if(kind==='movie'||kind==='button')engine.live.add(this)
 }
 get __avmClip(){return this.__d.kind==='movie'}
 get _name(){return this.__d.name}
 set _name(n){rename(this,String(n))}
 get _parent(){return this.__d.parent??undefined}
 get _root(){return this.__d.engine.root}
 get _global(){return this.__d.engine.globals}
 get _target(){return this===this._root?'/':(this._parent?._target||'').replace(/\/$/,'')+'/'+this._name}
 get _url(){return 'local://campaign/'}
 get _visible(){return this.__d.visible}
 set _visible(n){this.__d.visible=!!(+n)}
 get _alpha(){return (this.__d.cx?.[3]??1)*100}
 set _alpha(n){
   if(!Number.isFinite(+n))return
   const d=this.__d
   if(!d.cx&&+n===100)return
   d.cx=(d.cx||colorIdentity()).slice()
   d.cx[3]=Math.trunc(+n*2.56)/256
 }
 get _x(){return this.__d.m[4]}
 get _y(){return this.__d.m[5]}
 set _x(n){if(Number.isFinite(+n)){const d=this.__d,v=quant(+n);if(d.m[4]!==v){d.m[4]=v;update(d)}}}
 set _y(n){if(Number.isFinite(+n)){const d=this.__d,v=quant(+n);if(d.m[5]!==v){d.m[5]=v;update(d)}}}
 get _rotation(){return this.__d.rot}
 set _rotation(n){if(Number.isFinite(+n)){const d=this.__d;d.rot=angle(+n);reshape(d)}}
 get _xscale(){return this.__d.sx*100}
 set _xscale(n){if(Number.isFinite(+n)){this.__d.sx=n/100;reshape(this.__d)}}
 get _yscale(){return this.__d.sy*100}
 set _yscale(n){if(Number.isFinite(+n)){this.__d.sy=n/100;reshape(this.__d)}}
 get _currentframe(){return this.__d.frame||1}
 get _totalframes(){return this.__d.track.count||1}
 get _framesloaded(){return this._totalframes}
 get _xmouse(){const e=this.__d.engine;return quant(at(inverse(world(this)),e.x,e.y)[0])}
 get _ymouse(){const e=this.__d.engine;return quant(at(inverse(world(this)),e.x,e.y)[1])}
 get _width(){const b=boundsIn(bounds(this),this.__d.m);return b?(b[2]-b[0]):0}
 get _height(){const b=boundsIn(bounds(this),this.__d.m);return b?(b[3]-b[1]):0}
 set _width(n){const w=this._width;if(w)this._xscale*=n/w}
 set _height(n){const h=this._height;if(h)this._yscale*=n/h}
 get filters(){return this.__d.filters||[]}
 set filters(n){this.__d.filters=Array.isArray(n)&&n.length?n:null}
 get enabled(){return this.__d.enabled}
 set enabled(v){this.__d.enabled=!!v}
 get _quality(){return 'HIGH'}
 set _quality(v){}
 getDepth(){return this.__d.depth}
 getInstanceAtDepth(n){return this.__d.kids.get(+n)}
 getNextHighestDepth(){
   let k=-1
   for(const n of this.__d.kids.keys())if(n>k)k=n
   return k+1
 }
 stop(){this.__d.auto=false}
 play(){this.__d.auto=true}
 nextFrame(){this.gotoAndStop(Math.min(this._totalframes,this._currentframe+1))}
 prevFrame(){this.gotoAndStop(Math.max(1,this._currentframe-1))}
 gotoAndStop(frame){this.__d.engine.jump(this,frame,false)}
 gotoAndPlay(frame){this.__d.engine.jump(this,frame,true)}
 getBounds(other=this){
   if(!other?.__d)other=this
   const m=this===other?identity():matrix(inverse(world(other)),world(this))
   const b=boundsIn(bounds(this),m)||[0,0,0,0]
   return {xMin:b[0],yMin:b[1],xMax:b[2],yMax:b[3]}
 }
 globalToLocal(p){if(p)[p.x,p.y]=at(inverse(world(this)),p.x,p.y).map(quant)}
 localToGlobal(p){if(p)[p.x,p.y]=at(world(this),p.x,p.y).map(quant)}
 hitTest(x,y,shape=false){
   if(this.__d.gone)return false
   if(x?.__d)return active(x)&&collision(this,x)
   if(!Number.isFinite(+x)||!Number.isFinite(+y))return false
   const m=world(this)
   if(!shape)return !!covers(boundsIn(bounds(this),m),+x,+y)
   const [u,v]=at(inverse(m),+x,+y)
   return probe(this,u,v)!=null
 }
 attachBitmap(bitmap,depth){
   const d=this.__d
   if(!active(this)||!bitmap?.surface||!Number.isInteger(depth))return
   bitmap.surface()
   const clip=d.engine.create(this,-2,depth,'')
   d.engine.live.delete(clip)
   clip.__d.kind='bitmap';clip.__d.bitmap=bitmap
 }
 createEmptyMovieClip(name,depth){return this.__d.engine.attach(this,-1,name,depth)}
 attachMovie(name,alias,depth,init){
   const e=this.__d.engine,id=e.data.links[name]
   if(id==null){e.missingAction('attach:'+name,this);return undefined}
   return e.attach(this,id,alias,depth,init)
 }
 duplicateMovieClip(name,depth,init){
   const d=this.__d,p=d.parent
   if(!p||d.gone)return undefined
   return d.engine.attach(p,d.id,name,depth,init,this)
 }
 removeMovieClip(){if(this.__d.depth>=0&&this._parent)this.__d.engine.detach(this)}
 swapDepths(to){
   const d=this.__d,p=d.parent
   if(!p||d.gone)return
   const q=p.__d,t=to?.__d?to.getDepth():+to
   if(!Number.isInteger(t)||t===d.depth||to?.__d&&to._parent!==p)return
   const other=q.kids.get(t)
   if(other){q.kids.set(d.depth,other);other.__d.depth=d.depth;other.__d.authored=false}
   else q.kids.delete(d.depth)
   q.kids.set(t,this);d.depth=t;d.authored=false;q.order=null
 }
 addProperty(name,get,set){
   const a={configurable:true,enumerable:true}
   if(typeof get==='function')a.get=get
   if(typeof set==='function')a.set=set
   if(!a.get&&!a.set)return false
   Object.defineProperty(this,name,a);return true
 }
 setMask(mask){
   const d=this.__d
   if(d.mask?.__d.maskFor===this)d.mask.__d.maskFor=null
   d.mask=null
   if(!mask?.__d||mask===this||!active(mask))return
   const old=mask.__d.maskFor
   if(old)old.__d.mask=null
   d.mask=mask;mask.__d.maskFor=this
 }
 get text(){return this.__d.kind==='text'?textValue(this):this.__d.value}
 set text(v){textSet(this,v)}
 get htmlText(){return this.__d.html??this.text}
 set htmlText(v){this.__d.html=String(v);textSet(this,plain(v))}
 get length(){return this.__d.kind==='text'?this.text.length:this.__d.length}
 set length(n){this.__d.length=n}
 get textWidth(){return this.__d.engine.art.layout(this.__d.id,this.text).caret?.width||0}
 get textHeight(){return this.__d.engine.art.layout(this.__d.id,this.text).caret?.height||0}
 get maxChars(){return this.__d.maxChars||0}
 set maxChars(v){this.__d.maxChars=v}
 setTextFormat(...args){this.__d.format=args.at(-1)}
 getTextFormat(){return {...this.__d.format}}
 setNewTextFormat(v){this.setTextFormat(v)}
 replaceSel(s){this.text+=s}
 get type(){return this.__d.kind==='text'?(this.__d.readonly?'dynamic':'input'):this.__d.type}
 set type(v){if(this.__d.kind==='text')this.__d.readonly=v==='dynamic';else this.__d.type=v}
 toString(){return this._parent?this._parent.toString()+'.'+this._name:'_level0'}
 valueOf(){return this.toString()}
}

// A timeline frame is represented by an immutable set of placements. Unchanged
// placements share the same records. Scripted transforms survive unrelated
// keyframes, and a seek does not run any scripts from skipped frames.
export function slots(track,n){
 let cache=track.cache
 if(!cache){cache=track.cache=[new Map()]}
 while(cache.length<=n){
    const f=cache.length
    let before=cache[f-1],next=before
    for(const row of track.frames[f]||[]){
      if(row.op!=='place'&&row.op!=='remove')continue
      if(next===before)next=new Map(before)
      const depth=row.depth-16384
      if(row.op==='remove'){next.delete(depth);continue}
      const prev=row.move?next.get(depth):null
      const x={...prev,...row}
      x.first=prev&&(!row.id||prev.id===row.id)?prev.first:f
      next.set(depth,x)
    }
    cache.push(next)
 }
 return cache[n]
}
function applyPlacement(o,row,prev){
 const d=o.__d
 if(row.name!==prev?.name&&row.name!=null)rename(o,row.name)
 if(row.matrix!==prev?.matrix&&row.matrix)transform(d,row.matrix)
 if(row.cx!==prev?.cx&&row.cx)d.cx=row.cx
 if(row.ratio!==prev?.ratio){d.box=undefined;d.ratio=row.ratio??0;update(d)}
 if(row.filters!==prev?.filters)d.filters=row.filters??null
 if(row.visible!==prev?.visible&&row.visible!=null)d.visible=!!row.visible
 // A newly attached background can seek directly to any 590px panel.
 // Its authored first-frame script hides g, but later panels can replace
 // that instance. Treat the named collision layer as nonvisual on every
 // placement, including the script-free copy used by the remote client.
 if(d.name==='g'&&d.engine.terrain.has(d.parent?.__d.id))d.visible=false
 d.clipDepth=row.clipDepth?row.clipDepth-16384:0
 d.blend=row.blend
 d.authored=true
 d.last=row
}
export class Tree {
 constructor(){
   this.tick=0;this.serial=0;this.stamp=1;this.live=new Set()
   this.inits=new Set();this.queue=[];this.queueStart=0;this.executing=false
   // The campaign wraps attachMovie on its prototype. Isolate that prototype
   // per playthrough, including when returning from a previous session.
   this.MovieClip=class MovieClip extends Clip{}
 }
 setup(){
   this.terrain=new Set(Object.entries(this.data.links).filter(([k])=>/^stage[1-4]_bg$/.test(k)).map(([,id])=>id))
   this.root=new this.MovieClip(this,0)
   this.root.__d.name='_level0'
 }
 detach(o){
   if(!active(o))return
   const d=o.__d,p=d.parent
   if(p){
      const t=p.__d
      if(d.name&&p[d.name]===o)delete p[d.name]
      if(t.kids.get(d.depth)===o)t.kids.delete(d.depth)
      t.order=null;t.box=undefined
      update(t)
   }
   this.retire(o)
 }
 retire(o){
   const d=o.__d
   if(d.gone)return
   if(d.mask)o.setMask(null)
   if(d.maskFor)d.maskFor.setMask(null)
   d.gone=true;this.live.delete(o)
   for(const c of d.kids.values())this.retire(c)
   d.kids.clear();d.order=null;d.parent=null;d.box=null
   if(this.focused===o)this.focus(null)
   if(typeof o.onUnload==='function')o.onUnload()
 }
 create(p,id,depth,name){
   const previous=p.__d.kids.get(depth)
   if(previous)this.detach(previous)
   const child=new this.MovieClip(this,id,p,depth)
   const t=p.__d
   t.kids.set(depth,child)
   t.order=null;t.box=undefined;update(t)
   if(child.__d.kind!=='shape')rename(child,name??('instance'+child.__d.serial))
   return child
 }
 begin(o){
   const d=o.__d
   if(d.kind==='button'){
     for(const [index,row] of this.data.buttons[d.id].records.entries()){
       const child=this.create(o,row.id,-16384+row.depth*8+index,null)
       applyPlacement(child,row)
       child.__d.stateMask=row.states
       this.begin(child)
     }
     return
   }
   if(d.kind==='movie')this.jump(o,1,d.auto)
   if(typeof o.onLoad==='function')this.queue.push({o,callback:'onLoad'})
 }
 attach(p,id,name,depth,init,source){
   depth=Math.trunc(+depth)
   if(!Number.isInteger(depth)||!active(p)||depth>1048575||depth< -16384)return undefined
   const o=this.create(p,id,depth,String(name))
   if(source){
     transform(o.__d,source.__d.m)
     o.__d.cx=source.__d.cx
     o.__d.visible=source.__d.visible
     o.__d.filters=source.__d.filters
   }
   if(init&&typeof init==='object')for(const k of Object.keys(init))if(!k.startsWith('__'))Reflect.set(o,k,init[k])
   this.begin(o)
   return o
 }
 jump(o,where,playing){
    const d=o.__d
    if(d.gone||d.kind!=='movie')return
    const clip=d.track
    let target=typeof where==='string'&&Object.hasOwn(clip.labels,where)?clip.labels[where]:Math.trunc(+where)
    if(!(target>=1))return
    target=Math.min(clip.count||1,target)
    d.auto=playing
    if(d.frame===target)return
    d.frame=target;d.frameChange=this.tick
    const edits=clip.frames[target]||[]
    const state=slots(clip,target)
    for(const [key,kid] of d.kids){
       const q=kid.__d
       if(q.authored&&!state.has(key))this.detach(kid)
    }
    const added=[]
    for(const [depth,row] of state){
       let c=d.kids.get(depth)
       if(c?.__d.last===row)continue
       if(c?.__d.authored&&c.__d.id===row.id&&c.__d.last?.first===row.first){
           applyPlacement(c,row,c.__d.last)
       }else{
          c=this.create(o,row.id,depth,row.name)
          applyPlacement(c,row)
          added.push(c)
       }
    }
    if (this.decorating || d.passive) {
       d.passive=true;d.auto=false
       for(const c of added){c.__d.passive=true;this.begin(c)}
       return
    }
    // Initialization blocks are queued once before regular frame actions.
    for(const e of edits)if(e.op==='init'&&!this.inits.has(e.at)){
       this.inits.add(e.at);this.queue.push({o,at:e.at})
    }
    for(const e of edits){
      if(e.op==='action')this.queue.push({o,at:e.at,frame:target})
      if(e.op==='sound')this.audio?.event(e)
    }
    if(o===this.root && target===1 && this.data.native && !this.session)
      this.queue.push({o,frame:target,coop:true})
    for(const c of added)this.begin(c)
 }
 flush(){
   if(this.executing)return
   this.executing=true
   try{
     while(this.queueStart<this.queue.length){
       if(this.queueStart>24000)throw Error('Cannot settle frame '+this.tick)
       const q=this.queue[this.queueStart++],o=q.o
       if(!active(o)||q.frame&&q.frame!==o.__d.frame)continue
       if(q.at!=null)this.actions.run(q.at,o)
       else if(q.coop)this.installCoop()
       else if(q.callback&&typeof o[q.callback]==='function')o[q.callback]()
     }
   }finally{
      this.executing=false
      this.queueStart=0;this.queue.length=0
   }
 }
 start(){
   this.begin(this.root)
   this.flush()
 }
 step(){
   this.tick++
   const actors=Array.from(this.live)
   for(let i=actors.length-1;i>=0;i--){
      const o=actors[i],d=o.__d
      if(d.gone||d.passive)continue
      if(typeof o.onEnterFrame==='function')this.queue.push({o,callback:'onEnterFrame'})
      if(d.auto&&d.frameChange!==this.tick&&d.track.count>1)
         this.jump(o,d.frame===d.track.count?1:d.frame+1,true)
   }
   this.flush()
 }
}
export function addMask(o,ctx,art){
 const d=o.__d
 ctx.save();ctx.transform(...d.m)
 if(d.kind==='shape'||d.kind==='text')art.addPath(ctx,d.id,d.ratio)
 else for(const c of list(o))addMask(c,ctx,art)
 ctx.restore()
}
export function paint(o,ctx,art,cx=null,filters=true,local=false){
 const d=o.__d
 if(d.gone||!d.visible||d.maskFor)return
 const mix=local?null:colors(cx,d.cx)
 if(mix&&mix[3]<=0&&mix[7]<=0)return
 const leaf=d.kind==='shape'||d.kind==='text'
 ctx.save()
 if(!local)ctx.transform(...d.m)
 function render(c){
   if(d.bitmap){
     if(d.bitmap.canvas){
       c.globalAlpha*=mix?Math.max(0,Math.min(1,mix[3]+mix[7]/255)):1
       c.drawImage(d.bitmap.canvas,0,0)
     }
     return
   }
   if(leaf){
     const text=d.kind==='text'?{text:o.text,textColor:o.textColor}:undefined
     art.draw(c,d.id,mix,d.ratio,text)
     if(text&&!d.readonly&&d.engine.focused===o){
       const caret=art.layout(d.id,text).caret
       if(caret){
          const [r,g,b]=d.text.color
          const [start,end]=d.engine.selection||[]
          const left=caret.stops[start]??caret.x,right=caret.stops[end]??caret.x
          if(left!==right){
             c.fillStyle='rgba(255,221,107,.26)'
             c.fillRect(left,caret.y,right-left,caret.height)
          }else if((d.engine.tick-d.engine.focusAt)%35<19){
             c.fillStyle='rgb('+r+','+g+','+b+')'
             c.fillRect(Math.round(left),Math.round(caret.y),1,Math.ceil(caret.height))
          }
       }
     }
     return
   }
   let masks=null
   for(const child of list(o)){
      const q=child.__d
      if(q.stateMask&&!(q.stateMask&d.state))continue
      while(masks?.length&&masks.at(-1)<q.depth){c.restore();masks.pop()}
      if(q.clipDepth){
        c.save()
        c.beginPath()
        addMask(child,c,art)
        c.clip()
        ;(masks??=[]).push(q.clipDepth)
      }else if(q.mask){
        c.save();c.beginPath();addMask(q.mask,c,art);c.clip()
        paint(child,c,art,mix,filters)
        c.restore()
      }else paint(child,c,art,mix,filters)
   }
   if(masks)while(masks.length){c.restore();masks.pop()}
 }
 if(filters&&d.filters?.length&&art.filtered&&bounds(o))art.filtered(ctx,d.filters,bounds(o),render)
 else render(ctx)
 ctx.restore()
}
export function pick(o,x,y){
 const d=o.__d
 if(d.gone||!d.visible||!d.enabled||d.clipDepth||d.maskFor)return null
 if(d.mask&&!d.mask.hitTest(x,y,true))return null
 if(d.kind==='text'&&!d.readonly&&o.hitTest(x,y))return o
 if(d.kind==='button'||o.onPress||o.onRelease||o.onRollOver||o.onReleaseOutside){
    if((o.hitArea?.__d?o.hitArea:o).hitTest(x,y,true))return o
 }
 const rows=list(o)
 for(let i=rows.length-1;i>=0;i--){
   const c=rows[i]
   if(c.__d.kind==='shape'||c.__d.stateMask&&!(c.__d.stateMask&d.state))continue
   const found=pick(c,x,y)
   if(found)return found
 }
 return null
}

