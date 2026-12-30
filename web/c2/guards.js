// A hold_camera team unlocks the route in its real death callbacks.
// Co-op can backtrack, then pan past a wounded member of that team. The
// native offscreen sweep silently drops it and strands the surviving side.
function required(e) {
  return !!(e.live&&e.isEnemy&&e.blood>0&&e.allow_area_array!=null&&
            Array.isArray(e.my_team)&&e.my_team.includes(e))
}

// A living guard can be several screens behind both players. Once the
// group is out of sight for two seconds, point back to it using the same
// arrow slot on both clients. Never guide players to an unspawned wave.
function guide(r){
  let last,seen,epoch
  const reset=()=>{last=null}
  return function(enabled){
    const m=r.main,level=r.stages+'_'+r.stages_section,dir=r['stg_direct_'+level]
    const lock=r['allow_area_array_'+level]
    if(!enabled||Math.abs(dir)!==1||!Number.isFinite(lock)||r.ending||r.exiting||
       !(m?.player?.live||m?.coopPlayer?.live))return reset()
    // During the horse chase the game uses a local gate in a repeating
    // strip of road. Elsewhere wait until the camera reaches the stop.
    if(Math.abs(lock-m._x)>1&&!(level==='2_7'&&lock===-5310&&m._x<-6000))return reset()
    let target,distance=Infinity
    for(const e of m.enemies?.__d?.kids?.values()??[]){
      if(!required(e)||e.allow_area_array===lock)continue
      const dx=dir*(295-e._x-m._x)
      if(Math.abs(dx)<350)return reset()
      if(dx>=350&&dx<distance){target=e;distance=dx}
    }
    if(!target)return reset()
    if(last!==target||epoch!==r.epoch){
      last=target;epoch=r.epoch;seen=r.clock
    }
    if(r.clock-seen<70)return
    const y=target._y+m._y-32
    return [-dir,dir===1?39:551,Number.isFinite(y)?Math.max(64,Math.min(355,y)):195]
  }
}

export function protectGates(r) {
  r.guardGuide=guide(r)
  const sweep=r.remove_thingsAction
  if(typeof sweep!=='function')return
  r.remove_thingsAction=function(...args) {
    const keep=[]
    try {
      for(const e of r.main?.enemies?.__d?.kids?.values()??[]) {
        if(e.active_moved||e.cantRemoveByFar||!required(e))continue
        keep.push([e,Object.hasOwn(e,'cantRemoveByFar'),e.cantRemoveByFar])
        e.cantRemoveByFar=true
      }
      return sweep.apply(this,args)
    }finally{
      for(const [e,own,flag] of keep){
        if(own)e.cantRemoveByFar=flag
        else delete e.cantRemoveByFar
      }
    }
  }
}
