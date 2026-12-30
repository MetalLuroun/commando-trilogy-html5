// Re-evaluate only on native AI decisions. Previously fired ordnance and
// scripted targets keep their own lifetimes and owners.
function bySlot(s,x) {
  const d=s.duo
  return x==null?0:x===d.p1||x===d.p1?._conter?1:x===d.p2||x===d.p2?._conter?2:0
}
const boss=o=>/^boss/i.test(o._name||'')||o.type==='boss'
const combatant=(s,o)=>s.duo?.active&&s.duo.p1&&s.duo.p2&&s.link.host&&s.life.first
function decide(s,o,first,second,old,large) {
  const slot=s.threats.select(o,s.duo.ticks,first,second,bySlot(s,old),large)
  return slot===1?s.duo.p1:slot===2?s.duo.p2:null
}
function accept(s,o,before,after,attacker,hit) {
  const n=before-Math.max(after,0)
  if(!(n>0)||!Number.isFinite(n))return
  const hurt=bySlot(s,o),shot=bySlot(s,attacker)
  if(!hurt&&!shot)return
  if(shot&&!hurt)s.threats.damage(o,shot,n,s.duo.ticks)
  s.impact?.(o,shot,hurt,n,hit)
}
// Increase hostile damage at the receiver, once per accepted hit. X's
// native rifle gains eight levels between its first and third bands.
// Keep the authored waves, allies, buildings, ammo and revival clocks.
export function installDifficulty(w){
  const x=w.game==='x',label=x?'C2x':'C3',id=x?176:2098
  const hooks=w.hooks[label]={...w.hooks[label]},prior=hooks[id]
  const boost=x?1.2:1.25
  const metrics=w.intensity={factor:boost,hits:[0,0],base:[0,0],scaled:[0,0]}
  let hero
  const active=new WeakSet()
  hooks[id]=(o,args,go,unit)=>{
    const call=prior?()=>prior(o,args,go,unit):go
    const s=w.rules
    if(s&&(!s.duo?.active||!s.link?.host||!s.life.first))return call()
    const seat=s?bySlot(s,o):x?(o instanceof (hero??=w.resolve('com.macrojoy.zgd.hero.HeroController'))?1:0):
      (o?.type==='player'||o?._type==='player'?1:0)
    if(!seat)return call()
    const hit=args[0],raw=x?hit:hit?.hp
    // Scripted kills, oxygen, falls and non-damaging effects keep
    // their normal path. Area attacks can reuse a single DataAttack.
    if(!Number.isFinite(raw)||raw<=0||raw>=(x?2147483647:500)||!x&&active.has(hit))return call()
    const scaled=x?Math.max(raw,Math.round(raw*boost)):Math.min(500,raw*boost)
    const hp=x?o.myHp:o._health?.hp
    if(x)args[0]=scaled
    else{active.add(hit);hit.hp=scaled}
    try{
      const result=call()
      if((x?o.myHp:o._health?.hp)<hp){
        metrics.hits[seat-1]++
        metrics.base[seat-1]+=raw
        metrics.scaled[seat-1]+=scaled
      }
      return result
    }finally{
      if(x)args[0]=raw
      else{hit.hp=raw;active.delete(hit)}
    }
  }
}
function secondX(s) {
  const {hook,on,w}=s
  let sim
  on('WorldX','start',(o,a,go)=>{sim=w.resolve('WorldX');return go()})
  hook(1819,(view,args,go)=>{
    const data=view._data
    if(data.target!=null)return go()
    // A snapshot can retire the target during the base's attack animation.
    // Use the native resting motion. Its next attack recomputes each cached
    // angle on NaN. Only the start of a new volley may rearm a barrel.
    for(let n=1;n<=4;n++){
      view['_weaponAngle'+n]=NaN
      if(data.attackTimer===1)view['_attacked'+n]=false
    }
    return view.revertAllWeapon()
  })
  hook(176,(o,args,go)=>{
    if(!combatant(s,o))return go()
    const old=o.myHp,who=args[2]==='hero'?sim?.credit:null
    const r=go()
    accept(s,o,old,o.myHp,who,null)
    return r
  })
  hook(283,(o,args,go)=>{
    if(!combatant(s,o)||o.targetName!=='allied')return go()
    const {p1:a,p2:b}=s.duo
    // Native findEnemy writes bulletDis only for entries that pass its
    // randomized reach, direction, vertical overlap and floor checks.
    const prevA=a.bulletDis,prevB=b.bulletDis,prior=o._data.target
    a.bulletDis=b.bulletDis=NaN
    try {
      const ok=go(),pick=o._data.target
      if(!ok||!bySlot(s,pick))return ok
      const dist=p=>s.live(p)&&Number.isFinite(p.bulletDis)?p.bulletDis:Infinity
      const candidate=decide(s,o,dist(a),dist(b),prior,o.type==='barbette')
      if(!candidate){o._data.target=null;return false}
      if(candidate!==pick){
        const list=o._data.weaponArr
        const index=list.findIndex(item=>item.range>candidate.bulletDis)
        if(index===-1)return ok
        o._data.target=candidate
        if(!list.some(item=>item.order===o._data.weaponOrder&&item.range>candidate.bulletDis))
          o.updateWeapon(index+1)
      }
      return ok
    } finally {
      if(Number.isNaN(a.bulletDis))a.bulletDis=prevA
      if(Number.isNaN(b.bulletDis))b.bulletDis=prevB
    }
  })
  on('WorldX','apply',(o,a,go)=>{
    const r=go()
    if(sim&&!s.link.host&&sim.actors)for(const entry of sim.actors) {
      if(!entry.a?._data)continue
      const n=entry.focus|0
      // A released target is distinct from the first seat. Never attach a
      // gun to an absent or retired ally on a late snapshot.
      entry.a._data.target=n===-1?s.duo.p1:n===-2?s.duo.p2:
        n>0?sim.keys.bucket(n).get(n)?.a??null:null
    }
    return r
  })
}

function third(s) {
  const {hook}=s
  // A wide mirrored block can have an offscreen sprite origin while the
  // narrow collision box is fully visible. Retain the stock camera filter
  // and let the normal point test decide whether the projectile hit.
  let camera
  hook(2130,(o,args,go)=>{
    const visible=go()
    if(visible||!o?._name?.startsWith('Block_')||!o._view?.parent||!o._hit||!o.visible||o.isDead)return visible
    const space=s.duo?.d?.container_critter
    if(!space||!o._hit.getBounds)return visible
    const rect=o._hit.getBounds(space)
    if(!rect||rect.width<=0||rect.height<=0||!Number.isFinite(rect.x+rect.y+rect.width+rect.height))return visible
    camera??=s.w.resolve('com.macrojoy.gus.camera.CameraBy2D')
    const onScreen=camera.isRectangleInScreen(rect)
    if(onScreen)s.visibleBlocks=(s.visibleBlocks||0)+1
    return !!onScreen
  })
  const stale=p=>p&&p.type==='player'&&(!bySlot(s,p)||!s.live(p)||p!==s.duo.p1&&p!==s.duo.p2)
  const usable=p=>s.live(p)&&!p.isDead&&!!(p.x||p.y)&&p.isInUpdate()&&
    s.link.camera.isInScreen(p.myX,p.myY,1.5)
  hook(3692,(o,a,go)=>{
    if(!combatant(s,o)||!['enemy','gunbuild','trap'].includes(o._type)&&!boss(o))return go()
    if(stale(o._myEnemy))o._myEnemy=null
    const r=go(),held=o._myEnemy
    if(held&&!bySlot(s,held)&&held.type!=='player')return r
    const distance=p=>usable(p)?Math.hypot(p.myX-o.myX,p.myY-o.myY):Infinity
    const {p1,p2}=s.duo
    const pick=decide(s,o,distance(p1),distance(p2),held,boss(o))
    o._myEnemy=pick??(held&&!stale(held)&&held.isInUpdate()&&!held.isDead?held:null)
    return r
  })
  function aim(o) {
    const p=o._myEnemy
    if(p&&!stale(p))return p
    return s.live(s.duo.p1)?s.duo.p1:s.live(s.duo.p2)?s.duo.p2:null
  }
  hook(3705,(o,args,go)=>{
    if(!combatant(s,o)||o._myEnemy&&!stale(o._myEnemy))return go()
    const p=aim(o)
    if(!p)return
    o._myEnemy=p
    try{return go()}finally{if(o._myEnemy===p)o._myEnemy=null}
  })
  hook(4719,(o,a,go)=>{
    if(!combatant(s,o))return go()
    const d=s.duo.d,old=d.player,p=aim(o)
    if(!p)return false
    d.player=p
    try{return go()}finally{d.player=old}
  })
  hook(2098,(o,[hit],go)=>{
    if(!combatant(s,o))return go()
    const hp=o._health?.hp,owner=hit?.attacker
    const r=go()
    accept(s,o,hp,o._health?.hp??0,owner,hit)
    return r
  })
}
export function combat(s) {
  if(s.isX)secondX(s)
  else third(s)
}
