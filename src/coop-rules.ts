// Shared co-op policy. No browser, renderer or transport dependencies.
export type Magazine = {
  count: number
  capacity: number
  equipped: boolean
  write: (count: number) => void
}
export function reloadAmount(now: number, capacity: number, active: boolean): number {
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(capacity) ||
      now < 0 || capacity <= now || capacity >= 10000000) return 0
  return active ? capacity - now : Math.min(capacity - now, Math.ceil(capacity / 3))
}
// Only accept a crate if the picker has space, including their spare guns.
// The callback is entered once per real magazine, never per visual slot.
export function canRefill(bag: Magazine[]): boolean {
  return bag.some(m => reloadAmount(m.count, m.capacity, m.equipped) > 0)
}
export function refill(bag: Magazine[]): number {
  let credit = 0
  for (const m of bag) {
    const plus = reloadAmount(m.count, m.capacity, m.equipped)
    if (plus) {
      m.write(m.count + plus)
      credit += plus
    }
  }
  return credit
}

export type Body = {x: number, y: number, alive: boolean}
export type Travel = -2 | -1 | 0 | 1 | 2
export type Rally = {seat: 1 | 2, dir: Travel}
// A lone survivor never needs a rendezvous. The projected progress is
// signed: on a left-going leg it is the player to the left who leads.
export function follow(first: Body, second: Body, dir: Travel, close: [boolean,boolean],
                       range: number): Rally | null {
  if (!dir || !first.alive || !second.alive || close[0] === close[1]) return null
  const axis = Math.abs(dir) === 2 ? 'y' : 'x'
  const delta = (first[axis] - second[axis]) * Math.sign(dir)
  if (close[0] && delta >= range) return {seat:2,dir}
  if (close[1] && delta <= -range) return {seat:1,dir}
  return null
}
