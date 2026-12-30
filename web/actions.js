// Runtime services for code.js. The animator supplies objects, sound, input,
// a clock and a random source. Only ordinary JS functions run here.
import {entries, summary} from './code.js'

export {summary}
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k)
const objectLike=o=>o!==null&&(typeof o==='object'||typeof o==='function')
// Keep application prototypes isolated from movie-side property hooks.
// Each host owns a separate MovieClip class, including its writable prototype.
const shared=new WeakSet([Math,JSON,Reflect])
for(const builtin of [Object,Function,Array,Boolean,Date,Error,Number,String,RegExp]){
  shared.add(builtin)
  shared.add(builtin.prototype)
}
const writable=obj=>objectLike(obj)&&!shared.has(obj)
const propNames=['_x','_y','_xscale','_yscale','_currentframe','_totalframes','_alpha','_visible',
  '_width','_height','_rotation','_target','_framesloaded','_name','_droptarget','_url','_highquality',
  '_focusrect','_soundbuftime','_quality','_xmouse','_ymouse']
const pathName=/[.:/]/
const MAX_ARGS=8192
function count(n) {
  n=Math.trunc(+n)
  if(!(n>=0&&n<=MAX_ARGS))throw new RangeError('Invalid action argument count')
  return n
}

function decorateArgs(args,callee,caller) {
  Object.defineProperties(args,{callee:{value:callee},caller:{value:caller}})
  return args
}

// The only use in this movie is hiding EventDispatcher and SWFBridge methods
// from for-in. Respect the other AVM1 flags on ordinary user properties, too.
function setFlags(obj,names,set,clear=0) {
  if(!writable(obj))return
  const list=names==null?Object.keys(obj):String(names).split(',')
  for(const key of list) {
    const d=Object.getOwnPropertyDescriptor(obj,key)
    if(!d||!d.configurable)continue
    const flags=(((d.enumerable?0:1)|(d.writable?0:4))&~clear)|set
    d.enumerable=!(flags&1)
    d.configurable=!(flags&2)
    if('writable' in d)d.writable=!(flags&4)
    Object.defineProperty(obj,key,d)
  }
}

// The legacy outer-shell connection has no external endpoint in the H5
// player. A host may supply its own in-process adapter via globals.
class DetachedConnection {
  connect(){return false}
  send(){return false}
  close(){}
}
function addProperty(name,getter,setter) {
  if(!writable(this)||typeof getter!=='function'||name==null||name==='__proto__')return false
  return Reflect.defineProperty(this,name,{
    get:getter,set:typeof setter==='function'?setter:undefined,configurable:true,enumerable:true
  })
}

export class Actions {
  constructor(host) {
    this.host=host
    this.globals=host.globals??(host.globals=Object.create(null))
    const g=this.globals
    const defaults={Array,Boolean,Date,Error,Number,Object,String,NaN,Infinity,undefined,
      isNaN,isFinite,parseInt,parseFloat,escape,unescape,ASSetPropFlags:setFlags,LocalConnection:DetachedConnection,
      random:n=>this.random(n),getTimer:()=>this.time(),trace:s=>this.trace(s)}
    for(const k in defaults)if(!(k in g))g[k]=defaults[k]
    const math=g.Math||Math
    if(math===Math) {
      g.Math=Object.create(Math)
      Object.defineProperty(g.Math,'random',{value:()=>this.unit(),configurable:true})
    }
    this.stats={runs:0,calls:0,bindings:0,steps:0,peakDepth:0,missing:0}
    this.depth=0
    this.caller=undefined
    this.limit=host.actionLoopLimit??1000000
    this.maxDepth=host.actionDepthLimit??240
    this.allowTrace=typeof host.missingAction==='function'
    this.lastEntry=0
  }

  has(at) {return own(entries,at)}
  run(at,target=this.host.root) {
    if(!this.has(at))throw new RangeError('Unknown timeline action '+at)
    const f={target,local:target,outer:null,receiver:target,entry:true}
    this.stats.runs++
    this.lastEntry=at
    this.enter()
    try {return entries[at](this,f,[])}
    finally {this.depth--}
  }
  enter() {
    if(!this.depth)this.budget=this.limit
    if(this.depth>=this.maxDepth)throw new RangeError('Action nesting limit at '+this.lastEntry)
    if(++this.depth>this.stats.peakDepth)this.stats.peakDepth=this.depth
  }
  loop(at) {
    this.stats.steps++
    if(--this.budget<0)throw new RangeError('Action loop limit at '+at)
  }
  time() {return Math.trunc(this.host.time?.()??performance.now())}
  unit() {return this.host.random?.()??Math.random()}
  random(n) {n=Math.trunc(+n);return n>0?Math.floor(this.unit()*n):0}
  trace(s) {this.host.trace?.(String(s))}
  stopSounds() {this.host.stopSounds?.()}
  isClip(value) {
    if(!objectLike(value))return false
    if(value===this.host.root||value.__avmClip)return true
    if(this.host.isClip)return !!this.host.isClip(value)
    const clip=this.globals.MovieClip
    return typeof clip==='function'&&clip!==Object&&!!clip.prototype&&value instanceof clip
  }
  type(v) {
    if(v===null)return 'null'
    return this.isClip(v)?'movieclip':typeof v
  }
  instance(v,ctor) {
    if(ctor===this.globals.MovieClip&&ctor!=null)return this.isClip(v)
    if(typeof ctor!=='function'||!ctor.prototype||v==null)return false
    return v instanceof ctor
  }
  cast(ctor,v) {return this.instance(v,ctor)?v:null}

  // Missing members and calls on a removed clip are normal during a frame
  // change. Keep the Flash result (undefined) without swallowing JS errors
  // from a real host method.
  get(obj,key) {
    if(obj==null||key==='__proto__')return undefined
    if(key==='_root'||key==='_level0')return this.host.root
    if(key==='_global')return this.globals
    const result=obj[key]
    if(result==null&&key==='addProperty'&&objectLike(obj))return addProperty
    return result===Function?undefined:result
  }
  set(obj,key,value) {
    if(writable(obj)&&key!=='__proto__')Reflect.set(obj,key,value)
    return value
  }
  del(obj,key) {
    return writable(obj)&&key!=='__proto__'&&Reflect.deleteProperty(obj,key)
  }
  prop(f,obj,index,value) {
    const target=obj===''?f.target:typeof obj==='string'?this.read(f,obj):obj
    const name=propNames[index]
    if(!name)return
    if(arguments.length===4)return this.set(target,name,value)
    return this.get(target,name)
  }
  goto(target,frame,play,bias) {
    if(bias&&typeof frame==='number')frame+=bias
    return this.method(target,play?'gotoAndPlay':'gotoAndStop',[frame])
  }

  // Resolve local bindings through the definition's scope chain. A method's
  // receiver is independent of the timeline that created its closure.
  owner(f,key) {
    for(let p=f;p;p=p.outer) {
      if(p.entry) {
        if(key in p.target)return p.target
      } else if(own(p.local,key))return p.local
    }
    if(key in this.globals)return this.globals
    return null
  }
  read(f,key) {
    if(typeof key!=='string')key=String(key)
    if(key==='this')return f.receiver
    if(key==='arguments'){
      for(let p=f;p&&!p.entry;p=p.outer)if(own(p.local,key)){
        const value=p.local.arguments
        if(p.pendingArgs&&p.pendingArgs===value){
          decorateArgs(value,p.callee,p.caller)
          p.pendingArgs=undefined
        }
        return value
      }
    }
    if(key==='_root'||key==='_level0')return this.host.root
    if(key==='_parent')return f.target?._parent
    if(key==='_global')return this.globals
    if(pathName.test(key)) {
      const [obj,field]=this.path(f,key)
      return this.get(obj,field)
    }
    const obj=this.owner(f,key)
    return this.get(obj,key)
  }
  path(f,key) {
    const parts=key.replace(/\.\.(?=\/|:|$)/g,'_parent').split(/[.:/]/)
    const last=parts.pop()
    let owner=key.startsWith('/')?this.host.root:null
    for(const part of parts)if(part){
      owner=owner===null?this.read(f,part):this.get(owner,part)
      if(owner==null)return [undefined,last]
    }
    return [owner??f.target,last]
  }
  write(f,key,value) {
    if(typeof key!=='string')key=String(key)
    if(pathName.test(key)){
      const [obj,field]=this.path(f,key)
      return this.set(obj,field,value)
    }
    const scope=this.owner(f,key)
    return this.set(scope===this.globals||!scope?f.target:scope,key,value)
  }
  local(f,key,value,onlyNew=false) {
    if(!onlyNew||!own(f.local,key))this.set(f.local,key,value)
  }
  unset(f,key) {
    if(typeof key!=='string')key=String(key)
    if(pathName.test(key)){
      const [obj,field]=this.path(f,key)
      return this.del(obj,field)
    }
    const obj=this.owner(f,key)
    return obj!=null&&obj!==this.globals&&this.del(obj,key)
  }

  args(s,n) {
    const args=new Array(count(n))
    for(let i=0;i<args.length;i++)args[i]=s.pop()
    return args
  }
  object(pairs) {
    const out={}
    for(let i=0;i<pairs.length;i+=2)this.set(out,pairs[i],pairs[i+1])
    return out
  }
  pairs(s,n) {
    const out={}
    for(let left=count(n);left;left--){
      const value=s.pop()
      this.set(out,s.pop(),value)
    }
    return out
  }
  enumerate(s,obj) {
    // AVM1 puts null below a snapshot of the keys. The last inserted
    // member is consumed first. Deleting a child never mutates the loop.
    s.push(null)
    if(obj==null)return
    if(this.host.keys&&this.isClip(obj)){
      for(const name of this.host.keys(obj))s.push(String(name))
    }else{
      for(const name in obj)if(!name.startsWith('__avm'))s.push(name)
    }
  }

  // The single generated body is shared by all instances. Each wrapper
  // captures only its definition scope and its immutable parameter layout.
  bind(outer,descriptor) {
    const vm=this
    function movieFunction(...args) {
      return vm.applyBody(descriptor,outer,this??outer.target,args,movieFunction)
    }
    this.stats.bindings++
    return movieFunction
  }
  applyBody(d,outer,self,args,fn) {
    const [body,registers,flags,parameters]=d
    const f={target:outer.target,local:Object.create(null),outer,receiver:self,entry:false}
    const r=new Array(registers+1)
    let n=1
    if(flags&1)r[n++]=self
    // DefineFunction implicitly exposes arguments even for the many small
    // numeric helpers that never read it. Install callee/caller lazily unless
    // the compiler explicitly requests an arguments register.
    if(flags&4)r[n++]=decorateArgs(args,fn,this.caller)
    if(!(flags&8)){
      f.local.arguments=args
      if(!(flags&4)){
        f.pendingArgs=args
        f.callee=fn
        f.caller=this.caller
      }
    }
    if((flags&16)||!(flags&32)){
      const base=objectLike(self)?Object.getPrototypeOf(Object.getPrototypeOf(self)??{}):null
      if(flags&16)r[n++]=base
      if(!(flags&32))f.local.super=base
    }
    if(flags&64)r[n++]=this.host.root
    if(flags&128)r[n++]=outer.target?._parent
    if(flags&256)r[n++]=this.globals
    for(let i=0;i<parameters.length;i+=2){
      const slot=parameters[i]
      if(slot)r[slot]=args[i>>1]
      else f.local[parameters[i+1]]=args[i>>1]
    }
    this.enter()
    this.stats.calls++
    const caller=this.caller
    this.caller=fn
    try {return body(this,f,r)}
    finally {this.caller=caller;this.depth--}
  }
  missing(name,receiver) {
    this.stats.missing++
    if(this.allowTrace)this.host.missingAction(name,receiver,this.lastEntry)
  }
  call(fn,receiver,args=[]) {
    if(typeof fn!=='function'||fn===Function)return this.missing(undefined,receiver)
    return Reflect.apply(fn,receiver,args)
  }
  invoke(f,key,args) {
    const fn=typeof key==='function'?key:this.read(f,key)
    if(typeof fn!=='function')return this.missing(key,f.target)
    return this.call(fn,f.target,args)
  }
  method(receiver,key,args) {
    if(key==null||key==='')return this.call(receiver,undefined,args)
    const fn=this.get(receiver,key)
    if(typeof fn!=='function')return this.missing(key,receiver)
    return this.call(fn,receiver,args)
  }
  make(ctor,args) {
    if(typeof ctor!=='function'||ctor===Function)return this.missing('new',ctor)
    return Reflect.construct(ctor,args)
  }
}

