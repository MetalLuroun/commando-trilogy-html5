import {restoreDeck} from './flight.js'
export default function install({r, Math, int, remove}) {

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
  function daCarryLocal(p) {
    let d, x, y, dx, dy, elapsed, shift
    if (!(p?.daDeck > 0)) {
      return
    }
    d = r.views?.[("v" + p?.daDeck)]
    if ((d == null) || (d?.coUid != p?.daDeck) || !d?.daCarrier || !p?.live || ((p?.states == "jump") && !p?.daMounted) || p?.in_water) {
      p.daDeck = 0
      return
    }
    x = (r.daDeckX?.(d) + p?.daOffX)
    y = (d?._y + p?.daOffY)
    dx = (x - p?._x)
    dy = (y - p?._y)
    if (p?.daMounted && ((d?.linkId == 5296) || (d?.linkId == 6379) || (d?.linkId == 6343) || (d?.linkId == 7914))) {
      // Scripted rides scroll horizontally even during a jump.
      // Keep jump height and input local. The first braking frame still
      // accounts for travel since the previous displayed snapshot.
      if ((d?.linkId == 5296) && (r.stages == 2) && (r.stages_section == 7)) {
        // A forced gallop advances by 18 px per host step. Account
        // once for a burst of ordered snapshots. Only a previously
        // attached rider on the same horse can request a long sweep.
        elapsed = (r.daNow - p?.daDeckTick)
        if ((Math.abs(dx) <= 220) || ((elapsed > 0) && (elapsed <= 70) && (dx > 0) && (dx <= ((18 * elapsed) + 0.2)) && (dx <= 1200))) {
          r.daHorsePath = true
          r.daWallPush?.(p, x)
          r.daHorsePath = false
        }
      } else {
        if (((d?.linkId == 6343) && (r.stages == 3) && (r.stages_section == 16)) || ((d?.linkId == 7914) && (r.stages == 4) && (r.stages_section == 6))) {
          // The train and the trailer advance at most 10 px per world
          // step. The new deck mask already moved past the old foot.
          // Exclude the moving mask from this one transport sweep.
          elapsed = (r.daNow - p?.daDeckTick)
          if ((Math.abs(dx) <= 220) || ((elapsed > 0) && (elapsed <= 70) && (dx > 0) && (dx <= ((10 * elapsed) + 0.2)))) {
            r.daRidePath = d
            r.daWallPush?.(p, x)
            r.daRidePath = null
          }
        } else {
          if (Math.abs(dx) <= 220) {
            r.daWallPush?.(p, x)
          }
        }
      }
      return
    }
    if ((Math.abs(dx) > 180) || (Math.abs(dy) > 100) || !r.daOnDeck?.(d, x, y)) {
      p.daDeck = 0
      return
    }
    if ((dy != 0) && r.coFree?.((p?._x + r.main?._x), (y + r.main?._y))) {
      p._y = y
    }
    if (dx != 0) {
      shift = r.coSweep?.(p, Math.abs(dx), ((dx > 0) ? 1 : -1), false)
      p.enemy_xspeed = ((dx > 0) ? shift : -shift)
    }
  }

  function daAttachFeet(p, output) {
    let i, d, forced
    p.daDeck = 0
    p.daOffX = 0
    p.daOffY = 0
    p.daMounted = false
    if (p?.live && !p?.in_water && !p?.caught) {
      i = 0
      while (i < r.daCars?.length) {
        d = r.daCars?.[i]
        forced = ((d?.linkId == 5296) && ((r.player_max_x - r.player_min_x) == 30) && (Math.abs((d?._x - p?._x)) <= 16))
        if (d?.daForced && (d?.linkId == 6379) && (Math.abs((d?._x - p?._x)) <= 51)) {
          forced = true
        }
        if (d?.daForced && (d?.linkId == 7914) && (Math.abs((d?._x - p?._x)) <= 186)) {
          forced = true
        }
        if (d?.daForced && (d?.linkId == 6343) && (Math.abs((d?._x - p?._x)) <= 1150)) {
          // Camera follows the train continuously. Only compensate
          // its horizontal travel, never place a jumper on the roof.
          forced = true
        }
        if (d?.daCarrier && (forced || ((p?.states != "jump") && r.daOnDeck?.(d, p?._x, p?._y)))) {
          p.daMounted = forced
          p.daDeck = d?.coUid
          p.daDeckTick = r.daNow
          p.daOffX = (p?._x - r.daDeckX?.(d))
          p.daOffY = (p?._y - d?._y)
          break
        }
        i += 1
      }
    }
    output?.push?.(p?.daDeck, Math.round((p?.daOffX * 10)), Math.round((p?.daOffY * 10)))
  }

  // Never sample a transform from the remote peer as a vehicle transform.
  // The host resolves an offset against its own current and live deck.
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

  // Client-side switch
  function daFootContact() {
    let p
    p = r.main?.coopPlayer
    if (!p?.live || !r.daSwitchable?.(this.linkId) || (this.daRequested > r.daDoneEvent)) {
      return
    }
    // This is called by the stock jumper before landAction adjusts Y.
    // Its actual contact sample is the next foot position, including speed.
    r.daEmit?.(8, this.coUid, 0, "hit", 0, Math.round((p?._x * 20)), Math.round(((p?._y + p?.yspeed) * 20)))
    this.daRequested = r.daEventSeq
  }

  function daRemoteSwitch(c, id, row) {
    if ((c == null) || (c?.coUid != id) || (c?.linkId != int(row?.[2])) || !r.daSwitchable?.(c?.linkId)) {
      return
    }
    if (int(row?.[3]) == 1) {
      c.startAction = r.daFootContact
    } else {
      remove(c, "startAction")
    }
    c.daForced = (int(row?.[4]) == 1)
    if ((c?.linkId == 6343) || (c?.linkId == 6379) || (c?.linkId == 7914)) {
      c.daCarrier = true
      r.daCars?.push?.(c)
    }
  }

  // The cabin and the final rocket use scripted motion rather than normal
  // standable decks. The carrier's movement is accumulated by the host. The
  // jump, charge counter, aim, inventory and local projectile clips stay live
  // on the owner through the handoff.
  function daTravelLocal(p, f) {
    let phase, x, y, sx, sy
    phase = int(f?.[2])
    x = (Number(f?.[3]) / 10)
    y = (Number(f?.[4]) / 10)
    sx = (Number(f?.[5]) / 10)
    sy = (Number(f?.[6]) / 10)
    if (p?.live) {
      if (p?.daVehicle != null) {
        p._x += (x - p?.daTravelX)
        p._y += (y - p?.daTravelY)
      } else {
        if ((p?.daCreated != r.daNow) && (phase != 3)) {
          p._x = sx
          p._y = ((p?.states == "jump") ? Math.min(sy, p?._y) : sy)
        }
      }
      // Seat a grounded passenger who has missed an upward platform.
      // A rocket handoff is never a landing or a new player incarnation.
      if (((phase == 1) && (p?._y > (sy + 23))) || ((phase == 2) && (p?._y > (sy + 47)))) {
        r.coResetFeet?.(p)
        p._x = sx
        p._y = sy
        p.xspeed = 0
        p.yspeed = 0
      }
    }
    if(r.stages_section===24)restoreDeck(r,p,r.views?.['v'+int(f[0])])
    p.daVehicle = phase
    p.daTravelX = x
    p.daTravelY = y
  }

  Object.assign(r, {
    daSlidingStep, daDeckX, daArmorCar, daFlatDeck, daCarryFlat, daWalkableDeck,
    daOnDeck, daRamp, daWallPush, daCarryLocal, daAttachFeet, daSwitchable,
    daDropBounds, daFootContact, daRemoteSwitch, daTravelLocal,
  })
}
