// Small, bounded feedback stream. A spark never replays damage, spawns a
// projectile, consumes ammo or advances the RNG of the receiving game.
import {slots,colors} from '../movie.js'
import {Point} from './geometry.js'

const glow=[1,.68,.64,1,88,2,0,0],white=[1,1,1,1,85,76,60,0]
const lookup=(table,k)=>table?.bucket(k).get(k)
function clip(ctx,pack,id,t,depth=0) {
  if(depth>8)return
  const track=pack.doc.clips[id]
  if(!track)return pack.art.draw(ctx,id,null)
  for(const row of slots(track,t%track.count+1).values()) {
    ctx.save()
    if(row.matrix)ctx.transform(...row.matrix)
    if(row.cx)ctx.globalAlpha*=row.cx[3]??1
    clip(ctx,pack,row.id,Math.max(0,t+1-row.first),depth+1)
    ctx.restore()
  }
}
export function feedback(s) {
  const {w,isX}=s,pack=w.main
  const ids=(isX?['Hit1MC','Hit2MC','Hit4MC']:['子弹火花','小刀砍人','小刀砍金属','手枪打地','机枪打地'])
    .map(name=>pack.doc.links[isX?'com.macrojoy.zgd.display.'+name:name])
  const events=[],remote=[],sprites=[],lit=new WeakMap()
  const counts=s.feedbackCounts={hit:[0,0],hurt:[0,0]}
  let sent=0,seen=0,latest=0,turn=null,recent=null
  const sync=()=>w.resolve(isX?'WorldX':'World3')
  if(!isX)s.hook(937,(o,args,run)=>{
    const art=run()
    if(art&&s.link?.host)recent=[w.tick,args[2],args[3],ids.indexOf(art.$symbol?.id)]
    return art
  })
  function show(row,obj,here=false,already=false) {
    const [,origin,victim,x,y,type,angle,id,life]=row
    if(origin)counts.hit[origin-1]++
    if(victim)counts.hurt[victim-1]++
    const player=victim?s.duo['p'+victim]:null
    if(player&&s.life.state(player)?.generation!==life)return
    if(!obj&&id)obj=lookup(isX?sync().keys:sync().ids,id)?.a
    const body=player??obj,skin=isX?body?._view:body
    if(skin)lit.set(skin,[w.tick+(victim?4:2),victim?glow:white])
    if(here&&already)return
    const symbol=ids[type]??ids[0]
    if(!symbol)return
    const fx={at:w.tick,id:symbol,x,y,angle,end:w.tick+Math.min(pack.doc.clips[symbol].count,14)}
    if(!here&&player&&s.live(player)){
      // Predictive movement can place a guest a stride beyond the impact.
      // Anchor the confirmed hit to the current body, never another life.
      if(Math.abs(x-player.myX)>24||Math.abs(y-player.myY)>86){
        fx.x=player.myX;fx.y=player.myY-(isX?Math.min(48,player.myHeight*.55):32)
      }
    }
    if(sprites.length===48)sprites.shift()
    sprites.push(fx)
  }
  s.impact=(o,shot,hurt,damage,h)=>{
    const raw=h?.localPoint
    const x=raw?.x??o.myX
    const y=raw?.y??o.myY-(isX?Math.min(56,(o.myHeight||48)*.54):32)
    if(!Number.isFinite(x+y)||Math.abs(x)>1e6||Math.abs(y)>1e6)return
    const emitted=recent&&recent[0]===w.tick&&recent[1]===x&&recent[2]===y
    const type=emitted&&recent[3]>=0?recent[3]:isX&&hurt?1:0
    const target=hurt?0:lookup(sync().keys,o)||0
    const life=hurt?s.life.state(s.duo['p'+hurt]).generation:0
    const row=[++sent,shot,hurt,Math.round(x),Math.round(y),type,Math.round(h?.attack_angle||0)%360,target,life]
    show(row,o,true,emitted)
    events.push([w.tick,row.join(',')])
    if(events.length>32)events.shift()
  }
  s.exportFrame=()=>{
    if(!s.link?.host||!s.duo.active)return ''
    while(events.length&&events[0][0]<w.tick-4)events.shift()
    const camera=s.link.camera
    const rail=!isX&&camera?s.exportRail(camera):''
    return [rail,...events.map(row=>row[1])].join(':')
  }
  s.receive=(data,tick)=>{
    if(s.link?.host||typeof data!=='string'||!data||data.length>2304||tick<=latest||!/^[\d,:-]+$/.test(data))return
    latest=tick
    const parts=data.split(':'),rail=parts.shift()
    if(!isX&&rail)turn=s.readRail(rail,tick)
    for(const text of parts.slice(0,32)){
      const a=text.split(',').map(Number),[id,src,hurt,x,y,type,angle,key,life]=a
      if(a.length!==9||!a.every(Number.isSafeInteger)||id<=seen||src<0||src>2||hurt<0||hurt>2||
        Math.abs(x)>1e6||Math.abs(y)>1e6||type<0||type>=ids.length||Math.abs(angle)>360||key<0||life<0)continue
      seen=id
      if(remote.length===48)remote.shift()
      remote.push(a)
    }
  }
  s.after.push(()=>{
    if(s.duo?.active&&s.life.first&&!s.link.host){
      const c=s.link.camera
      if(turn&&c&&(c._lockLR!==turn[0]||c._lockUD!==turn[1]))c.setMoveLock(...turn)
      for(const row of remote)show(row)
      remote.length=0
    }
    for(let i=sprites.length-1;i>=0;i--)if(sprites[i].end<=w.tick)sprites.splice(i,1)
  })
  s.tint=(o,cx)=>{
    const record=lit.get(o)
    return record&&w.tick<record[0]?colors(cx,record[1]):cx
  }
  s.overlay=ctx=>{
    if(s.localSight){
      const [x,y]=s.localSight
      ctx.save()
      ctx.translate(x,y)
      ctx.beginPath()
      ctx.arc(0,0,7,0,Math.PI*2)
      for(const n of [-1,1]){ctx.moveTo(n*4,0);ctx.lineTo(n*11,0);ctx.moveTo(0,n*4);ctx.lineTo(0,n*11)}
      ctx.strokeStyle='#152018';ctx.lineWidth=3;ctx.stroke()
      ctx.strokeStyle='#92f7ff';ctx.lineWidth=1.25;ctx.stroke();ctx.restore()
    }
    const cue=s.hint
    if(!isX&&cue&&w.tick-cue.at<=(s.link.host?2:6)&&!s.life.exitCode&&
       !s.duo.exitSeat&&s.live(s.duo.p1)&&s.live(s.duo.p2)){
      const name={1:'右','-1':'左',2:'下','-2':'上'}[cue.dir]
      const id=pack.doc.links['箭头_'+name]
      const p=s.duo['p'+cue.seat]
      const at=s.duo.d.container_critter.localToGlobal(new Point(p.myX,p.myY))
      if(id&&Number.isFinite(at.x+at.y)){
        const dx=Math.abs(cue.dir)===1?cue.dir*51:38
        ctx.save()
        ctx.translate(Math.round(Math.max(25,Math.min(w.width-25,at.x+dx))),
          Math.round(Math.max(74,Math.min(w.height-20,at.y-(cue.dir===2?24:78)))))
        clip(ctx,pack,id,Math.floor(w.tick/3))
        ctx.restore()
      }
    }
    if(!sprites.length)return
    const layer=isX?s.duo.g?.main:s.duo.d?.container_critter
    if(!layer)return
    for(const fx of sprites){
      const {x,y}=layer.localToGlobal(new Point(fx.x,fx.y))
      if(x< -60||x>w.width+60||y< -70||y>w.height+70)continue
      ctx.save()
      ctx.translate(x,y)
      ctx.rotate(fx.angle*Math.PI/180)
      clip(ctx,pack,fx.id,w.tick-fx.at)
      ctx.restore()
    }
  }
}
