import {approach, pairLimits, steps} from '../shared/pair.js'
export const pair=pairLimits(590,400)
export function partner(r,p) {
  if (!p?.live || p.caught || r.ending || r.exiting) return null
  if (r.daLocal) {
    const seen=r.daLeader
    return seen && seen.frameSeen===r.renderId && seen._visible ? seen : null
  }
  const other=p===r.main.player?r.main.coopPlayer:r.main.player
  return other?.live&&!other.caught ? other : null
}

export function move(r,p) {
  const peer=partner(r,p)
  if (!peer) { p.outbound=null;return r.coAct(p) }
  const excess=Math.abs(p._x-peer._x)-pair.dx, side=Math.sign(p._x-peer._x)
  // Simultaneous opposite runs can both spend the last few pixels before
  // either packet arrives. Settle only the local outward steps this client
  // actually predicted. Never drag a waiting actor to make space for 1P.
  const credit=p.outbound
  if (r.daLocal && excess>.04 && credit?.side===side && credit.until>=r.daNow &&
      credit.epoch===r.epoch && !p.injure && !p.in_water && p.live) {
    const prev=p._x
    r.daWallPush(p,prev-side*Math.min(credit.pixels,excess,12))
    credit.pixels=Math.max(0,credit.pixels-Math.abs(p._x-prev))
  }
  const x=p._x, y=p._y, keys=p.keys
  const input=steps(keys,x,peer._x,pair.dx)
  if (input!==keys) r.clamps++
  p.keys=input
  try { r.coAct(p) }
  finally { p.keys=keys }
  if (!p.live || p.caught || p.injure || !partner(r,p)) return
  const at=approach(x,p._x,peer._x,pair.dx)
  if (p._x!==at) {
    p._x=at
    if ((p._x-peer._x)*p.xspeed>0) p.xspeed=0
    r.clamps++
  }
  if (r.daLocal && p._x!==x) {
    const delta=(p._x-x)*side
    if (delta>0) {
      const prior=credit?.side===side && credit.until>=r.daNow?credit.pixels:0
      p.outbound={side,until:r.daNow+32,epoch:r.epoch,pixels:Math.min(140,prior+delta)}
    } else if (credit) credit.pixels=Math.max(0,credit.pixels+delta)
  }
  // A jump may hit the shared top edge. Never stop gravity, hold a true
  // fall in mid-air or translate a passenger when their vehicle moves.
  if (p._y<y && p._y<peer._y-pair.dy && p.states==='jump' && !p.in_water) {
    p._y=Math.min(y,peer._y-pair.dy)
    if (p.yspeed<0) p.yspeed=0
  }
}

export function limitReport(r,p,x) {
  const peer=partner(r,p)
  if (!peer || p.injure) return x
  return approach(p._x,x,peer._x,pair.dx)
}
