import {follow} from '../shared/rules.js'

// Screen-space exit hints use the real exit opening and the two feet.
// The cue is cosmetic. It cannot start a transition or lock a survivor.
function nearExit(r,zone) {
  const m=r.main,a=m?.player,b=m?.coopPlayer
  if(!a?.live||!b?.live||a.epoch!==r.epoch||b.epoch!==r.epoch||r.ending||r.exiting||!zone)return
  const [x,ceiling,floor]=zone
  const xy=[r.get_map_point(a),r.get_map_point(b)]
  let dir=0,close
  if(Number.isFinite(ceiling)&&ceiling<115){
    dir=-2
    close=xy.map(([u,v])=>v<ceiling+68&&(!Number.isFinite(x)||Math.abs(u-x)<115))
  }else if(Number.isFinite(floor)&&floor>290){
    dir=2
    // These two shafts have a Y-only end condition. The visible lip is
    // on the right. Both players can stand at the same Y on solid floor.
    const lip=r.stages===2&&[4,5].includes(r.stages_section)?530:x
    close=xy.map(([u,v])=>v>floor-58&&(!Number.isFinite(lip)||Math.abs(u-lip)<115))
  }else if(Number.isFinite(x)){
    dir=x<295?-1:1
    close=xy.map(([u,v])=>Math.abs(u-x)<=115&&(!Number.isFinite(ceiling)||v<ceiling+54)&&(!Number.isFinite(floor)||v>floor-54))
  }else return
  const [one,two]=xy.map(([x,y])=>({x,y,alive:true}))
  let cue=follow(one,two,dir,close,Math.abs(dir)===2?72:112)
  if(!cue&&dir===2&&close[0]!==close[1]&&Math.abs(one.x-two.x)>=115)
    cue={seat:close[0]?2:1,dir}
  if(cue)r.gather={...cue,epoch:r.epoch,until:r.clock+2}
}
export function travelHint(r){
  const cue=r.gather,m=r.main
  if(!cue||cue.epoch!==r.epoch||cue.until<r.clock||r.exiting||r.ending||!m?.player?.live||!m.coopPlayer?.live)return
  const [x,y]=r.get_map_point(cue.seat===2?m.coopPlayer:m.player)
  const dir=cue.dir,vertical=Math.abs(dir)===2
  return [dir,Math.max(22,Math.min(568,x+(vertical?36:dir*52))),
    Math.max(50,Math.min(373,y-(vertical?(dir<0?85:26):65)))]
}

// Host-owned gameplay triggers use the original shapes, cooldown and frames.
// Only one activation is allowed even when both feet touch at the same time.
export function splashSide(drum,projectile,owner){
  const from=drum._x===projectile._x?owner?._x:projectile._x
  return from>drum._x?1:2
}
export function sharedTriggers(r) {
  const splash=r.h2so4_move_things
  r.h2so4_move_things=function(shot,power){
    const result=splash.apply(this,arguments)
    // The stock impulse divides by the signed separation. A direct
    // centre hit has no sign. Use the shooter's side on either seat.
    if(r.stages===2&&r.stages_section===6&&power===3){
      const items=r.main.enemies?.__d?.kids
      if(items)for(const drum of items.values()){
        const driver=drum.be_moved_mc
        if(drum.linkId===6043&&driver&&!Number.isFinite(driver.power)&&drum._x===shot?._x)
          driver.power=splashSide(drum,shot,r.main.player)===1?-3:3
      }
    }
    return result
  }
  for (const key of ['add_screen_freer','change_map_drawer','specific_stage_changer']) {
    const register=r[key]
    if (typeof register!=='function') continue
    r[key]=function(trigger,...args) {
      const result=register.call(this,trigger,...args)
      const original=trigger?.onEnterFrame
      if (!original) return result
      trigger.onEnterFrame=function(...params) {
        if (r.game_paused || r.exiting || r.ending) return
        const a=r.main?.player,b=r.main?.coopPlayer
        if(key==='specific_stage_changer'&&a?.live&&b?.live&&!r.next_scence_blocked){
          const rect=this.getBounds(r)
          if(rect.xMin<600&&rect.xMax>=-10&&rect.yMax>=0&&rect.yMin<=400)
            nearExit(r,[(rect.xMin+rect.xMax)*.5])
        }
        const accepts=p=>{
          if (!p?.live || p.epoch!==r.epoch) return false
          if (key==='specific_stage_changer') {
            const pt=r.get_map_point(p)
            return this.hitTest(pt[0],pt[1],true)
          }
          if (key==='add_screen_freer'&&!this.both&&(p.states!=='jump'||p.jumper!=null||p===b&&p.daJumper)) return false
          return !!p.g && this.hitTest(p.g)
        }
        const polling=key==='specific_stage_changer'||(this.checkCount+1)%10===0
        const p=polling ? [a,b].find(accepts) : (a?.live?a:b)
        if (!p) {
          if (key!=='specific_stage_changer') this.checkCount=0
          return
        }
        const old=this.targeter
        this.targeter=p
        try { return original.apply(this,params) }
        finally { this.targeter=old }
      }
      return result
    }
  }
  const exit=r.change_scene
  // This function is reached only at the authored end of the camera path.
  // Reuse both the exit geometry and the native "fight still locked" test.
  r.change_scene=function(x,y,zone) {
    const m=r.main
    if (r.exiting || r.next_scence_blocked) return
    const a=m?.player,b=m?.coopPlayer
    nearExit(r,zone)
    for (const p of [a,b]) {
      if (!p?.live || p.epoch!==r.epoch || r.exiting) continue
      const pos=r.get_map_point(p)
      if (p===b && r.stages===2) {
        if (r.stages_section===3 && pos[0]>=20 && pos[0]<=23 && (p.keys&1)) pos[0]=20
        // The owner stops just above the lethal hatch until the host
        // confirms that the same hole is open, not at a generic pit.
        if ([4,5].includes(r.stages_section) && Number.isFinite(zone?.[2]) &&
            pos[1]>=zone[2]-4.1 && pos[1]<zone[2]) pos[1]=zone[2]+.05
      }
      const old=r.life_left
      r.life_left=p.ctx.hp
      try { exit.call(r,pos[0],pos[1],zone) }
      finally { r.life_left=old }
    }
  }
}
