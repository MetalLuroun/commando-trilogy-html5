import {Point} from './geometry.js'
import {follow} from '../shared/rules.js'
import {pairLimits} from '../shared/pair.js'

// The authored exit may be at the left edge or on a different floor.
// Use the trailing player's route to the real marker, not the camera velocity.
export function regroup(a,b,exit){
  const players=[a,b].map(p=>({x:p.myX,y:p.myY,alive:true}))
  const near=players.map(p=>Math.abs(p.x-exit.myX)<=132&&Math.abs(p.y-exit.myY)<=104)
  if(near[0]===near[1])return null
  const tail=players[+near[0]]
  const x=exit.myX-tail.x,y=exit.myY-tail.y
  return Math.abs(y)>Math.abs(x)&&Math.abs(y)>84
    ?follow(...players,2*Math.sign(y),near,72)
    :follow(...players,Math.sign(x),near,104)
}

// Borrow only the read pointer a native contact test expects. Invoking the
// public setter here would clear the pressed keys and rebind the controller.
function withSeat(s,actor,run) {
  const ctl=s.duo.d.control,old=ctl?._controler
  if(!old||actor===old)return run()
  ctl._controler=actor
  try{return run()}
  finally{if(ctl._controler===actor&&s.duo.exitScript!==ctl)ctl._controler=old}
}
function withPlayer(d,actor,run) {
  const old=d.player
  if(!old||actor===old)return run()
  d.player=actor
  try{return run()}
  finally{if(d.player===actor)d.player=old}
}

// A switchback can put the same X coordinate on two different floors.
// Keep an open walking exit armed until both living players fit in the
// shared view. This never moves a player or intercepts vehicle scripts.
export function floorWait(a,b,contact,span){
  if(contact!==a&&contact!==b)return null
  const other=contact===a?b:a
  const delta=contact.myY-other.myY
  if(!(Math.abs(delta)>span))return null
  return {seat:other===b?2:1,dir:2*Math.sign(delta)}
}

export function interactions(s) {
  if(s.isX)return
  const {hook,on}=s
  const span=pairLimits(s.w.width,s.w.height)
  const ready=()=>s.duo?.active&&s.duo.p1&&s.duo.p2&&s.life.first&&s.link.host
  const people=()=>[s.duo.p1,s.duo.p2].filter(s.live)
  // ControlHorse and ControlMoto also move the camera when teleported.
  // A revival on an active road is a seat placement, never a track reset.
  let returning=null
  on('Life','advance',(o,[p,mate],go)=>{
    if(!ready()||s.life.state(p)?.timer!==1||!s.live(mate))return go()
    const left=s.mounts.code(p),right=s.mounts.code(mate)
    if(!(left===1&&right===1||[5,6].includes(left)&&[5,6].includes(right)))return go()
    returning={p,mate}
    try{return go()}finally{returning=null}
  })
  on('Duo','ignoreTravel',(o,[p],go)=>returning?.p===p||go())
  for(const method of [4046,4098])hook(method,(p,a,go)=>{
    if(returning?.p===p&&Math.abs(a[0]-returning.mate.myX)<.5){
      const x=a[0]+s.duo.d.container_move.x
      const side=x<155?1:x>453?-1:p===s.duo.p1?-1:1
      a[0]+=side*92
    }
    return go()
  })
  on('Life','hide',(o,[p,b],go)=>{
    if(b&&p?._downobject)p.removeDownObject()
    return go()
  })
  // The first playable frame of 3-5 precedes the first network sample.
  // The initial walking body has generation one on both machines. Never
  // infer later generations, which may include an unseen dismount.
  on('Mounts','tick',(o,a,go)=>{
    const result=go(),m=s.mounts,d=s.duo
    if(!s.link.host&&d.active&&d.p1&&d.p2&&m.last&&m.epochs){
      for(const [i,p] of [d.p1,d.p2].entries()){
        if(m.last[i]===-1&&m.epochs[i]===0&&m.code(p)===0){
          m.last[i]=0
          m.epochs[i]=1
        }
      }
    }
    return result
  })
  // HideEnemy calls the native pass check before testing player contact.
  // At this point the stage has checked every enemy, boss, key and lock.
  hook(56,(o,args,go)=>{
    const code=go()
    if(active?.id===4266&&args[0]===active.o&&code>0&&s.live(s.duo.p1)&&s.live(s.duo.p2)){
      const {p1,p2}=s.duo
      const wait=floorWait(p1,p2,active.actor,span.dy)
      if(wait&&!s.scrolling()&&s.link.staircase(p1)>0&&s.link.staircase(p2)>0){
        s.hint={...wait,at:s.w.tick}
        // Native HideEnemy only deletes its sensor for a non-blocked
        // pass. Let it retry next tick with fresh health and positions.
        return -1
      }
      const cue=regroup(p1,p2,active.o)
      if(cue)s.hint={...cue,at:s.w.tick}
    }
    return code
  })
  const markers=new Set()
  let active=null,remoteSeat=0
  // A world snapshot can precede the local camera streaming its sensor.
  // Static trigger coordinates are unique within the current section.
  const sensors=new Map()
  for(const id of [455,462])hook(id,(factory,[row],go)=>{
    if(!s.duo?.active||s.link.host||!row||row[0]!== (id===455?'Hide':'CameraHide'))return go()
    const key=[row[0],row[1],row[2],row[3]].join('|')
    const seen=sensors.get(key)
    if(seen?.parent&&!seen.isDead)return seen
    const sensor=go()
    if(sensor&&sensors.size<64)sensors.set(key,sensor)
    return sensor
  })
  const tag=(id,o)=>[id===4266?2:1,Math.round(o.myX),Math.round(o.myY)].join(',')
  // An OP switch has two timelines. The switch's HP is in World3 but
  // Step_1 also stores a fractional displacement in a separate hit mask.
  // Pair the displacement with the numbered snapshot, not the next tick.
  const blocks=new Map(),incoming=new Map()
  let samples=[],newest=0,displayed=0,deliver=null
  hook(458,(factory,[row],go)=>{
    const block=go()
    if(block&&row?.[1]==='Step_1'&&Number.isInteger(row[5])&&blocks.size<16)
      blocks.set(row[5],block)
    return block
  })
  function blockPoses(code){
    const rows=[]
    for(const [id,b] of blocks){
      if(!b.parent||!b._mc||!b._move_x)continue
      const phase=(b._mc.x-b._offset_x)/b._move_x
      if(Number.isFinite(phase)&&Math.abs(phase)<=2)rows.push(code,id,Math.round(phase*100000))
    }
    return rows
  }
  on('World3','capture',(o,args,go)=>{
    const result=go()
    samples=blockPoses(3)
    return result
  })
  // Link.packet is assembled before movement. Only on a map with this
  // switch, seal it at the end of the same tick. Both positions travel
  // together so that collision and rendering can each use their own pose.
  s.sealAfterMove=fn=>{if(samples.length)deliver=fn;else fn()}
  // A new movement packet can arrive between two complete world snapshots.
  // Never replace it with an older copy while applying the world snapshot.
  const syncBlocks=(frame,after=false)=>{
    if(frame>=displayed&&incoming.has(frame)){
      const sample=incoming.get(frame)
      for(const [id,phase] of after&&sample.post.length?sample.post:sample.pre){
        const b=blocks.get(id)
        if(!b?.parent||!b._mc||!b._position)continue
        b._pos_x=phase*b._move_x;b._pos_y=phase*b._move_y
        b._mc.x=b._pos_x+b._offset_x;b._mc.y=b._pos_y+b._offset_y
        if(b._map){
          b._map.x=b._position.x+b._map_offset_x+b._pos_x
          b._map.y=b._position.y+b._map_offset_y+b._pos_y
        }
      }
      displayed=frame
      for(const key of incoming.keys())if(key<frame)incoming.delete(key)
    }
  }
  on('World3','apply',(o,args,go)=>{
    const sync=s.w.resolve('World3'),before=sync.frameNo
    const result=go()
    if(sync.frameNo!==before)syncBlocks(sync.frameNo)
    return result
  })
  s.before.push(()=>{if(newest>displayed)syncBlocks(newest)})
  let painted=0
  s.after.push(()=>{
    if(deliver){
      const fn=deliver;deliver=null
      samples.push(...blockPoses(5));fn()
    }
    if(newest>painted){syncBlocks(newest,true);painted=newest}
  })
  s.exportRail=c=>{
    const hint=s.hint
    const extra=hint&&s.w.tick-hint.at<=2&&!s.duo.exitSeat?[4,hint.seat,hint.dir]:[]
    return [c._lockLR|0,c._lockUD|0,s.duo.exitSeat|0,...markers,...samples,...extra].join(',')
  }
  s.readRail=(text,tick)=>{
    const a=text.split(',').map(Number)
    if(a.length<3||a.length>198||a.length%3||!a.every(Number.isSafeInteger)||a.slice(0,3).some(v=>v<0||v>2))return null
    remoteSeat=a[2];s.hint=null
    for(let i=3;i<a.length&&markers.size<32;i+=3)if(a[i]===1||a[i]===2)markers.add(a.slice(i,i+3).join(','))
    const pre=[],post=[]
    for(let i=3;i<a.length;i+=3){
      if(a[i]===4&&[1,2].includes(a[i+1])&&[1,-1,2,-2].includes(a[i+2]))
        s.hint={seat:a[i+1],dir:a[i+2],at:s.w.tick}
      const target=a[i]===3?pre:a[i]===5?post:null
      if(target&&target.length<16&&Math.abs(a[i+2])<=200000)target.push([a[i+1],a[i+2]/100000])
    }
    if(pre.length){
      if(incoming.size>=8)incoming.delete(incoming.keys().next().value)
      incoming.set(tick,{pre,post});newest=tick
    }
    return a.slice(0,2)
  }
  on('Duo','bindExit',(o,[controller],go)=>{
    if(!s.link.host&&remoteSeat&&controller&&s.life.acceptingExit){
      const p=s.duo['p'+remoteSeat]
      if(s.live(p))controller._controler=p
    }
    return go()
  })
  hook(2211,(o,a,go)=>{
    if(o===active?.o&&markers.size<32)markers.add(active.key)
    return go()
  })
  for(const id of [3771,4266])hook(id,(o,args,go)=>{
    if(!s.duo?.active||!s.duo.p2)return go()
    // The host consumes the original marker once. A late remote pose must
    // not complete a round or turn the stage independently on the peer.
    if(!s.link.host){
      if(markers.has(tag(id,o))&&o.parent)o.deleteMe()
      return
    }
    const d=s.duo.d
    if(!ready()||!d.control?.controler)return go()
    const players=people()
    const actor=players.find(p=>{
      if(id===3771&&(Math.abs(o.myX-p.myX)>=100||Math.abs(o.myY-p.myY)>=100))return false
      const at=d.container_critter.localToGlobal(new Point(p.myX,p.myY))
      return o.isHitPoint(at.x,at.y)
    })
    // Even with no current contact, run the authored alive actor test
    // to retain the special turn recovery on the stepped switchback.
    if(actor||players.length){
      active={id,o,actor,key:tag(id,o)}
      try{return withSeat(s,actor??players[0],go)}finally{active=null}
    }
  })
  hook(36,(o,args,go)=>{
    if(!ready()||s.duo.stageNo!==3||s.duo.section!==7)return go()
    const players=people()
    return withPlayer(s.duo.d,players.find(p=>Math.abs(p.myY-543)<=30)??players[0]??null,go)
  })
  hook(38,(o,args,go)=>{
    if(!ready())return go()
    const players=people()
    return withPlayer(s.duo.d,players.find(p=>p._state?.state===p._state?.JUMP)??players[0]??null,go)
  })
  // The last two flights of 3-6 overlap the upper arena horizontally.
  // A jumping camera can enter the lock before either character has even
  // touched the top floor. Remember each landing across short jumps, not
  // across a fall, death or change of body. Spawn through the native row.
  const reached=new WeakMap()
  let upperPending=false,crossingPending=false
  function upperArena(result,screen){
    const cam=s.link.camera
    if(!screen||!cam)return result
    const alive=people()
    for(const p of alive){
      if(p.myY>screen.bottom||p.myY<screen.top-100)reached.delete(p)
      else if(p.myY<=screen.bottom-5&&s.link.landing(p))reached.set(p,s.life.state(p).generation)
    }
    upperPending=upperPending||result
    if(!upperPending||!alive.length||!s.link.control()||s.life.exitCode||cam.isLockScreen())return false
    if(!alive.every(p=>reached.has(p)&&reached.get(p)===s.life.state(p).generation&&
        p.myY<=screen.bottom-2&&p.myX>=screen.left-5&&p.myX<=screen.right+5))return false
    const sim=s.w.resolve('World3')
    if(sim.lock()||sim.waiting())return false
    upperPending=false
    return true
  }
  on('Duo','beginArena',(o,[hit,row],go)=>{
    const result=go()
    if(!ready()||!row||row[3])return result
    const {stageNo:n,section:m,p2,d}=s.duo,cam=s.link.camera
    const [area,screen,waves]=row
    if(n===3&&m===6&&waves?.length===2){
      if(+waves[0]===2&&+waves[1]===3)return upperArena(result,screen)
      // The second sensor overlaps the first. Crossing it during the
      // climb must never overtake the earlier, still-armed wave.
      if(+waves[0]===5&&+waves[1]===10){
        crossingPending=crossingPending||result
        if(!crossingPending)return false
        const level=s.w.resolve('ControlLevel').myLevel
        if(level.Lock(n,m).some(r=>r[2]?.[0]===2))return false
        const sim=s.w.resolve('World3')
        if(!s.link.control()||cam.isLockScreen()||sim.lock()||sim.waiting())return false
        const actors=people()
        if(!actors.length||actors.some(p=>p.myY>=screen.bottom||p.myX<screen.left-5||p.myX>screen.right+5))return false
        crossingPending=false
        return true
      }
    }
    if(result)return result
    // The short horizontal gallery in 3-4 is reached from alternating
    // lifts. With two players the camera can pass under the only sensor
    // for the plane wave. A player crossing on that gallery is sufficient.
    // Leave spawning, lock consumption and battle completion to the map.
    if(n===3&&m===4&&area&&screen&&waves?.length===1&&+waves[0]===9){
      if(!s.link.control()||cam.isLockScreen())return result
      const actors=people()
      // A downed partner can leave the camera below the gallery until
      // the surviving climber is already beyond the narrow trigger.
      if(!actors.some(p=>p.myX>=area.left&&p.myX<screen.right&&
          p.myY>=area.top&&p.myY<=screen.bottom))return result
      if(!actors.every(p=>p.myX>=screen.left-12&&p.myX<screen.right+12&&
          p.myY>=screen.top&&p.myY<=screen.bottom+12))return result
      const sim=s.w.resolve('World3')
      return !sim.lock()&&!sim.waiting()
    }
    if(!(n===1&&m===3||n===3&&m===5)||!s.live(p2)||!s.link.control()||!d.control?.controler)return result
    if(!area||!screen||!(n===1?waves?.length===2&&+waves[0]===3&&+waves[1]===4:+waves?.[0]===12))return result
    const sim=s.w.resolve('World3')
    return cam.X>=area.left&&cam.X<area.right&&cam.Y>=area.bottom&&cam.Y<screen.bottom&&
      p2.myX>=area.left&&p2.myX<screen.right&&p2.myY>=area.top&&p2.myY<=screen.bottom&&
      !cam.isLockScreen()&&!sim.lock()&&!sim.waiting()
  })
  hook(3212,(o,args,go)=>{
    if(!ready()||!s.duo.d.control?.controler)return go()
    const alive=people()
    return withSeat(s,alive.length===2?s.duo.d.control.controler:alive[0]??null,go)
  })
  hook(4466,(o,[range],go)=>{
    if(!ready())return go()
    const actors=people()
    const hit=actors.find(p=>Math.abs(o.myY-p.myY)<=50&&Math.abs(o.myX-p.myX)<=range)
    return withPlayer(s.duo.d,hit??actors[0]??null,go)
  })
  // A swinging plate has one action clock. Both bodies see the exact same
  // window and the original AI consumes the window once.
  for(const id of [4302,4305])hook(id,(o,args,go)=>{
    if(!ready()||!s.duo.d.control?.controler)return go()
    const list=people()
    if(!list.length)return
    const open=o._iscankilled
    const result=withSeat(s,list[0],go)
    if(list[1]){
      const after=o._iscankilled
      if(id===4305)o._iscankilled=open
      try{withSeat(s,list[1],go)}
      finally{if(id===4305)o._iscankilled=after}
    }
    return result
  })
}
