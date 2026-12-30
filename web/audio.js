// One local SWF sound library. The ActionScript-facing class never initiates
// playback until the embedding UI explicitly unlocks Web Audio in a gesture.
const clamp=(x,high,otherwise=0)=>Number.isFinite(+x)?Math.min(high,Math.max(0,+x)):otherwise
const gesture=/^(pointerdown|pointerup|mousedown|mouseup|click|touchstart|touchend|keydown|keyup)$/
function userGesture(event) {
  if(event && (!(event instanceof Event)||!event.isTrusted||!gesture.test(event.type)))return false
  const state=globalThis.navigator?.userActivation
  if(typeof state?.isActive==='boolean')return state.isActive
  return !!event
}

function checkLibrary(index,bytes) {
  if(index?.version!==1||index.codec!=='mp3'||index.bytes!==bytes.byteLength||
     bytes.byteLength>32*1024*1024||!index.sounds)throw Error('Invalid local sound index')
  const entries=new Map(),data=new Uint8Array(bytes)
  const rows=Object.entries(index.sounds).sort((a,b)=>a[1].offset-b[1].offset)
  let expected=0
  for(const [key,s] of rows) {
    if(!/^[1-9][0-9]{0,4}$/.test(key)||+key>65535||
       ![s.offset,s.bytes,s.playBytes,s.samples,s.seek].every(Number.isSafeInteger)||
       s.offset!==expected||s.playBytes<4||s.playBytes>s.bytes||
       (expected+=s.bytes)>data.length||data[s.offset]!==255||(data[s.offset+1]&224)!==224||
       ![11025,22050,44100].includes(s.rate)||![1,2].includes(s.channels)||
       s.samples<1||s.samples>s.rate*120||s.seek<0||s.seek>s.rate)
      throw Error('Invalid local sound entry '+key)
    entries.set(+key,s)
  }
  if(!rows.length||expected!==data.length)throw Error('Truncated local sound library')
  return entries
}

export class AudioBank {
  constructor({maxDecoded=24*1024*1024,maxSources=24}={}) {
    this.maxDecoded=clamp(maxDecoded,96*1024*1024)
    this.maxSources=Math.max(1,Math.floor(clamp(maxSources,64,24)))
    this._output=1
    this._entries=new Map()
    this._data=null
    this._ctx=this._master=null
    this._authorized=this._opening=this._paused=this._closed=false
    this._voices=new Set()
    this._cache=new Map()
    this._pending=new Map()
    this._used=0
    this._targets=new WeakMap()
    this._global={volume:100}
    this._counts={started:0,stopped:0,ended:0,dropped:0,unknown:0,decoded:0,hits:0,failed:0}
  }

  async load(directory='audio/') {
    if(this._closed||this._data)throw Error('Audio bank already prepared or closed')
    const url=new URL(String(directory).replace(/\/?$/,'/'),globalThis.document?.baseURI??globalThis.location?.href)
    const get=async(path,format)=>{
      const response=await fetch(new URL(path,url),{mode:'same-origin'})
      if(!response.ok)throw Error('Cannot load local audio '+path)
      return response[format]()
    }
    const [index,bytes]=await Promise.all([get('index.json','json'),get('data.bin','arrayBuffer')])
    if(this._closed||this._data)throw Error('Audio bank already prepared or closed')
    this._entries=checkLibrary(index,bytes)
    this.index=index
    this._data=bytes
    return this
  }

  get volume(){return this._output}
  set volume(value) {
    this._output=clamp(value,1)
    if(this._master)this._master.gain.value=this._output
  }
  get unlocked(){return this._authorized&&!this._closed}
  get stats(){
    return {...this._counts,entries:this._entries.size,active:this._voices.size,
            inFlight:this._pending.size,cached:this._cache.size,cachedBytes:this._used,
            compressedBytes:this._data?.byteLength??0,unlocked:this.unlocked,paused:this._paused}
  }

  async unlock(event=globalThis.event) {
    if(this._closed)return false
    if(this.unlocked&&(this._paused||this._ctx.state==='running'))return true
    if(!userGesture(event))return false
    const Context=globalThis.AudioContext||globalThis.webkitAudioContext
    if(!Context)return false
    try {
      if(!this._ctx) {
        const ctx=this._ctx=new Context({latencyHint:'interactive'})
        this._master=ctx.createGain()
        this._master.gain.value=this.volume
        this._master.connect(ctx.destination)
      }
      const ctx=this._ctx
      this._opening=true
      // Invoke resume in the same task as the trusted input, before any await.
      if(ctx.state!=='running')await ctx.resume()
      if(this._closed||ctx.state!=='running')return false
      this._authorized=true
      if(this._paused)await ctx.suspend()
      else this._flush()
      return !this._closed
    }catch{this._counts.failed++;return false}
    finally {
      this._opening=false
      if(!this.unlocked)for(const v of this._voices)if(!v.keep)this._finish(v,false)
    }
  }
  async pause() {
    this._paused=true
    if(this._ctx?.state==='running'){
      try{await this._ctx.suspend()}catch{this._counts.failed++}
    }
  }
  async resume() {
    this._paused=false
    if(!this.unlocked)return false
    try{
      await this._ctx.resume()
      if(this._closed||this._paused||this._ctx.state!=='running')return false
      this._flush()
      return true
    }catch{this._counts.failed++;return false}
  }
  stopAll(){for(const v of this._voices)this._finish(v,false)}
  async dispose(){
    if(this._closed)return
    this._closed=true
    this.stopAll()
    this._cache.clear()
    this._pending.clear()
    this._entries.clear()
    this._used=0
    this._data=null
    const ctx=this._ctx
    this._master?.disconnect()
    this._ctx=this._master=null
    if(ctx&&ctx.state!=='closed')try{await ctx.close()}catch{this._counts.failed++}
  }

  _mix(target){
    if(!target||(typeof target!=='object'&&typeof target!=='function'))return this._global
    if(!this._targets.has(target))this._targets.set(target,{volume:100})
    return this._targets.get(target)
  }
  _setMix(mix,value) {
    mix.volume=clamp(value,100)
    for(const v of this._voices)if(v.mix===mix&&v.gain)v.gain.gain.value=mix.volume/100
  }

  soundClass(links) {
    const bank=this
    const resolve=name=>{
      const key=String(name)
      const id=links instanceof Map?links.get(key):links&&Object.hasOwn(links,key)?links[key]:0
      return bank._entries.has(+id)?+id:0
    }
    return class Sound {
      constructor(target){
        this._mix=bank._mix(target)
        this._id=0
        this._last=null
        this._pos=0
      }
      attachSound(name){
        const id=resolve(name)
        if(!id){bank._counts.unknown++;return false}
        this._id=id
        this._last=null
        this._pos=0
        return true
      }
      start(offset=0,loops=1){bank._play(this._id,this,+offset,loops)}
      stop(name){
        if(name!=null){
          const id=resolve(name)
          if(id)bank._stop(id,this._mix)
        }else if(this._mix===bank._global)bank.stopAll()
        else bank._stop(0,this._mix)
      }
      setVolume(value){bank._setMix(this._mix,value)}
      getVolume(){return this._mix.volume}
      get duration(){
        const s=bank._entries.get(this._id)
        return s?Math.round(1000*s.samples/s.rate):0
      }
      get position(){return this._last?bank._position(this._last):this._pos}
    }
  }

  // Only StartSound records are emitted by C2, with no custom envelopes.
  event(e) {
    if(e?.op!=='sound'||this._closed)return false
    const id=+e.id
    if(!this._entries.has(id)){this._counts.unknown++;return false}
    if(e.stop){this._stop(id);return true}
    if(e.noMultiple&&[...this._voices].some(v=>v.id===id))return false
    return this._play(id,null,0,e.loops,e)
  }
  _stop(id,mix){
    for(const v of this._voices)
      if((!id||v.id===id)&&(!mix||mix===v.mix))this._finish(v,false)
  }
  _position(v) {
    const elapsed=v.source?Math.max(0,this._ctx.currentTime-v.began):0
    return Math.round(1000*(v.from+(elapsed+v.offset)%v.span))
  }
  _finish(v,natural) {
    if(!this._voices.delete(v))return
    const owner=v.owner
    if(owner?._last===v){
      owner._pos=natural?Math.round(1000*(v.from+v.span)):this._position(v)
      owner._last=null
    }
    if(v.source){
      v.source.onended=null
      if(!natural)try{v.source.stop()}catch{}
      v.source.disconnect()
      v.gain.disconnect()
      v.source=v.gain=null
    }
    if(!natural){this._counts.stopped++;return}
    this._counts.ended++
    if(typeof owner?.onSoundComplete==='function')owner.onSoundComplete()
  }
  _play(id,owner,offset,loops,event={}) {
    const s=this._entries.get(id)
    if(!s||this._closed)return false
    const total=s.samples/s.rate
    const from=clamp(event.inPoint/44100,total)
    const span=clamp(event.outPoint/44100,total,total)-from
    if(span<=0)return false
    loops=Math.max(1,Math.trunc(clamp(loops,65535,1)))
    const keep=loops>1||span>5
    // A loop started before the title is clicked may still be relevant.
    // Never replay a backlog of menu clicks or shots on the first gesture.
    if((!this.unlocked&&!this._opening||this._paused)&&!keep){this._counts.dropped++;return false}
    // This movie's music cues are over five seconds. Suppress stale cues
    // if several scene changes occurred before Web Audio was available.
    if((!this.unlocked||this._paused)&&span>5){
      for(const old of this._voices)if(!old.source&&old.span>5)this._finish(old,false)
    }
    if(this._voices.size>=this.maxSources){
      const victim=[...this._voices].find(v=>!v.keep)
      if(!victim&&!keep){this._counts.dropped++;return false}
      this._finish(victim||this._voices.values().next().value,false)
      this._counts.dropped++
    }
    const v={owner,id,keep,loops,offset:clamp(offset,span)%span,from,span,
             mix:owner?._mix??this._global,source:null,gain:null,loading:false}
    this._voices.add(v)
    if(owner)owner._last=v
    this._flush()
    return true
  }
  _flush(){
    if(!this.unlocked||this._paused)return
    // Await at most two distinct decodes. Discarded voices leave the queue
    // before their first allocation even during a burst of scene changes.
    for(const v of this._voices){
      if(v.source||v.loading)continue
      if(this._pending.size>=2&&!this._pending.has(v.id)&&!this._cache.has(v.id))continue
      this._start(v)
    }
  }

  // Only compressed bytes persist for the full library. Deduplicate requests
  // for a sound and bound the decoded PCM cache independently for each bank.
  _buffer(id) {
    const hit=this._cache.get(id)
    if(hit){
      this._counts.hits++
      this._cache.delete(id)
      this._cache.set(id,hit)
      return hit.buffer
    }
    if(this._pending.has(id))return this._pending.get(id)
    const s=this._entries.get(id),ctx=this._ctx
    const input=this._data.slice(s.offset,s.offset+s.playBytes)
    const task=new Promise((resolve,reject)=>{
      const decoded=ctx.decodeAudioData(input,resolve,reject)
      decoded?.then(resolve,reject)
    }).then(buffer=>{
      if(this._closed)return null
      this._counts.decoded++
      const bytes=buffer.length*buffer.numberOfChannels*4
      if(bytes>0&&bytes<=this.maxDecoded){
        while(this._used+bytes>this.maxDecoded){
          const oldest=this._cache.keys().next().value
          this._used-=this._cache.get(oldest).bytes
          this._cache.delete(oldest)
        }
        this._cache.set(id,{bytes,buffer})
        this._used+=bytes
      }
      return buffer
    }).finally(()=>this._pending.delete(id))
    this._pending.set(id,task)
    return task
  }

  async _start(v) {
    v.loading=true
    try{
      const buffer=await this._buffer(v.id)
      if(this._closed||this._paused||!this._voices.has(v)||!buffer)return
      const ctx=this._ctx,s=this._entries.get(v.id)
      const first=s.seek/s.rate+v.from
      const span=v.span=Math.min(v.span,buffer.duration-first)
      if(!(span>0))throw Error('Empty audio window')
      v.offset%=span
      const gain=v.gain=ctx.createGain()
      gain.gain.value=v.mix.volume/100
      gain.connect(this._master)
      const node=v.source=ctx.createBufferSource()
      node.buffer=buffer
      node.connect(gain)
      node.loop=v.loops>1
      node.loopStart=first
      node.loopEnd=first+span
      node.onended=()=>this._finish(v,true)
      v.began=ctx.currentTime
      node.start(0,first+v.offset,span*v.loops-v.offset)
      this._counts.started++
    }catch{
      if(!this._closed&&this._voices.has(v)){
        this._counts.failed++
        this._finish(v,false)
      }
    }finally{v.loading=false;this._flush()}
  }
}

export default AudioBank

