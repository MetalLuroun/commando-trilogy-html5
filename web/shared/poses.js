// Sample only the nested artwork of an existing character. Replaying its
// scripts would alter lives, collisions, score and the host's actor list.
import {colors,slots} from '../movie.js'

export function artwork(ctx,pack,id,t,cx=null,depth=0,ratio=0) {
  if(depth>18)return
  const clip=pack.doc.clips[id]
  if(!clip){pack.art.draw(ctx,id,cx,ratio);return}
  const frame=Math.max(1,Math.min(clip.count,1+Math.floor(t)))
  for(const row of slots(clip,frame).values()){
    if(!row.id||row.clipDepth||row.visible===false)continue
    const mix=colors(cx,row.cx)
    if(mix&&mix[3]<=0&&mix[7]<=0)continue
    ctx.save()
    if(row.matrix)ctx.transform(...row.matrix)
    artwork(ctx,pack,row.id,frame-row.first,mix,depth+1,row.ratio)
    ctx.restore()
  }
}

export function fallPose(pack,body,label='die1'){
  const clip=pack.doc.clips[body],n=clip?.labels?.[label]||clip?.labels?.die1
  if(!n)return null
  const list=[...slots(clip,n).values()].filter(v=>v.id&&!v.clipDepth)
  const row=list.find(v=>v.name==='mc')||list.find(v=>!v.name)
  if(!row)return null
  const length=pack.doc.clips[row.id]?.count??1
  // Some timelines stand up at the end of the nonlethal hit sequence.
  // Death holds the final grounded pose until the normal fade instead.
  const last=pack.name==='C2'&&label==='die1'?31:length-1
  return {pack,row,last}
}

export function drawFall(ctx,fall,tick,x,y,rate){
  const {pose,at,side,drop}=fall,age=Math.floor(tick-at)
  if(!pose||age<0||age>rate*3.25||!Number.isFinite(x+y))return
  const dy=drop>0?Math.min(drop,.62*age*age):0
  ctx.save()
  ctx.translate(x,y+dy)
  ctx.scale(side<0?-1:1,1)
  if(age>rate*2.65)ctx.globalAlpha*=Math.max(0,(rate*3.25-age)/(rate*.6))
  if(pose.row.matrix)ctx.transform(...pose.row.matrix)
  artwork(ctx,pose.pack,pose.row.id,Math.min(age,pose.last),pose.row.cx)
  ctx.restore()
}

// The authoritative result is committed immediately. On total defeat
// advance just the character art before showing the retry overlay.
export function lastFrames(active,draw,rate,finish) {
  if(document.hidden||matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}
  const start=performance.now()
  let previous=-1,done=false
  const complete=()=>{
    if(done)return
    done=true
    clearTimeout(timer)
    if(active())finish()
  }
  const timer=setTimeout(complete,1280)
  const step=t=>{
    if(done||!active())return
    const frame=Math.max(0,Math.floor((t-start)*rate/1000))
    if(frame!==previous){previous=frame;draw(frame)}
    if(frame>=rate*1.08)complete()
    else requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
