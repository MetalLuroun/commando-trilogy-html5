import {Dispatcher,GameEvent,ProgressEvent,TimerEvent} from './events.js'
import {Animator,Motion} from './motion.js'
import {bitmaps} from './bitmap.js'
class SoundTransform {constructor(volume=1,pan=0){this.volume=volume;this.pan=pan}}
class BitmapFilter {clone(){return Object.assign(new this.constructor(),this)}}
class ColorMatrixFilter extends BitmapFilter {
  constructor(matrix=null){super();this.matrix=matrix||[1,0,0,0,0,0,1,0,0,0,0,0,1,0,0,0,0,0,1,0]}
}
class ByteArray {
  constructor(){this.bytes=[];this.position=0;this.endian='bigEndian'}
  get length(){return this.bytes.length}
  set length(n){this.bytes.length=n;this.position=Math.min(this.position,n)}
  get bytesAvailable(){return this.length-this.position}
  clear(){this.position=0;this.length=0}
  writeByte(x){this.bytes[this.position++]=x&255}
  readUnsignedByte(){return this.bytes[this.position++]??0}
  readByte(){return this.readUnsignedByte()<<24>>24}
  writeUnsignedInt(x){for(let i=3;i>=0;i--)this.writeByte(x>>>(8*i))}
  readUnsignedInt(){return ((this.readByte()<<24)|(this.readUnsignedByte()<<16)|(this.readUnsignedByte()<<8)|this.readUnsignedByte())>>>0}
  writeUTFBytes(s){for(const byte of new TextEncoder().encode(s))this.writeByte(byte)}
  readUTFBytes(n){const pos=this.position;this.position+=n;return new TextDecoder().decode(Uint8Array.from(this.bytes.slice(pos,pos+n)))}
  // The game uses this pair to deep-copy configuration records in memory.
  // Preserve undefined, non-finite numeric fields and shared references.
  writeObject(x){
    this.objects??=new Map()
    this.objects.set(this.position,structuredClone(x))
    this.writeByte(0)
  }
  readObject(){
    if (this.objects?.has(this.position))return this.objects.get(this.position++)
    throw new RangeError('Missing local record')
  }
  toString(){return new TextDecoder().decode(Uint8Array.from(this.bytes))}
}
class LoaderContext {
  constructor(checkPolicyFile=false,applicationDomain=null,securityDomain=null){Object.assign(this,{checkPolicyFile,applicationDomain,securityDomain})}
}
class URLRequest {constructor(url){this.url=url}}
class LocalConnection extends Dispatcher { connect(){} close(){} send(){} allowDomain(){} }
class SoundChannel extends Dispatcher {
  constructor(){super();this.$mix=new SoundTransform();this.position=0}
  set soundTransform(t){this.$mix=t;this.voice?.setVolume(t.volume*100)}
  get soundTransform(){return this.$mix}
  stop(){this.voice?.stop();this.voice=null}
}
export function services(world){
  class Timer extends Dispatcher {
    constructor(delay,repeatCount=0){super();this.delay=delay;this.repeatCount=repeatCount;this.running=false;this.currentCount=0}
    start(){
      if(this.running)return
      this.running=true
      const pulse=()=>{
        if(!this.running)return
        this.currentCount++
        this.dispatchEvent(new TimerEvent('timer'))
        if(this.repeatCount && this.currentCount>=this.repeatCount){
          this.running=false;this.dispatchEvent(new TimerEvent('timerComplete'))
        } else if(this.running)this.id=world.delay(this.delay,pulse)
      }
      this.id=world.delay(this.delay,pulse)
    }
    stop(){this.running=false;world.timers.delete(this.id)}
    reset(){this.stop();this.currentCount=0}
  }
  const store=Object.create(null)
  class SharedObject extends Dispatcher {
    static getLocal(key) {
      if(!Object.hasOwn(store,key))store[key]=new SharedObject(key)
      return store[key]
    }
    constructor(name){super();this.$key=name;this.data=world.options.load?.(name)??{}}
    flush(){world.options.save?.(this.$key,this.data);return 'flushed'}
    clear(){this.data={};this.flush()}
    close(){}
  }
  class ApplicationDomain {
    getDefinition(n){return world.domain.resolve(String(n).replace('::','.'))}
    hasDefinition(n){try{return this.getDefinition(n)!=null}catch{return false}}
  }
  ApplicationDomain.currentDomain=new ApplicationDomain()
  class LoaderInfo extends Dispatcher {
    constructor(loader){super();this.loader=loader;this.applicationDomain=ApplicationDomain.currentDomain;this.parameters={};this.url='';this.loaderURL='';this.bytesLoaded=0;this.bytesTotal=1}
  }
  class Loader extends world.classes.DisplayObjectContainer {
    constructor(){super();this.contentLoaderInfo=new LoaderInfo(this);this.content=null}
    load(request){
      const url=String(request?.url||'')
      const key=url.split('/').pop().split('.')[0]
      if(!world.packs.has(key))throw Error('Unknown embedded library '+key)
      world.delay(1,()=>{
        const info=this.contentLoaderInfo
        this.content=new world.classes.MovieClip()
        info.url=url;info.bytesLoaded=info.bytesTotal;info.content=this.content
        info.dispatchEvent(new ProgressEvent('progress',false,false,1,1))
        info.dispatchEvent(new GameEvent('init'))
        info.dispatchEvent(new GameEvent('complete'))
        world.readyLibraries.add(key)
      })
    }
    unload(){this.content=null}
    close(){}
  }
  world.info=new LoaderInfo(null)
  world.info.bytesLoaded=world.info.bytesTotal
  class Sound extends Dispatcher {
    get length(){
      const d=this.$symbol?.sound
      return d?1000*d.samples/d.rate:0
    }
    play(start=0,loops=0,transform=null){
      const ch=new SoundChannel(),lib=this.$symbol
      const bank=lib?.pack.bank
      if(bank){
        const Obj=bank.soundClass(lib.pack.doc.links)
        ch.voice=new Obj(ch)
        ch.voice.onSoundComplete=()=>ch.dispatchEvent(new GameEvent('soundComplete'))
        if(ch.voice.attachSound(lib.name)){
          ch.soundTransform=transform||new SoundTransform()
          ch.voice.start(start/1000,loops+1)
        }
      }
      return ch
    }
    close(){}
  }
  const SoundMixer={
    stopAll(){for(const p of world.packs.values())p.bank?.stopAll()},
    get soundTransform(){return this.level||new SoundTransform()},
    set soundTransform(t){this.level=t;for(const p of world.packs.values())if(p.bank)p.bank.volume=t.volume}
  }
  Object.assign(world.classes,{LoaderInfo,Loader,Sound})
  const Keyboard={LEFT:37,RIGHT:39,UP:38,DOWN:40,ENTER:13,ESCAPE:27,SHIFT:16,CONTROL:17,SPACE:32,TAB:9,BACKSPACE:8}
  for(let i=65;i<=90;i++)Keyboard[String.fromCharCode(i)]=i
  const filters=Object.fromEntries(['BitmapFilter','ConvolutionFilter','DisplacementMapFilter','GradientBevelFilter','GradientGlowFilter'].map(n=>['flash.filters.'+n,BitmapFilter]))
  return {XML:Motion,Namespace:String,'fl.motion.Animator':Animator,...bitmaps(world),...filters,'flash.filters.ColorMatrixFilter':ColorMatrixFilter,
    'flash.utils.ByteArray':ByteArray,'flash.utils.Timer':Timer,
    'flash.utils.describeType':v=>world.domain.describe(v),
    'flash.utils.setTimeout':(fn,ms,...args)=>world.delay(ms,()=>fn(...args)),
    'flash.utils.clearTimeout':id=>world.timers.delete(id),
    'flash.net.LocalConnection':LocalConnection,'flash.net.SharedObject':SharedObject,'flash.net.URLRequest':URLRequest,
    'flash.net.navigateToURL':()=>false,'flash.display.Loader':Loader,'flash.display.LoaderInfo':LoaderInfo,
    'flash.system.ApplicationDomain':ApplicationDomain,'flash.system.LoaderContext':LoaderContext,
    'flash.system.Capabilities':{language:'zh-CN',os:'HTML5',playerType:'Browser',screenResolutionX:world.width,screenResolutionY:world.height},
    'flash.media.Sound':Sound,'flash.media.SoundTransform':SoundTransform,'flash.media.SoundChannel':SoundChannel,
    'flash.media.SoundMixer':SoundMixer,'flash.ui.Keyboard':Keyboard
  }
}
