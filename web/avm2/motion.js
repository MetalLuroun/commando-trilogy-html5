// The game uses a discrete pose table, rather than tween filters, for
// body, weapon and mask offsets. Each player owns a separate playhead.
const attrs=s=>Object.fromEntries(Array.from(s.matchAll(/([\w]+)="([^"]*)"/g),m=>[m[1],m[2]]))
export class Motion {
  constructor(source) {
    this.source=String(source)
    this.duration=+attrs(this.source.match(/<Motion\b[^>]*>/)?.[0]||'').duration||1
    this.origin=attrs(this.source.match(/<Source\b[^>]*>/)?.[0]||'')
    this.keys=Array.from(this.source.matchAll(/<Keyframe\b[^>]*>/g),m=>attrs(m[0]))
  }
  toString(){return this.source}
  toXMLString(){return this.source}
}
export class Animator {
  constructor(motion,target) {
    this.motion=motion
    this.target=target
    this.$time=0
    this.x=target?.x||0
    this.y=target?.y||0
    this.repeatCount=1
  }
  get time(){return this.$time}
  set time(t) {
    this.$time=t|0
    const {motion,target}=this
    if (!target||!motion?.keys)return
    const k=motion.keys.findLast(k=>+k.index<=this.$time)
    if(!k)return
    target.x=this.x+(+k.x||0)
    target.y=this.y+(+k.y||0)
  }
  rewind(){this.time=0}
  stop(){this.playing=false}
  pause(){this.playing=false}
  play(){this.playing=true}
}
