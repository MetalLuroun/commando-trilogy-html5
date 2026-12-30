import {fallPose,drawFall} from '../shared/poses.js'

export function classicPoses(e){
  const r=e.root,pack={name:'C2',doc:e.data,art:e.art}
  const fallen=[null,null]
  let epoch=-1,last=null
  function drop(p){
    if(p.state!=='jump'||!r.main||!r.coProbe)return 0
    const x=p.x+r.main._x,y=p.y+r.main._y
    for(let i=2;i<=402-y;i+=3)if(r.coProbe(x,y+i,true)>0)return Math.max(0,i-2)
    return 480
  }
  return {
    fallen,
    sample(w){
      if(w.epoch!==epoch){
        fallen.fill(null);last=null;epoch=w.epoch
      }
      for(let i=0;i<2;i++){
        const p=i?w.b:w.a,old=i?last?.b:last?.a
        if(p.hp>0){fallen[i]=null;continue}
        if(!p.respawn||fallen[i]?.generation===p.deaths)continue
        const label=p.state==='h2so4'?'die3':'die1'
        fallen[i]={pose:fallPose(pack,pack.doc.links[i?'player2':'player1'],label),
          generation:p.deaths,at:w.tick-Math.max(0,175-p.respawn),
          x:p.x,y:p.y,drop:drop(p),side:(old||p).scale<0?-1:1}
      }
      last=w
    },
    draw(ctx,extra=0){
      if(!last?.tick)return
      for(const f of fallen)if(f)drawFall(ctx,f,last.tick+extra,f.x+last.mx,f.y+last.my,35)
    }
  }
}
