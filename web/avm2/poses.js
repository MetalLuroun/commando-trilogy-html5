import {drawFall,fallPose} from '../shared/poses.js'
import {Point} from './geometry.js'

function ground(s,p){
  if(s.isX){
    const floor=s.duo.g.accountY(p.floorNum,p.myX)
    return Number.isFinite(floor)?Math.max(0,floor-p.myY):0
  }
  if(p._downobject||!p._state?.isJump||p._inwater)return 0
  const map=s.w.resolve('com.macrojoy.gus.map.Map2D')
  for(let i=2;i<=400;i+=4){
    const tile=map.isMapInfo(p.myX,p.myY+i)
    if(tile&&(tile.isType===tile.LAND||tile.isType===tile.BAR||tile.isType===tile.CROSSBAR))return i-2
  }
  return 430
}
export function poses(s) {
  const fallen=s.fallen=[null,null]
  const {w,isX}=s
  s.on('Life','hide',(o,[p,hide],go)=>{
    if(!p||!s.duo?.active)return go()
    const n=p===s.duo.p2?1:0
    if(!hide)fallen[n]=null
    else if(!fallen[n]){
      const rider=isX?p:s.mounts.rider(p),view=rider?._view
      const label=!isX&&p._inwater?'w_die1':'die1'
      const pack=isX?w.main:w.packs.get('UI')
      const skin=view?.$symbol,id=skin?.pack===pack?skin.id:0
      const pose=fallPose(pack,id,label)||fallPose(pack,(isX?[1542,1206]:[1277,1738])[n],label)
      const side=isX?p._dir:Math.sign((view?.scaleX??1)*(p.scaleX??1))
      fallen[n]={at:w.tick,x:p.myX,y:p.myY,side,pose,drop:ground(s,p)}
    }
    return go()
  })
  s.drawFalls=(ctx,extra=0)=>{
    if(!fallen[0]&&!fallen[1])return
    const layer=isX?s.duo.g?.main:s.duo.d?.container_critter
    if(!layer)return
    for(const hit of fallen)if(hit){
      const pt=layer.localToGlobal(new Point(hit.x,hit.y))
      drawFall(ctx,hit,w.tick+extra,pt.x,pt.y,w.rate)
    }
  }
}
