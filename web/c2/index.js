import {ThreatTable} from '../shared/threat.js'
import {route} from './route.js'
import {flyingPlatforms} from './flight.js'
import {protectGates} from './guards.js'
import {sharedTriggers} from './interactions.js'
import {classicPoses} from './poses.js'
import {Session} from '../shared/session.js'
import threat from './threat.js'
import actors from './actors.js'
import combat from './combat.js'
import viewport from './viewport.js'
import controls from './engine.js'
import capture from './capture.js'
import overlay from './overlay.js'
import hostPlatforms from './platformhost.js'
import transforms from './transforms.js'
import messages from './da_shared.js'
import host from './da_host.js'
import impacts from './da_arbitrate.js'
import world from './da_world.js'
import damage from './da_damage.js'
import owner from './da_client.js'
import ownerPlatforms from './platformview.js'
import viewer from './viewer.js'

const common = [threat, actors, combat, viewport, controls, capture, overlay]
const roles = {
  host: [...common, hostPlatforms, transforms, messages, host, impacts, world],
  view: [...common, messages, damage, owner, ownerPlatforms, viewer]
}

// Late timeline callbacks resolve functions on the game instance. Create a
// separate closure for every room/side to isolate weapons and actor state.
export function installCoop(game) {
  const {role, tables} = game.data.native
  if (!Object.hasOwn(roles,role)) throw Error('Unknown local seat')
  const r=game.root, actions=game.actions
  const {Math, MovieClip, Sound, Color, flash}=game.globals
  const port=game.session=new Session(role,game.bridge,game.callbacks)
  const context={
    r, Math, MovieClip, Color, ColorMatrixFilter:flash.filters.ColorMatrixFilter, Sound, port,
    int:v=>v|0, kind:v=>actions.type(v), put:(o,key,value)=>actions.set(o,key,value),
    remove:(o,key)=>actions.del(o,key),
    names(obj) {
      const stack=[]
      actions.enumerate(stack,obj)
      stack.shift()
      return stack.reverse()
    }
  }
  Object.assign(r,structuredClone(tables))
  for (const installer of roles[role]) installer(context)
  r.threats=new ThreatTable(35)
  game.poses=classicPoses(game)
  if (role==='host') {
    if(game.bridge.openingSeat===1||game.bridge.openingSeat===2)r.openingSeat=game.bridge.openingSeat
    r.coBoot()
    flyingPlatforms(r)
    sharedTriggers(r)
    protectGates(r)
    r.sharedPan=route(r,game)
  } else r.viewBoot()
}
