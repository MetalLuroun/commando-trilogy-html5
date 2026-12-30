// Coordinates are measured in the original game's logical pixels. The
// network input belongs to the local player. Limit only separation produced
// by this step, never consume the other player's movement or fire buttons.
export function pairLimits(width,height) {
  return Object.freeze({width,height,dx:Math.round(width*.70),dy:height-96})
}
export function approach(from,to,peer,span) {
  if (!Number.isFinite(peer) || !Number.isFinite(from) || !Number.isFinite(to)) return to
  if (to > from && to > peer + span) return Math.max(from,peer+span)
  if (to < from && to < peer - span) return Math.min(from,peer-span)
  return to
}
export function steps(keys,x,otherX,span) {
  if (x-otherX >= span-0.01) return keys & ~2
  if (otherX-x >= span-0.01) return keys & ~1
  return keys
}
// Return the smallest correction which puts both feet in the safe part of
// the stage. At a real wall prefer the camera boundary over moving a body.
export function cameraInterval(camera,a,b,extent,left=28,right=28) {
  const lo=Math.max(a,b)-extent+right
  const hi=Math.min(a,b)-left
  return lo<=hi ? Math.max(lo,Math.min(hi,camera)) : (lo+hi)*.5
}
