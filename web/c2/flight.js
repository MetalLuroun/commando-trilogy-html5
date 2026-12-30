// Two original, independent carriers in 4-24. Only the first one owns the
// scroll and the four boss phases. The second is a physical landing surface.
// The guest owns horizontal movement, so that displacement must never appear
// in the accumulated scripted travel on top of an acknowledged local step.
const GAP=122, STEP=3.5, FOOT=24
const clamp=(value,lo,hi)=>Math.max(lo,Math.min(hi,value))
const isRocket=o=>o?.linkId===8158
const isPad=o=>o?.linkId===8174
export function flyingPlatforms(r) {
  const create=r.add_object
  r.add_object=function(label,x,y,...options) {
    if(label!=='变形平台'||r.stages!==4||r.stages_section!==24)return create.apply(this,arguments)
    const lead=create.call(this,label,x+72,y,...options)
    const other=create.call(this,label,x-72,y,...options)
    lead.partner=other
    other.leadPad=lead
    other.area_strict=lead.area_strict=40
    // The scene adds lead.startAction after add_object returns. Either
    // authentic foot contact may run that callback once, including 2P's.
    other.startAction=()=>{
      if(lead.startAction && !lead.launched) {
        const launch=lead.startAction
        lead.launched=true
        delete lead.startAction
        launch.call(lead)
      }
      delete other.startAction
    }
    return lead
  }
}
export function cruising(r) {
  const deck=r.flightStage
  return !!(deck?.partner && r.active_map_drawer===deck && !deck.transfer && deck._currentframe<22)
}
export function bounds(r,slot) {
  const moving=r.flightStage
  if(moving?.transfer&&!moving.lose_player) {
    const x=slot===1?moving._x:moving.partner._x
    return [x-24,x+24]
  }
  if(!cruising(r))return null
  const lead=r.flightStage,second=lead.partner
  const edge=lead.rail
  return slot===1?[second._x+GAP,edge+279]:[edge,lead._x-GAP]
}
export function moveDeck(r,p) {
  const remote=r.daLocal && p._slot===2
  const d=remote?p.pilotPad:p._slot===2?r.flightStage?.partner:r.flightStage
  if(!d||!isPad(d)||!p.live||d._currentframe>=22)return
  if(remote ? d.frameSeen!==r.renderId : !cruising(r))return
  let [lo,hi]=remote?[r.player_min_x,r.player_max_x]:bounds(r,p._slot)
  if(!Number.isFinite(lo)||!Number.isFinite(hi)||lo>hi)return
  // Walk a short distance across the deck, then steer it with the same
  // directional input. Reversing can never push the waiting player's pad.
  const prev=remote&&Number.isFinite(p.pilotX)?p.pilotX:d._x
  const dx=clamp(p._x-prev,-STEP,STEP)
  d._x=clamp(prev+dx,lo,hi)
  p._x=clamp(p._x,Math.max(lo,d._x-24),Math.min(hi,d._x+24))
  if(remote)p.pilotX=d._x
}
export function restoreDeck(r,p,deck) {
  if(!isPad(deck)||deck._currentframe>=22) {
    p.pilotPad=null;p.pilotX=null
    return
  }
  if(p.pilotPad!==deck||p.pilotLife!==p.deaths||!p.live) {
    p.pilotX=deck._x;p.pilotLife=p.deaths;p.pilotPad=deck
  }
  // Authoritative snapshots are older than the guest's current pad.
  // Reapply the local seat before testing the next jump or bullet.
  const lo=r.player_min_x,hi=r.player_max_x
  if(Number.isFinite(lo)&&Number.isFinite(hi)&&lo<=hi)deck._x=clamp(p.pilotX,lo,hi)
}
export function seat(r,p,other) {
  const deck=r.flightStage
  const own=p._slot===2?deck?.partner:deck
  r.coResetFeet(p)
  if(isRocket(r.bossRef)&&r.bossRef.get_player) {
    const dock=landing(r,r.bossRef,p._slot)
    p._x=dock.x;p._y=dock.y
  } else if(own && (deck===r.active_map_drawer||deck?.transfer)) {
    p._x=own._x;p._y=own._y+FOOT
  } else if(other?.live) {
    p._x=other._x+(p._slot===2?-12:12)
    p._y=other._y
  }
  p.xspeed=p.yspeed=p.stuck=0;p.in_water=false
}
function lift(r,deck,a,b) {
  const wing=deck.partner
  const dy=deck.move_speed=Math.max(-10,(deck.move_speed||0)-.5)
  r.active_object_speed=dy
  deck._y+=dy
  wing._y=deck._y
  if(a?.live)a._y+=dy
  if(b?.live)b._y+=dy
  r.daTranslate?.(0,dy)
  if(!a.live)deck._x=deck.rail+279
  if(!b.live)wing._x=deck.rail
  const [lo,hi]=bounds(r,1)
  r.player_min_x=lo;r.player_max_x=hi
}
// Sample the curved rocket hull, using the native collision mask for
// each foot. The hit shape is rigid throughout the last attack phase.
export function landing(r,boss,slot) {
  const offset=slot===1?40:-39
  const x=boss._x+offset
  const cache=boss.seatLines??={}
  if(cache[slot]==null && boss.g){
    for(let h=-89;h<15;h++){
      if(r.get_ground_hit(boss.g,x+r.main._x,boss._y+r.main._y+h,false)>0){
        cache[slot]=h-1;break
      }
    }
  }
  return {x,y:boss._y+(cache[slot]??-76)}
}
function dock(r,deck,boss) {
  const wing=deck.partner
  const plan=deck.transfer??={elapsed:0,start:[deck._x,wing._x],base:deck._y+r.main._y}
  if(!plan.elapsed) {
    // Fire the second destruction animation exactly once. The lead
    // animation alone owns the authored scene/health-bar callbacks.
    wing.gotoAndStop('die')
    wing.dieEvents=()=>{}
  }
  const t=Math.min(1,++plan.elapsed/28),blend=t*t*(3-2*t)
  const crew=[r.main.player,r.main.coopPlayer]
  for(const [j,platform] of [deck,wing].entries()) {
    const p=crew[j]
    const end=landing(r,boss,j+1)
    const x=plan.start[j]+(end.x-plan.start[j])*blend
    const initial=plan.base-r.main._y+(boss.yspeed||-10)
    const y=initial+(end.y-FOOT-initial)*blend
    const dx=x-platform._x,dy=y-platform._y
    platform._x=x;platform._y=y
    if(p.live) {
      p._x+=dx;p._y+=dy
      p.ax+=dx;p.ay+=dy
    }
    if(j===1)r.daTranslate?.(dx,dy)
  }
  r.active_object_speed=boss.yspeed||-10
  if(t>=1) {
    // No reset of the falling/jumping timeline, trigger, ammo or gun.
    // From this frame both players use the rocket's own world motion.
    r.active_map_drawer=boss
    const start=boss.boardWithCrew??boss.startAction
    if(start)start.call(boss)
    delete boss.boardWithCrew
    delete boss.startAction
    boss.get_player=deck.lose_player=true
    delete r.player_min_x;delete r.player_max_x
    deck._visible=wing._visible=false
    deck.removeMovieClip()
    wing.removeMovieClip()
  } else {
    r.player_min_x=deck._x-24;r.player_max_x=deck._x+24
  }
}
// A jumping foot can touch the hull before a second passenger arrives.
// Defer the one-shot ownership change until the entire crossing completes.
export function crewHandoff(r) {
  const boss=r.bossRef
  if(!isRocket(boss)||boss.get_player||!boss.startAction||boss.boardWithCrew)return
  boss.boardWithCrew=boss.startAction
  delete boss.startAction
}
export function flightFrame(r,ob) {
  const {player:a,coopPlayer:b}=r.main
  if(r.game_paused||(!a?.live&&!b?.live))return
  const deck=r.flightStage,wing=deck?.partner
  if(ob===deck&&wing) {
    if(deck.lose_player)return
    const boss=r.bossRef
    if(isRocket(boss)&&(deck.transfer||deck._currentframe>=22||r.active_map_drawer===boss))return dock(r,deck,boss)
    return lift(r,deck,a,b)
  }
  const rider=ob.targeter===b&&b.live?b:a.live?a:b
  const other=rider===a?b:a
  if(ob===deck||isRocket(ob))ob.targeter=rider
  const x=rider._x,y=rider._y
  ob.flightOriginal.call(ob)
  const dx=rider._x-x,dy=rider._y-y
  if((ob===deck||isRocket(ob))&&(dx||dy)){
    if(other.live){other._x+=dx;other._y+=dy}
    r.daTranslate?.(dx,dy)
  }
  if(isRocket(ob)&&ob.get_player)r.active_object_speed=ob.yspeed||-10
}
export function launch(r,deck,a,b) {
  r.flightStage=deck
  deck.launched=true
  delete deck.startAction
  delete deck.partner.startAction
  deck.rail=deck._x-72-108
  if(r.main.targetX===-590&&r.main.targetY===0)r.main.targetY=undefined
  r.daJourneyStart?.()
  if(a?.live)seat(r,a,b)
  if(b?.live)seat(r,b,a)
  const [lo,hi]=bounds(r,1)
  r.player_min_x=lo;r.player_max_x=hi
}
