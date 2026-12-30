import {limitReport} from './pair.js'
import {bounds,landing} from './flight.js'
export default function install({r, Math, int, kind, remove, names, put}) {

  // Shared collision query. Positions are in world coordinates, hitTest takes
  // stage coordinates. An airborne actor is never attached to a moving deck.
  function daSlidingStep(ob) {
    // Only type 1 has both parts. Other frames of this same symbol
    // include a trap and the moving blade and are not rideable.
    return ((ob?.linkId == 7196) && (ob?._currentframe < 10) && (ob?.step != null) && (ob?.g != null))
  }

  function daDeckX(ob) {
    if (r.daSlidingStep?.(ob)) {
      return (ob?._x + ((ob?.g?._x * ob?._xscale) / 100))
    }
    return ob?._x
  }

  function daArmorCar(ob) {
    return ((ob?.linkId == 5720) && (r.stages == 2) && ((r.stages_section == 1) || (r.stages_section == 7)))
  }

  function daFlatDeck(ob) {
    return ((ob?.linkId == 5737) || (ob?.linkId == 5744) || (ob?.linkId == 6043) || r.daArmorCar?.(ob))
  }

  // Flat vehicles move before their carrier callback. The previous foot
  // can already lie outside the new mask. Check the approved relative foot
  // on this same live vehicle, then sweep only the remaining displacement.
  function daCarryFlat(p, ob) {
    let m, x, y, dx, before, save
    if (!(p?.daDeck > 0) || (p?.daDeck != ob?.instanceId) || (r.daTargets?.[p?.daDeck] != ob) || p?.caught) {
      return
    }
    m = r.main
    x = (ob?._x + p?.daOffX)
    y = (ob?._y + p?.daOffY)
    dx = (x - p?._x)
    // The trucks move at most 12.7 px per step, the drum 3, armor 2.
    if ((Math.abs(dx) <= 0.05) || (Math.abs(dx) > 14) || (Math.abs((y - p?._y)) > 0.2) || !r.daOnDeck?.(ob, x, y)) {
      return
    }
    if (((x + m?._x) < 21) || ((x + m?._x) > 570) || !r.coLegal?.((x + m?._x))) {
      return
    }
    before = p?._x
    save = r.daRidePath
    r.daRidePath = ob
    r.coSweep?.(p, Math.abs(dx), ((dx > 0) ? 1 : -1), false)
    r.daRidePath = save
    p.ax += (p?._x - before)
    p.enemy_xspeed = (p?._x - before)
  }

  function daWalkableDeck(ob) {
    // Boss 1 shares can_move_targeter with trucks, but its moving shield
    // is a hard wall. Only actual vehicles can be used as floor anchors.
    return (r.daFlatDeck?.(ob) || (ob?.linkId == 5296) || (ob?.linkId == 6343) || (ob?.linkId == 6379) || (ob?.linkId == 7914) || r.daSlidingStep?.(ob))
  }

  function daOnDeck(ob, x, y) {
    let m
    m = r.main
    return ((ob != null) && r.daWalkableDeck?.(ob) && (ob?._parent == m?.enemies) && (ob?.g != null) && ob?.g?.hitTest?.((x + m?._x), ((y + m?._y) + 5), true) && !ob?.g?.hitTest?.((x + m?._x), ((y + m?._y) - 10), true))
  }

  function daRamp(p, distance, sign) {
    let m, moved, step, sx, nx, sy, lift
    // After a horizontal sweep meets an uphill floor, test the same two
    // pixels at a slightly higher foot position. Never bypass a wall, a
    // ceiling or a hazardous floor, and never use a step taller than 6px.
    m = r.main
    moved = 0
    while (moved < distance) {
      step = Math.min(2, (distance - moved))
      sx = (p?._x + m?._x)
      nx = (sx + (sign * step))
      sy = (p?._y + m?._y)
      lift = 0
      while ((lift <= 6) && !r.coFree?.(nx, (sy - lift))) {
        if ((r.coProbe?.(nx, ((sy - lift) - 3), false) != 1) || (r.coProbe?.(sx, ((sy - lift) - 45), true) != 0)) {
          return moved
        }
        lift += 1
      }
      if ((lift > 6) || ((lift > 0) && !r.coFree?.(sx, (sy - lift))) || (r.coProbe?.(nx, ((sy - lift) + 5), false) < 0)) {
        return moved
      }
      p._x += (sign * step)
      p._y -= lift
      moved += step
    }
    return moved
  }

  function daWallPush(p, limit) {
    let gap, total, side, n
    // Moving stage limits can overtake a stationary player. Check the
    // terrain every two pixels, excluding only the advancing boss itself.
    gap = (limit - p?._x)
    if (Math.abs(gap) < 0.05) {
      return true
    }
    // Swimming under a ledge is legal. Auto-pushing the swimmer under
    // its low lip while the owner is trying to jump out is not.
    if ((gap > 0) && (r.stages == 1) && (r.stages_section == 1) && (p?.in_water || r.coRiverFresh?.(p))) {
      return false
    }
    r.daMovingWall = ((r.stages == 1) && (r.stages_section == 3) && (gap < 0) && (limit == r.player_max_x))
    total = Math.min(((r.daHorsePath || (r.daRidePath != null)) ? 1200 : 220), Math.abs(gap))
    side = ((gap > 0) ? 1 : -1)
    n = r.coSweep?.(p, total, side, false)
    if ((n < total) && !p?.in_water) {
      n += r.daRamp?.(p, (total - n), side)
    }
    r.daMovingWall = false
    return (n >= (Math.abs(gap) - 0.05))
  }

  // On the owner, apply the displacement once for each new camera snapshot,
  // before sampling the jump. A stale deck never drags an actor through a wall.
  function daAnchor(p, u, point) {
    let d, tick, old, id, x, y, mounted, observed
    // At the seam between two roof heights the old non-forced pose may
    // momentarily have no floor id. Once the host has verified a foothold
    // and started following this train, keep the horizontal frame through
    // this gap. Do not snap vertically, infer a first landing or retain
    // the marker beyond the owner's first view of the ride.
    if (p?.daMounted && (p?.daDeck > 0) && (int(u?.[27]) == 0) && (r.stages == 3) && (r.stages_section == 16)) {
      d = r.active_map_drawer
      tick = int(u?.[1])
      if ((d?.linkId == 6343) && (d?.instanceId == p?.daDeck) && d?.just_move_targeter && d?.can_move_targeter && (tick < d?.daStartTick)) {
        old = r.daHistoryAt?.(d, tick)
        if ((old != null) && !old?.[4] && (Math.abs((point?.[0] - old?.[1])) <= 1150) && (Math.abs((d?.daEndX - old?.[1])) <= 700)) {
          p.daOffX = (point?.[0] - old?.[1])
          point[0] = (d?.daEndX + p?.daOffX)
          r.daSeats += 1
          if (Math.abs((d?.daEndX - old?.[1])) > 1) {
            r.daRides += 1
          }
          return
        }
      }
    }
    p.daDeck = 0
    p.daMounted = false
    id = int(u?.[27])
    if (id <= 0) {
      return
    }
    d = r.daTargets?.[id]
    if ((d == null) || (d?.instanceId != id) || !d?.can_move_targeter) {
      return
    }
    x = (r.daDeckX?.(d) + (Number(u?.[28]) / 10))
    y = (d?._y + (Number(u?.[29]) / 10))
    // Validate the scripted ride against the host's record at the exact
    // tick the guest saw. A late mounted pose must not pull a dismounted
    // actor hundreds of pixels back into the previous scrolling segment.
    tick = int(u?.[1])
    // The dismount is a change of reference frame. A landing on the
    // coasting horse is ordinary local motion, even for a single step.
    // The owner already carried that motion into the next jump. Projecting
    // the old foot onto the current horse would move only the host ahead.
    if ((d?.linkId == 5296) && (r.stages == 2) && (r.stages_section == 7) && (d?.daEndTick != null) && (tick > d?.daEndTick)) {
      return
    }
    mounted = ((d?.linkId == 5296) && (d?.daStartTick != null) && (tick >= d?.daStartTick) && (tick <= d?.daEndTick) && (Math.abs(int(u?.[28])) <= 160))
    if ((d?.linkId == 6379) || (d?.linkId == 6343) || (d?.linkId == 7914)) {
      observed = r.daHistoryAt?.(d, tick)
      if ((observed == null) || (Math.abs(((point?.[0] - observed?.[1]) - (Number(u?.[28]) / 10))) > 0.2) || (Math.abs(((point?.[1] - observed?.[2]) - (Number(u?.[29]) / 10))) > 0.2)) {
        return
      }
      mounted = (observed?.[4] && (tick <= d?.daEndTick) && ((d?.linkId == 6343) || (Math.abs(int(u?.[28])) <= ((d?.linkId == 7914) ? 1860 : 510))))
    }
    if (mounted) {
      // Braking continues after the player is released. Extrapolating a
      // delayed jump onto the braking horse adds its travel a second time.
      x = (d?.daEndX + (Number(u?.[28]) / 10))
      y = point?.[1]
      p.daMounted = true
      p.daOffX = (Number(u?.[28]) / 10)
    } else {
      if ((int(u?.[12]) == 1) || !r.daOnDeck?.(d, x, y)) {
        return
      }
    }
    if ((Math.abs((x - point?.[0])) > (mounted ? 1200 : 280)) || (Math.abs((y - point?.[1])) > 160)) {
      return
    }
    // The train may change from a moving floor to a forced ride in the
    // very tick that confirms this footstep. Keep the verified offset for
    // the post-motion capture even if the owner has yet to see that change.
    if ((d?.linkId == 6343) || r.daFlatDeck?.(d)) {
      p.daOffX = (Number(u?.[28]) / 10)
      p.daOffY = (Number(u?.[29]) / 10)
    }
    p.daDeck = id
    r.daSeats += 1
    if ((Math.abs((x - point?.[0])) > 1) || (Math.abs((y - point?.[1])) > 1)) {
      r.daRides += 1
    }
    point[0] = x
    point[1] = y
  }

  // A moving camera can pass the position observed on the previous snapshot.
  // Preserve its collision-checked push instead of teleporting through geometry.
  function daRideShift() {
    // During the last platform acceleration the native actor and deck
    // move beyond the old horizontal fence before the timeline clears it.
    // Use the same displacement for both ends of 2P's private limit.
    if ((r.stages == 4) && (r.stages_section == 24) && (r.daRideEpoch == r.epoch) && (r.player_min_x == 721) && (r.player_max_x == 801)) {
      return r.daTravelX
    }
    return 0
  }

  function daConstrain(p, x, y, airborne) {
    let m, limit, shift, oldX, oldY, gap, distance
    m = r.main
    limit = Math.max((21 - m?._x), Math.min((575 - m?._x), limitReport(r,p,x)))
    shift = r.daRideShift?.()
    const limits=bounds(r,2)
    if(limits)limit=Math.max(limits[0],Math.min(limits[1],limit))
    else {
      if (r.player_min_x != undefined)limit=Math.max(limit,Math.floor(r.player_min_x+shift))
      if (r.player_max_x != undefined)limit=Math.min(limit,Math.ceil(r.player_max_x+shift))
    }
    if ((Math.abs((x - p?._x)) > 585) || (Math.abs((y - p?._y)) > 620)) {
      r.daReset += 1
      return false
    }
    oldX = p?._x
    oldY = p?._y
    p._x = x
    p._y = y
    gap = (limit - x)
    if (Math.abs(gap) < 0.05) {
      return true
    }
    r.daEdges += 1
    // A swimming owner cannot be slid through the underside of the bank.
    // When only the camera is ahead, keep the actual foot on both sides.
    // coClamp already recovers actors who really leave the screen.
    if ((gap > 0) && r.coRiverFresh?.(p) && (limit == (21 - m?._x)) && r.coLegal?.((x + m?._x))) {
      r.daBlocked += 1
      return true
    }
    distance = Math.abs(gap)
    if ((distance <= 220) && r.daWallPush?.(p, limit)) {
      return true
    }
    // The host's last seat was already swept by coPan. Keep it until there
    // is a safe path, with the existing timed rescue if the camera stays pinned.
    r.daBlocked += 1
    p._x = oldX
    p._y = oldY
    // With a delayed airborne report a ledge may block horizontal recovery
    // while the jump itself is still legal. Sweep that axis independently.
    if (airborne && (y != oldY) && (Math.abs((y - oldY)) <= 190)) {
      r.coSweep?.(p, Math.abs((y - oldY)), ((y > oldY) ? 1 : -1), true)
    }
    return true
  }

  // Explicit native landing switches. Actors can request a foot contact, never
  // name a callback or decide the direction or speed of the stage.
  function daSwitchable(code) {
    if (r.stages==2) return (r.stages_section==6&&code==6043)||(r.stages_section==7&&code==5296)
    if (r.stages == 3) {
      return ((code == 7124) || (code == 6379) || (code == 6343))
    }
    if (r.stages == 4) {
      return ((code == 7905) || (code == 882) || (code == 7914) || (code == 3574) || (code == 8174) || (code == 8158))
    }
    return false
  }

  function daDropBounds(p) {
    let shaft, m, moved
    if (!p?.live) {
      return
    }
    shaft = r.coShaftDrop?.()
    if (shaft || r.coBridgeFall?.()) {
      r.coBridgeEdge?.(p)
      m = r.main
      // The camera can descend several frames between two local steps.
      // Use the same headroom on the falling bridge, but sweep the path
      // so a player standing on a real ledge cannot pass through it.
      if (!shaft && ((p?._y + m?._y) < 59)) {
        moved = r.coSweep?.(p, Math.min(190, ((59 - p?._y) - m?._y)), 1, true)
        if (moved > 0) {
          p.ay += moved
          if (p?.yspeed < 0) {
            p.yspeed = 0
          }
        }
      }
      if (shaft && ((p?._y + m?._y) < 59) && r.coFree?.((p?._x + m?._x), 59)) {
        p._y = (59 - m?._y)
        if (p?.yspeed < 0) {
          p.yspeed = 0
        }
      }
    }
  }

  // Host-side switch
  function daJourneyStart() {
    r.daRideEpoch = r.epoch
    r.daTravelX = 0
    r.daTravelY = 0
    r.daTravelFrames = []
  }

  function daTranslate(dx, dy) {
    if (r.daRideEpoch != r.epoch) {
      return
    }
    r.daTravelX += dx
    r.daTravelY += dy
  }

  function daSendTravel(list) {
    let craft, phase, sx, sy, t, x, y
    if ((r.daRideEpoch != r.epoch) || (r.stages != 4)) {
      return
    }
    if (r.stages_section == 8) {
      craft = r.flying
      phase = 1
      sx = (craft?._x - 10)
      sy = (craft?._y - 45)
    } else {
      if (r.stages_section == 24) {
        craft = r.flightStage?.partner??r.flightStage
        phase = 2
        if ((r.bossRef?.linkId == 8158) && r.bossRef?.get_player) {
          craft = r.bossRef
          phase = 3
        }
        const seat=phase===3?landing(r,craft,2):null
        sx = phase===2 ? craft?._x : seat.x
        sy = phase===2 ? craft?._y+24 : seat.y
      } else {
        return
      }
    }
    if ((craft == null) || !(craft?.instanceId > 0)) {
      return
    }
    t = r.clock
    x = Math.round((r.daTravelX * 10))
    y = Math.round((r.daTravelY * 10))
    put(r.daTravelFrames, (t % 70), [t, x, y, phase])
    list?.push?.([craft?.instanceId, 70, phase, x, y, Math.round((sx * 10)), Math.round((sy * 10))]?.join?.(","))
  }

  function daRebaseTravel(p, tick, point) {
    let old
    if ((r.stages != 4) || (r.daRideEpoch != r.epoch)) {
      return
    }
    old = r.daTravelFrames?.[(tick % 70)]
    if ((old == null) || (old?.[0] != tick)) {
      // The owner has not seen boarding yet. Keep the host boarding
      // position but accept this snapshot's weapon and input state.
      point[0] = p?._x
      point[1] = p?._y
      return
    }
    point[0] += (r.daTravelX - (old?.[1] / 10))
    point[1] += (r.daTravelY - (old?.[2] / 10))
    r.daSeats += 1
    if ((Math.abs((r.daTravelX - (old?.[1] / 10))) > 1) || (Math.abs((r.daTravelY - (old?.[2] / 10))) > 1)) {
      r.daRides += 1
    }
  }

  function daRemember(d, list) {
    let id, tick, ready, forced
    id = d?.instanceId
    if (!(id > 0) || !d?._visible || (d?._alpha <= 0) || ((d?._x + r.main?._x) < -500) || ((d?._x + r.main?._x) > 1090)) {
      return
    }
    put(r.daTargets, id, d)
    tick = r.clock
    ready = (d?.startAction != null)
    forced = (d?.just_move_targeter && (r.active_map_drawer == d))
    if (forced) {
      if (d?.daStartTick == null) {
        d.daStartTick = tick
      }
      d.daEndTick = tick
      d.daEndX = d?._x
    }
    if (d?.daHistory == null) {
      d.daHistory = []
    }
    put(d?.daHistory, (tick % 70), [tick, d?._x, d?._y, ready, forced])
    list?.push?.([id, 69, d?.linkId, (ready ? 1 : 0), (forced ? 1 : 0)]?.join?.(","))
  }

  function daRememberGroup(group, list) {
    let k, d
    for (k of names(group)) {
      d = group?.[k]
      if ((kind(d) == "movieclip") && (d?._name == k) && r.daSwitchable?.(d?.linkId)) {
        r.daRemember?.(d, list)
      }
    }
  }

  function daStageMeta(list) {
    r.daRememberGroup?.(r.main?.objects, list)
    r.daRememberGroup?.(r.main?.enemies, list)
  }

  function daHistoryAt(d, tick) {
    let v
    v = d?.daHistory?.[(tick % 70)]
    if ((v != null) && (v?.[0] == tick)) {
      return v
    }
    return null
  }

  function daOnRoof(d, x, y) {
    let point
    if (d?.g == null) {
      return false
    }
    // Test the actual point in twips. Searching nearby pixels could turn
    // a genuine gap between two carriages into an artificial landing.
    point = r.get_map_point?.(d)
    return (r.get_ground_hit?.(d?.g, ((point?.[0] + x) - d?._x), ((point?.[1] + y) - d?._y), (d?._parent == r.main?.objects)) > 0)
  }

  function daActivate(u) {
    let id, d, m, p, tick, old, x, y
    id = int(u?.[2])
    d = r.daTargets?.[id]
    m = r.main
    p = m?.coopPlayer
    if (!p?.live || (int(u?.[6]) != p?.deaths)) {
      return r.daRefuse?.(7)
    }
    if ((d == null) || (d?.instanceId != id) || !r.daSwitchable?.(d?.linkId) || ((d?._parent != m?.enemies) && (d?._parent != m?.objects))) {
      return r.daRefuse?.(1)
    }
    tick = int(u?.[7])
    old = r.daHistoryAt?.(d, tick)
    if ((old == null) || !old?.[3]) {
      return r.daRefuse?.(6)
    }
    // Rebase only the object's translation. Never test a late landing on
    // the car that has already travelled past the original foot position.
    x = (Number(u?.[8]) / 20)
    y = (Number(u?.[9]) / 20)
    if ((Math.abs((x - p?._x)) > 580) || (Math.abs((y - p?._y)) > 520) || !r.daOnRoof?.(d, ((x + d?._x) - old?.[1]), ((y + d?._y) - old?.[2]))) {
      return r.daRefuse?.(4)
    }
    if (d?.startAction == null) {
      // 1P may have started the exact same train while the foot report
      // was in flight. Confirm contact, but do not replay its one-shot.
      if ((d?.linkId == 6343) && d?.just_move_targeter && (d == r.active_map_drawer)) {
        return true
      }
      return r.daRefuse?.(6)
    }
    d?.startAction?.()
    if (!d?.have_startAction) {
      remove(d, "startAction")
    }
    if (d?.just_move_targeter) {
      // Validate contact at the owner's historical tick, but a train
      // switched here only starts forced travel in this host frame.
      // Positions already in transit still describe the unforced roof.
      d.daStartTick = ((d?.linkId == 6343) ? r.clock : tick)
      d.daEndTick = r.clock
      d.daEndX = d?._x
    }
    return true
  }

  Object.assign(r, {
    daSlidingStep, daDeckX, daArmorCar, daFlatDeck, daCarryFlat, daWalkableDeck,
    daOnDeck, daRamp, daWallPush, daAnchor, daRideShift, daConstrain,
    daSwitchable, daDropBounds, daJourneyStart, daTranslate, daSendTravel, daRebaseTravel,
    daRemember, daRememberGroup, daStageMeta, daHistoryAt, daOnRoof, daActivate,
  })
}
