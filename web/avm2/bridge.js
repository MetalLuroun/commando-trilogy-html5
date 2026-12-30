// In 5-3 the camera can see the fifth wave from the pit under the
// bridge. Locking the view there cuts off the run-up to its only jump.
// Keep the level's own wave pending until the party is on the crossing.
export function bridge(s) {
  if(s.isX)return
  let pending=false
  s.on('Duo','beginArena',(_,args,go)=>{
    const allowed=go()
    const d=s.duo,row=args[1]
    if(!d?.active||!s.link.host||d.stageNo!==5||d.section!==3||
       !row||row[3]||row[2]?.length!==1||+row[2][0]!==5)return allowed
    if(!allowed&&!pending)return false
    const [area,screen]=row
    const cam=s.link.camera
    if(!area||!screen||!cam)return allowed
    pending=true
    if(!s.link.control()||cam.isLockScreen()||!s.life.first||s.life.exitCode)return false
    const people=[d.p1,d.p2].filter(s.live)
    if(!people.length)return false
    // The catwalk starts at x=3531. The two solid supports below its
    // lip end at x=3688. A teammate past both supports may drop down.
    const crossed=p=>p.myX>=3688||p.myX>=3531&&p.myY<=204&&
      !p._state?.isJump&&Math.abs(p.getYspeed())<=1
    if(!people.every(crossed))return false
    // The camera may have moved a few strides past the sensor while
    // waiting for a partner. Only allow the deferred row in its own arena.
    if(!allowed&&!(cam.X>=area.right&&cam.X<screen.right&&
       cam.Y>=screen.top&&cam.Y<screen.bottom))return false
    pending=false
    return true
  })
}
