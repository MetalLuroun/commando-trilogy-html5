// Runtime library for generated ES modules. All code and control flow are
// JavaScript. This layer supplies the typed objects and name lookup used
// by the two AS3 sources. Each game has a distinct class registry.
const own=Object.hasOwn
const last=n=>n.slice(n.lastIndexOf('.')+1)
const CLASS=Symbol('definition'),FIELDS=Symbol('fields'),METHOD=Symbol('method')
const STATIC=Symbol('static'),SLOTS=Symbol('slots'),CACHE=Symbol('bound')
const nativeClasses=new WeakSet()
const nonobj=new Set(['int','uint','Boolean','Number','String','void','*','Object'])
const prop=(o,key,value)=>Object.defineProperty(o,key,{value,writable:true,configurable:true})
const numeric=(v)=>v|0
const unsigned=(v)=>v>>>0
class Dictionary {
  constructor(weak=false){this.keys=new Map();this.weak=weak?new WeakMap():null}
  bucket(k){return this.weak&&k!=null&&Object(k)===k?this.weak:this.keys}
}
const globalVector=class Vector extends Array {}
function defaultValue(type,literal) {
  if (literal!=null) return literal==='NaN'?NaN:literal==='undefined'?undefined:literal==='Infinity'?Infinity:literal==='-Infinity'?-Infinity:JSON.parse(literal)
  return type==='int'||type==='uint'?0:type==='Number'?NaN:type==='Boolean'?false:type==='*'?undefined:null
}
const describe=o=>o?.[CLASS]?.name ?? o?.constructor?.name ?? Object.prototype.toString.call(o)
function cast(value,t) {
  if(t==='int')return value|0
  if(t==='uint')return value>>>0
  if(t==='Number')return +value
  if(t==='String')return value==null?null:String(value)
  if(t==='Boolean')return !!value
  return value
}
function mutable(o,key) {
  if(o==null)throw TypeError('Cannot write '+String(key)+' on '+o)
  if(key==='__proto__'||key==='prototype'||key==='constructor'||o===Object.prototype||o===Function.prototype||o===Array.prototype)return false
  return typeof o==='object'||typeof o==='function'
}
function fields(o,list,unit,C,Q,base) {
  const slots=Object.create(base?.[SLOTS]||null)
  const types=Object.create(base?.[FIELDS]||null)
  prop(o,SLOTS,slots);prop(o,FIELDS,types)
  let next=base?.[SLOTS]?.count||0
  for(const [key,kind,index,type,lit] of list){
    if(kind===0||kind===6) {
      const slot=index||next+1
      slots[slot]=key;next=Math.max(next,slot)
      types[key]=type
      prop(o,key,defaultValue(type,lit))
    } else if(kind===4) {
      if(!own(o,key)) prop(o,key,undefined)
    } else {
      const fn=unit.method(index,C,Q)
      if(kind===1||kind===5) {
        prop(o,key,fn)
      } else {
        // ABC can override a setter alone. Without the inherited getter,
        // Goodsx and Conveyance read an undefined scale for the terrain
        // transform and test the wrong side of a destructible object.
        let prior
        for(let p=o;p&&!prior;p=Object.getPrototypeOf(p))
          prior=Object.getOwnPropertyDescriptor(p,key)
        const desc={configurable:true,get:prior?.get,set:prior?.set}
        desc[kind===2?'get':'set']=fn
        Object.defineProperty(o,key,desc)
      }
    }
  }
  slots.count=next
}
function get(o,k) {
  if (o==null) throw TypeError('Cannot read '+String(k)+' on '+o)
  if(o instanceof Dictionary)return o.bucket(k).get(k)
  if (k==='__proto__') return undefined
  const v=o[k]
  // A missing property on a sealed instance raises ReferenceError before
  // the call. Native menus rely on this to dispatch grouped button names.
  if(v===undefined&&typeof k==='string'&&(k.includes('/private:')||(o[CLASS]?.flags&1))&&!(k in o))
    throw ReferenceError('Unknown field '+k+' on '+describe(o))
  if (typeof v!=='function' || !own(v,METHOD)) return v
  let cache=own(o,CACHE)?o[CACHE]:null
  if (!cache) prop(o,CACHE,cache=new Map())
  if (!cache.has(v))cache.set(v,v.bind(o))
  return cache.get(v)
}
function set(o,k,v) {
  if(o instanceof Dictionary){o.bucket(k).set(k,v);return v}
  if (mutable(o,k)) {
    const t=o[FIELDS]?.[k]
    if (t) v=cast(v,t)
    if (!Reflect.set(o,k,v) && Object.isExtensible(o) && !own(o,k)) prop(o,k,v)
  }
  return v
}
function order(array,options=0,fn) {
  const list=Array.from(array.keys())
  const opt=Array.isArray(options)?options[0]:options
  list.sort((i,j)=>fn(array[i],array[j])||i-j)
  if (opt&16) return list
  const result=list.map(i=>array[i])
  for(let i=0;i<result.length;i++)array[i]=result[i]
  return array
}
function compare(x,y,flags) {
  if(flags&1) { x=String(x).toLowerCase(); y=String(y).toLowerCase() }
  const v=flags&16?(+x)-(+y):x<y?-1:x>y?1:0
  return flags&2?-v:v
}
function sortOn(a,keys,flags=0) {
  if(!Array.isArray(keys)) keys=[keys]
  const fs=Array.isArray(flags)?flags:keys.map(()=>flags)
  const order=Array.from(a.keys()).sort((i,j)=>{
    for(let k=0;k<keys.length;k++) {
      const diff=compare(a[i][keys[k]],a[j][keys[k]],fs[k])
      if(diff)return diff
    }
    return i-j
  })
  if(fs[0]&8) return order
  const values=order.map(i=>a[i])
  for(let i=0;i<a.length;i++)a[i]=values[i]
  return a
}
const arrayValues={CASEINSENSITIVE:1,DESCENDING:2,UNIQUESORT:4,RETURNINDEXEDARRAY:8,NUMERIC:16}
function invoke(fn,o,args){
  if(fn?.[STATIC]||nativeClasses.has(fn))return args[0] // typed cast
  if(typeof fn!=='function'||fn===Function)throw TypeError('Not callable: '+String(fn).slice(0,96))
  return Reflect.apply(fn,o,args)
}
function call(o,k,args){
  if(o==null)throw TypeError('Cannot call '+String(k)+' on '+o)
  if(k==='name'&&o.$fieldTag)return o.$fieldTag
  if(k==='getStackTrace'&&o instanceof Error)return o.stack||String(o)
  if(k==='sortOn'&&Array.isArray(o))return sortOn(o,...args)
  if(k==='sort'&&Array.isArray(o)&&typeof args[0]==='number')return sortOn(o.map(v=>({v})),'v',args[0]).map(x=>x.v)
  const fn=o[k]
  if(typeof fn!=='function')throw TypeError(describe(o)+'.'+String(k)+' is '+typeof fn)
  return invoke(fn,o,args)
}
function is(obj,C) {
  if(obj==null||!C)return false
  if(C===numeric)return Number.isInteger(obj)&&(obj|0)===obj
  if(C===unsigned)return Number.isInteger(obj)&&(obj>>>0)===obj
  if(C===Number)return typeof obj==='number'
  if(C===String)return typeof obj==='string'
  if(C===Boolean)return typeof obj==='boolean'
  if(C===Object)return true
  if(C===Function)return typeof obj==='function'
  if(C[STATIC]?.flags&4){
    for(let d=obj[CLASS];d;d=d.parent?.[STATIC])if(d.implements.includes(C[STATIC].name))return true
  }
  return typeof C==='function'&&!!C.prototype&&obj instanceof C
}
function makeBase(name) {
  if (name==='undefined')return undefined
  throw ReferenceError('Missing definition '+name)
}
export class Domain {
  constructor(host={}) {
    this.host=host
    this.defs=new Map()
    this.bundles=new Map()
    this.aliases=new Map()
    this.vars=Object.create(null)
    this.calls=0;this.budget=3000000
    this.constructing=[]
    const math=Object.create(Math)
    if(host.random)math.random=()=>host.random()
    function GameArray(...args){return Array(...args)}
    GameArray.prototype=Array.prototype
    Object.assign(GameArray,arrayValues)
    Object.assign(this.vars,{
      Object,Array:GameArray,String,Number,Boolean,Math:math,int:numeric,uint:unsigned,Function,Class:Function,RegExp,
      Error,TypeError,ReferenceError,RangeError,ArgumentError:TypeError,SecurityError:Error,Date,JSON,parseFloat,parseInt,
      Infinity,NaN,undefined,isNaN,isFinite,encodeURI,decodeURI,encodeURIComponent,decodeURIComponent,escape,unescape,
      trace:(...args)=>host.trace?.(...args),'__AS3__.vec.Vector':globalVector,
      // Resolve the build-time Haxe class helpers without touching any
      // browser built-in prototype or date method.
      'flash.Boot':{__instanceof:is,__string_rec:v=>String(v)},
      'flash.utils.Dictionary':Dictionary,
      'flash.utils.getTimer':()=>host.now?.()??0,
      'flash.utils.getDefinitionByName':name=>this.resolve(String(name).replace('::','.')),
      'flash.utils.getQualifiedClassName':v=>this.qualified(v)
    })
    this.natives(host.natives||{})
  }
  natives(all) {
    for(const [name,v] of Object.entries(all)) {
      if (typeof v==='function'&&/^class /.test(Function.prototype.toString.call(v)))nativeClasses.add(v)
      this.vars[name]=v
      if(!own(this.vars,last(name)))this.vars[last(name)]=v
    }
  }
  load(factory,options={}) {
    const unit=new Unit(this)
    const module=factory(unit)
    const {spec,functions}=module
    unit.functions=functions
    unit.spec=spec
    unit.global=Object.setPrototypeOf(unit.global,this.vars)
    unit.options=options
    unit.states=spec.scripts.map(s=>({done:false,busy:false}))
    this.bundles.set(spec.title,unit)
    const map=new Map()
    for(const [sid,script] of spec.scripts.entries())for(const row of script.traits)if(row[1]===4)map.set(row[2],sid)
    for (const [id,d] of spec.classes.entries()) {
      d.unit=unit;d.id=id;d.script=map.get(id);d.type=null
      if(this.defs.has(d.name)&&!options.prefer)continue
      this.defs.set(d.name,d)
      const key=last(d.name)
      if(!this.aliases.has(key)||d.name===key)this.aliases.set(key,d.name)
      // A default-package symbol and a qualified symbol may share their
      // short name. C3's Rain is a single drop, weathers.Rain is the emitter.
      if(key!==d.name&&this.defs.has(key))continue
      Object.defineProperty(unit.global,key,{configurable:true,get:()=>this.resolve(d.name),set:C=>{
        if(C!=null&&C!==d.type&&(!C[STATIC]||last(C[STATIC].name)!==key))prop(unit.global,key,C)
      }})
    }
    return unit
  }
  resolve(name) {
    if(name==='*'||name==='void')return Object
    if(own(this.vars,name))return this.vars[name]
    const d=this.defs.get(name)||this.defs.get(this.aliases.get(name))
    if(d){
      if(!d.type) d.unit.runScript(d.script)
      if(!d.type) throw ReferenceError('Circular definition '+d.name)
      return d.type
    }
    if(name.includes('.<'))return globalVector
    if(own(this.vars,last(name)))return this.vars[last(name)]
    return makeBase(name)
  }
  describe(o) {
    let d=o?.[CLASS]||o?.[STATIC]
    if(!d)return {children:()=>[],accessor:[],variable:[]}
    if(d.info)return d.info
    const self=d,names=new Set(),nodes=[]
    while(d) {
      for(const [name,kind,,type,,hidden] of d.fields) {
        if(hidden||names.has(name)||name.includes('/private:')||kind===4)continue
        names.add(name)
        const tag=['variable','method','accessor','accessor','','method','constant'][kind]
        nodes.push({name,type,$fieldTag:tag,localName(){return tag}})
      }
      d=d.parent?.[STATIC]
    }
    return self.info={name:self.name,children:()=>nodes,variable:nodes.filter(x=>x.$fieldTag==='variable'),
      accessor:nodes.filter(x=>x.$fieldTag==='accessor')}
  }
  qualified(value){
    const name=value?.[STATIC]?.name||value?.[CLASS]?.name
    if(name)return name.replace(/\.([^.]+)$/,'::$1')
    if(value==null)return String(value)
    if(Array.isArray(value))return 'Array'
    return Number.isInteger(value)?'int':value.constructor.name
  }
  register(name,base,scope,unit,d) {
    if (d.type)return d.type
    const registry=this
    function Type(...args) {
      if (!new.target)return args[0]
      const native=d.native
      const self = native && native!==Object ? Reflect.construct(native,[],Type) : this
      registry.constructing.push(self)
      try {
        registry.host.before?.(self,d,args)
        unit.run(d.init,Type,Type.$scope,self,args)
        registry.host.after?.(self,d,args)
        return self
      } finally {registry.constructing.pop()}
    }
    d.type=Type;d.parent=base
    d.native=base?.[STATIC]?.native || base || Object
    prop(Type,'name',last(name))
    if(base?.prototype)Type.prototype=Object.create(base.prototype,{constructor:{value:Type,writable:true,configurable:true}})
    prop(Type,STATIC,d);prop(Type.prototype,CLASS,d)
    prop(Type,'$scope',scope.concat(Type))
    if(base?.[STATIC])Object.setPrototypeOf(Type,base)
    fields(Type.prototype,d.fields,unit,Type,Type.$scope,base?.prototype)
    fields(Type,d.statics,unit,Type,scope,base)
    registry.host.define?.(Type,d)
    unit.run(d.setup,Type,scope,Type,[])
    return Type
  }
  reset(limit=3000000){this.calls=0;this.budget=limit}
}
// Keep the continuation out of the hot path. Most script calls have
// no hook and therefore do not need a captured argument list.
function hooked(hook,unit,fn,C,Q,o,args){
  return hook(o,args,()=>fn(C,Q,o,args),unit)
}
class Unit {
  constructor(domain){
    this.domain=domain
    this.global=Object.create(null)
    this.get=get;this.set=set;this.call=call
    this.invoke=invoke;this.is=is
    this.as=(o,c)=>is(o,c)?o:null
  }
  runScript(id) {
    if(id==null)throw Error('Missing script')
    const state=this.states[id]
    if (state.busy||state.done)return
    state.busy=true
    const script=this.spec.scripts[id]
    try {
      const props=script.traits.filter(x=>x[1]!==4)
      if(props.length)fields(this.global,props,this,null,[],null)
      this.run(script.init,null,[],this.global,[])
      state.done=true
    } finally {state.busy=false}
  }
  run(index,C,Q,o,args) {
    const fn=this.functions[index], domain=this.domain
    if(!fn)throw Error(this.spec.title+' missing function '+index)
    ++domain.calls
    try {
      const hook=domain.host.hooks?.[this.spec.title]?.[index]
      if(hook)return hooked(hook,this,fn,C,Q,o,args)
      return fn(C,Q,o,args)
    } catch(e) {
      if(e instanceof Error && Object.isExtensible(e)) {
        e.steps??=[]
        if(e.steps.length<18)e.steps.push([this.spec.title,index,C?.name])
      }
      throw e
    }
  }
  method(id,C,Q) {
    const u=this
    function method(...args){return u.run(id,C,Q,this,args)}
    prop(method,METHOD,id)
    return method
  }
  closure(id,C,scope) {
    const q=scope.slice(),u=this
    return function(...args){return u.run(id,C,q,this??u.global,args)}
  }
  resolve(name){return this.domain.resolve(name)}
  type(v){return v?.[STATIC]?'object':typeof v}
  find(Q,C,full,key) {
    // Private/protected properties are searched on the receiver and
    // captured activation objects. Explicit package lookups take priority.
    const d=this.domain
    if(full==='trace')return this.global
    if(full!==key && (d.defs.has(full)||own(d.vars,full)))return this.reference(full,key)
    for(let i=Q.length-1;i>=0;i--) {
      const o=Q[i]
      if(o!=null && o!==this.global && key in Object(o))return o
    }
    if(C&&key in C)return C
    if (key in this.global) return this.global
    if (d.defs.has(full)||own(d.vars,full)||d.aliases.has(key))return this.reference(full,key)
    return this.global
  }
  reference(full,key) {
    if (key in this.global && (this.domain.aliases.get(key)===full||full===key))return this.global
    return {[key]:this.domain.resolve(full)}
  }
  lex(Q,C,full,key) {
    const domain=this.domain
    if(domain.defs.has(full)||own(domain.vars,full))return domain.resolve(full)
    const scope=this.find(Q,C,full,key)
    if(!(key in scope))throw ReferenceError('No binding for '+full)
    return get(scope,key)
  }
  define(i,parent,Q){
    const d=this.spec.classes[i]
    return this.domain.register(d.name,parent,Q.slice(),this,d)
  }
  create(C,args) {
    if(C===Function||typeof C!=='function')throw TypeError('Invalid constructor '+String(C))
    return Reflect.construct(C,args)
  }
  parent(C,self,args) {
    const base=C[STATIC].parent
    if (base?.[STATIC]) {
      const d=base[STATIC]
      return d.unit.run(d.init,base,base.$scope,self,args)
    }
    base?.initNative?.(self,...args)
  }
  superCall(C,self,key,args) {
    const base=C[STATIC].parent
    return invoke(Reflect.get(base.prototype,key,self),self,args)
  }
  superGet(C,self,key){return Reflect.get(C[STATIC].parent.prototype,key,self)}
  superSet(C,self,key,v){return Reflect.set(C[STATIC].parent.prototype,key,v,self)}
  guard() {
    if(--this.domain.budget<0)throw new RangeError('Loop exceeded frame work limit')
  }
  generic(C,args) {
    if (C===globalVector) {
      const t=args[0]
      return class TypedVector extends globalVector {
        constructor(n=0,fixed=false){
          super(n)
          this.fill(t===numeric||t===unsigned||t===Number?0:t===Boolean?false:null)
          prop(this,'fixed',fixed)
        }
      }
    }
    return C
  }
  obj(pairs){
    const o={}
    for(let i=0;i<pairs.length;i+=2)set(o,pairs[i],pairs[i+1])
    return o
  }
  activate(id){
    const o={}
    fields(o,this.spec.activations[id]||[],this,null,[],null)
    return o
  }
  catcher(key){
    const o={}
    prop(o,SLOTS,{1:key})
    return o
  }
  slot(o,index,...args) {
    const key=o[SLOTS]?.[index]
    if(key==null)throw TypeError('Slot '+index+' on '+describe(o))
    if(args.length)return set(o,key,args[0])
    return get(o,key)
  }
  del(o,k){return o instanceof Dictionary?o.bucket(k).delete(k):mutable(o,k)?Reflect.deleteProperty(o,k):false}
  iter(o,n){
    if(o==null)return [null,0]
    if(!this.lists)this.lists=new WeakMap()
    const ref=Object(o)
    if (!n || !this.lists.has(ref))this.lists.set(ref,ref instanceof Dictionary?[...ref.keys.keys()]:Object.keys(ref))
    const entries=this.lists.get(ref)
    // A rider can leave the active array inside its own update. Skip
    // deleted slots, preserving real entries with an undefined value.
    while(n<entries.length) {
      const key=entries[n++]
      if(ref instanceof Dictionary?ref.bucket(key).has(key):Object.hasOwn(ref,key))return [o,n]
    }
    return [null,0]
  }
  nextname(o,n){return (this.lists?.get(o)||Object.keys(o))[n-1]}
  nextvalue(o,n){return get(o,this.nextname(o,n))}
  hasnext(o,n){return this.iter(o,n)[1]}
  desc(o,key){return o[key]}
}
