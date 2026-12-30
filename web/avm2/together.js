// Shared-screen constraints are applied inside each local movement step.
// Camera bounds never replace a collision, lift velocity or scripted exit.
import {pairLimits,steps,approach,cameraInterval} from '../shared/pair.js'

const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
export function together(s) {
  const {w,isX,hook,on}=s
  const {width,height}=w,span=pairLimits(width,height)
  const positions=new WeakMap()
  const oldX=new WeakMap()
  let low=Infinity,high=-Infinity
  const leader=()=>{
    const {p1:a,p2:b}=s.duo
    return !s.live(a)?b:!s.live(b)?a:null
  }
  function playable(){
    const d=s.duo
    return d?.active&&d.p1&&d.p2&&s.life.outcome<0&&!s.life.exitCode&&!d.exitSeat&&s.link.control()
  }
  function place(p,x) {
    if(isX) {
      p.myX=x
      p.updateView?.()
      p.updateLifeUI?.()
      p.updateMapUI?.()
    } else {
      p.moveXY(x,p.myY)
      if(p.getXspeed?.()*(x-oldX.get(p))>=0)p.setXspeed?.(0)
    }
  }
  function limit(p,bits) {
    if(!playable()||!s.live(p))return bits
    const peer=p===s.duo.p1?s.duo.p2:s.duo.p1
    if(!s.live(peer)||s.scrolling())return bits
    oldX.set(p,p.myX)
    return steps(bits,p.myX,peer.myX,span.dx)
  }
  on('Link','limit',(_,args,run)=>{
    const [p,raw]=args
    const native=run()
    if(!playable()||s.scrolling())return native
    let bits=native
    // A left or right input belongs to the player. Suppress any synthetic
    // inward walk from the old single-camera boundary logic.
    if((native&3)&~raw)bits=(native&~3)|(raw&3)
    if(leader()===p&&(isX||!s.link.camera.isLockScreen()))bits=(native&~3)|(raw&3)
    return limit(p,bits)
  })
  function collect() {
    if(!playable())return
    const d=s.duo
    for(const p of [d.p1,d.p2]) {
      oldX.set(p,p.myX)
      const a=positions.get(p)
      if(!a||a.generation!==s.life.state(p).generation)positions.set(p,{generation:s.life.state(p).generation})
    }
    if(!isX) {
      const x=s.link.camera.X
      if(Number.isFinite(x)){low=Math.min(low,x);high=Math.max(high,x)}
    }
  }
  function constrain() {
    if(!playable()||s.scrolling())return
    const {p1:a,p2:b}=s.duo
    if(!s.live(a)||!s.live(b))return
    const p=s.link.host?a:b,other=p===a?b:a
    const own=positions.get(p),last=oldX.get(p),otherLast=oldX.get(other)
    if(!own||!Number.isFinite(last)||!Number.isFinite(otherLast))return
    const delta=p.myX-last,side=Math.sign(p.myX-other.myX)
    if(Math.abs(delta)>42||Math.abs(other.myX-otherLast)>85)return
    if(!isX&&(s.life.state(p).rejected||p._state?.isDie))return
    // A transport in progress can move both bodies through the same
    // amount. Compare displacement relative to that shared translation.
    const share=Math.sign(delta)===Math.sign(other.myX-otherLast)?
      Math.sign(delta)*Math.min(Math.abs(delta),Math.abs(other.myX-otherLast)):0
    let x=approach(last+share,p.myX,other.myX,span.dx)
    if((x-last)*side>0) {
      own.budget=(own.until>=w.tick&&own.side===side?own.budget:0)+(x-last)*side
      own.until=w.tick+w.rate;own.side=side
    }
    const excess=Math.abs(x-other.myX)-span.dx
    if(excess>0&&own.until>=w.tick&&own.side===side&&own.budget>0) {
      const back=Math.min(excess,own.budget,18)
      x-=back*side;own.budget-=back
    }
    if(Math.abs(p.myX-x)>.001)place(p,x)
    // A remote pose can take a predictive stride after Link.receive.
    // Discard only the outward part of that stride on this display.
    const shown=approach(otherLast+share,other.myX,p.myX,span.dx)
    if(Math.abs(other.myX-shown)>.001)place(other,shown)
  }
  function frameX(run) {
    const {p1:a,p2:b,g}=s.duo,link=s.link,view=g.main
    const follow=leader()
    if(!follow||follow===a)run()
    if(!s.live(a)&&!s.live(b))return
    const old=view.x,y=view.y,remote=!link.host&&link.firstCam
    const l=follow??a,r=follow??b
    let x=remote?link.lastCamX:old
    if(!remote&&follow===b)x+=clamp(295-b.myX-x,-8,8)
    x=-cameraInterval(-x,l.myX,r.myX,width,64,64)
    view.x=clamp(x,-3010,0)
    if(follow===b)view.y=link.localFloorY(remote?link.lastCamY:y,b)
    if(view.x!==old||view.y!==y)g.mapCTL.updateMap()
  }
  // At the two deep drops onto Lift_16 the camera's eight-pixel scroll
  // can still be on the previous floor when the local feet have landed.
  // Use the live contact on that exact deck, including the first frame
  // before the ride pointer is set. A missed platform keeps the old view.
  function followLanding(d,link,c){
    const deck=d.section===2?[3484,472]:d.section===6?[977,943]:null
    if(!deck||c.isLockScreen()||c._switch_lock||c._lockUD===2||link.host&&c._lockY)return
    const p=link.host?d.p1:d.p2
    if(!s.live(p)||Math.abs(p.myX-deck[0])>94||Math.abs(p.myY-deck[1])>3||
       s.life.state(p).fall||s.mounts.code(p)!==0)return
    const native=c._sy-height/2
    const feet=Math.ceil(p.myY-height+8)
    if(feet<=native||!w.resolve('Platforms').underfoot(p))return
    const map=w.resolve('com.macrojoy.gus.map.Map2D').rectangle
    const rail=c._resident_lock
    const bottom=Math.min(map.y+map.height,rail?rail.y+rail.height:Infinity)
    const goal=Math.min(feet,Math.floor(bottom-height))
    if(goal<=native)return
    // A guest can receive the same old host height for several frames.
    // Ease from the last rendered position so those packets cannot undo
    // a landing. Neither the authored camera target nor the bodies move.
    const top=-d.d.container_move.y
    const step=clamp(Math.ceil((goal-top)*2/3),8,40)
    c._sy=height/2+Math.max(native,Math.min(goal,top+step))
  }
  on('Link','frame',(_,args,run)=>{
    if(!playable()||s.scrolling())return run()
    if(isX)return frameX(run)
    const link=s.link,d=s.duo,c=link.camera,focus=leader()
    let result
    if(focus!==d.p2)result=run()
    // The original camera has already considered the living player in
    // findPosEvent. Do not overwrite its result with the death location.
    else if(!link.host&&link.firstCam){
      c._sx=304-link.lastCamX
      c._sy=200-link.guestY(link.lastCamY,d.p2)
    }
    // 1-2 has four overlapping walks. Returning to the left on the
    // lower slope can put a standing player below the one-way camera.
    // Follow only confirmed ground. Leave a real fall, a jump, an arena
    // lock or a vehicle to its own script and never move either body.
    if(link.host&&d.stageNo===1&&d.section===2&&!c.isLockScreen()){
      const actor=focus??d.p1
      if(actor.myY+height/2-c._sy>height-1&&s.live(actor)){
        const extent=link.staircase(actor)
        if(extent>0&&w.resolve('Platforms').underfoot(actor)){
          c._sy=Math.max(c._sy,height/2+Math.min(extent,Math.ceil(actor.myY-(height-5))))
        }
      }
    }
    if(d.stageNo===2)followLanding(d,link,c)
    return result
  })
  if(!isX){
    // When the upper player is safely walking in their own view, moving
    // the lower camera must not count as the upper player falling out.
    on('Life','outside',(_,args,run)=>{
      const p=args[0],d=s.duo
      if(d?.stageNo===1&&d.section===2&&s.link.host&&p===d.p2&&playable()&&
         s.live(p)&&s.live(d.p1)&&p.myY+d.d.container_move.y<0&&
         s.link.staircase(p)>0&&!s.life.state(p).fall&&
         (p._state?.isJump||w.resolve('Platforms').underfoot(p)))
        return true
      return run()
    })
    hook(407,(cam,args,run)=>{
      if(!playable()||s.scrolling()||!s.link.host||cam.isLockScreen())return run()
      const old=cam._myLooker,{p1:a,p2:b}=s.duo
      if(old!==a&&old!==b)return run()
      const follow=leader()
      const wide=!follow&&Math.abs(a.myX-b.myX)>170
      if(follow)cam._myLooker=follow
      try {
        const result=run()
        if(wide&&!cam._lockX) {
          const center=cameraInterval(cam._posx-width/2,a.myX,b.myX,width,70,70)+width/2
          if(Number.isFinite(center)&&center!==cam._posx){cam._posx=center;cam._isMove=true}
        }
        return result
      } finally {cam._myLooker=old}
    })
    hook(408,(cam,args,run)=>{
      if(!playable()||s.scrolling()||!s.link.host||cam.isLockScreen())return run()
      const dir=cam._lockLR
      const forward=dir===1,allow=forward?cam._posx<cam.X&&cam.X>low:dir===2&&cam._posx>cam.X&&cam.X<high
      if(!allow)return run()
      // Walk back only through already revealed terrain. The canonical
      // direction, battle gates and authored vertical locks remain intact.
      cam._posx=clamp(cam._posx,low,high)
      cam._lockLR=0
      try{return run()}finally{cam._lockLR=dir}
    })
  }
  on('Link','packet',(_,args,send)=>{
    constrain()
    const p=s.link.host?s.duo.p1:s.duo.p2
    if(p)oldX.set(p,p.myX)
    return send()
  })
  s.before.push(collect);s.after.push(constrain)
}
