import {Point} from '../avm2/geometry.js'
const map={ArrowLeft:1,ArrowRight:2,ArrowUp:4,ArrowDown:8,KeyU:16,Enter:16,Numpad0:16,KeyO:32,KeyP:64,KeyI:0,KeyJ:0,KeyK:0,KeyL:0}
export function localInput(){
  const held=new Set()
  let tx=1,ty=0,tap=0
  function key(e,down){
    if(!Object.hasOwn(map,e.code))return false
    e.preventDefault()
    if(down){
      held.add(e.code)
      if(!e.repeat)tap|=map[e.code]
    }else held.delete(e.code)
    return true
  }
  function sample(w){
    const d=w.rules.duo,p=d?.p2
    let x=+held.has('KeyL')-held.has('KeyJ'),y=+held.has('KeyK')-held.has('KeyI')
    let bits=tap
    tap=0
    for(const code of held)bits|=map[code]
    const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.connected)
    if(pad){
      const k=i=>pad.buttons[i]?.pressed
      if(pad.axes[0]<-.4||k(14))bits|=1
      if(pad.axes[0]>.4||k(15))bits|=2
      if(k(0)||k(12))bits|=4
      if(k(13)||pad.axes[1]>.55)bits|=8
      if(k(2)||k(7))bits|=16
      if(k(4))bits|=32
      if(k(5))bits|=64
      if(Math.hypot(pad.axes[2],pad.axes[3])>.32){x=pad.axes[2];y=pad.axes[3]}
    }
    const len=Math.hypot(x,y)
    if(len>.12){tx=x/len;ty=y/len}
    if(!p)return [bits,460,190]
    const layer=w.rules.isX?d.g.main:d.d.container_critter
    const at=layer.localToGlobal(new Point(p.myX,p.myY-(w.rules.isX?34:37)))
    const edge=(q,n)=>Math.max(0,Math.min(n,Math.round(q)))
    const aim=[edge(at.x+tx*164,w.width),edge(at.y+ty*164,w.height)]
    w.rules.localSight=w.rules.live(p)?aim:null
    return [bits,...aim]
  }
  return {sample,key,clear(){held.clear();tap=0}}
}
