import {seat,launch,crewHandoff,flightFrame,moveDeck,bounds} from './flight.js'
import {move, pair} from './pair.js'
export default function install({r, Math, int, kind, remove, names, put}) {

  // Keep authored direction, map locks,
  // stage pieces, scripted vertical pans and exact exit coordinates.
  function coProbe(x, y, solid) {
    let m, key, g, v, obj, enemy, ob
    m = r.main
    for (key of names(m?.bg)) {
      g = m?.bg?.[key]?.g
      if (g != null) {
        v = r.get_ground_hit?.(g, x, y, false)
        if (v != 0) {
          return v
        }
      }
    }
    if (solid) {
      for (obj of names(m?.objects)) {
        g = m?.objects?.[obj]?.g
        if ((g != null) && g?.hitTest?.(x, y, true)) {
          v = r.get_ground_hit?.(g, x, y, false)
          if (v != 0) {
            return v
          }
        }
      }
      for (enemy of names(m?.enemies)) {
        ob = m?.enemies?.[enemy]
        // During the horse's own travel a jeep's orange hurt mask
        // is not a terrain wall. Attacks still use that mask.
        if (r.daHorsePath && (ob?.linkId == 6050)) {
          continue
        }
        if (r.daRidePath != null) {
          // Never sweep the rider through its own shifted mask, a
          // soldier's damage area or a flying grenade as terrain.
          // The ordinary movement and damage paths stay separate.
          if ((ob == r.daRidePath) || (ob?.linkId == 4278) || ((r.daRidePath?.linkId == 7914) && (ob?.linkId == 5810)) || ((r.daRidePath?.linkId == 6343) && (ob?.linkId == 7010))) {
            continue
          }
        }
        if (r.daMovingWall && (ob?.linkId == 4732)) {
          continue
        }
        if ((ob?.g != null) && ob?.g?.hitTest?.(x, y, true)) {
          v = r.get_ground_hit?.(ob?.g, x, y, false)
          if (v != 0) {
            return v
          }
        }
      }
    }
    return 0
  }

  function coFree(x, y) {
    let head, middle, toe
    head = r.coProbe?.(x, (y - 43), true)
    if ((head == 1) || (head < -1)) {
      return false
    }
    middle = r.coProbe?.(x, (y - 16), true)
    if ((middle == 1) || (middle < -1)) {
      return false
    }
    toe = r.coProbe?.(x, (y - 3), false)
    return ((toe != 1) && (toe >= 0))
  }

  // Bounds imposed by a stage script are in world coordinates. A candidate
  // may be on solid ground but across a closed gate. The collapsing bridge
  // of 4-3 leaves a permanent ledge just 19px beyond player_max_x.
  function coLegal(x) {
    let low, high, wx
    low = r.player_min_x
    high = r.player_max_x
    wx = (x - r.main?._x)
    if ((low != undefined) && (wx < low)) {
      return false
    }
    if ((high != undefined) && (wx > high)) {
      return false
    }
    return true
  }

  function coSafe(x, y) {
    if (!r.coLegal?.(x)) {
      return false
    }
    if ((x < 16) || (x > 574) || (y < 50) || (y > 394)) {
      return false
    }
    if (r.coProbe?.(x, (y + 3), true) < 1) {
      return false
    }
    if (!r.coFree?.(x, y)) {
      return false
    }
    // A one-way lip is valid underfoot but not through the torso. The
    // single-player movement code also tests non-always_on crate masks.
    return (r.coProbe?.(x, (y - 26), true) == 0)
  }

  function coMark(p) {
    let m
    m = r.main
    if (p?.live && (p?.states != "jump") && !p?.in_water && !p?.injure) {
      if (r.coSafe?.((p?._x + m?._x), (p?._y + m?._y))) {
        p.safeX = p?._x
        p.safeY = p?._y
        p.safeStep = r.clock
        p.good = true
      }
    }
  }

  function coResetFeet(p) {
    // The stock gotoFrame guard uses down.frame, independent from p.states.
    // Reset both or crossing a scene midair permanently disables the jumper.
    p?.jumper?.removeMovieClip?.()
    p?.driver?.removeMovieClip?.()
    p.states = "stand"
    put(p?.down, "frame", "stand")
    p?.down?.gotoAndStop?.("stand")
    put(p?.down, "force_jump", undefined)
    p.stand_hit_head = false
    p.hit_head = false
    p.hit_head_Mid = false
    p.enemy_xspeed = 0
    p.daDeck = 0
    p.daMounted = false
  }

  // The edge of a shaft may occupy the entire area immediately below the
  // survivor. Try a small number of other columns once, on recovery, never
  // during normal motion. Reject columns below acid, water, or a ceiling.
  function coLanding(cx, sy) {
    let cy, mark, adj
    if ((cx < 16) || (cx > 574) || !r.coLegal?.(cx)) {
      return 0
    }
    cy = Math.max(48, sy)
    // A teammate in a spike pit can be below the adjoining floor, e.g.
    // the 2-6 cave. Start just above that surface. Starting from the
    // top of the entire screen instead would hit the cave roof first.
    while ((cy > 48) && (r.coProbe?.(cx, cy, true) > 0)) {
      cy = Math.max(48, (cy - 8))
    }
    while (cy <= 396) {
      mark = r.coProbe?.(cx, cy, true)
      if (mark != 0) {
        if (mark > 0) {
          adj = 0
          while (adj <= 7) {
            if (r.coSafe?.(cx, (cy - adj))) {
              return (cy - adj)
            }
            adj += 1
          }
        }
        return 0
      }
      cy += 4
    }
    return 0
  }

  // A forced fall (4-3) is not a pit. As the bridge gives way, a jumping
  // host and a falling partner can separate by an entire screen before the
  // first vine. Keep the lower player inside the view until the camera can
  // follow. The upper ledge is outside the corridor and must never be reused.
  function coBridgeFall() {
    return ((r.stages == 4) && (r.stages_section == 3) && (r.stg_direct_4_3 == 2) && (r.main?._y > -1600))
  }

  // The first tree in 3-7, the shaft in 3-9 and the rail descent
  // in 3-16 are authored drops. There need not be a single safe floor
  // between two consecutive screenfuls. Do not extend this exception to
  // ordinary pits, spikes or to the floor at the end of the descent.
  function coShaftDrop() {
    let n, floor
    if (r.stages != 3) {
      return false
    }
    n = r.stages_section
    if (((n != 7) && (n != 9) && (n != 16)) || (r?.[("stg_direct_3_" + n)] != 2)) {
      return false
    }
    floor = ((n == 7) ? -800 : ((n == 9) ? -1600 : -1200))
    return (r.main?._y > floor)
  }

  // At the top edge of a one-way drop the other player may keep jumping
  // against the scroll. Never push their jumping body through the platform.
  function coShaftPair(a, b) {
    let m
    if (!r.coShaftDrop?.()) {
      return
    }
    if (b?.live) {
      r.coBridgeEdge?.(a)
      r.coBridgeEdge?.(b)
      m = r.main
      if (((b?._y + m?._y) < 59) && r.coFree?.((b?._x + m?._x), 59)) {
        b._y = (59 - m?._y)
        if (b?.yspeed < 0) {
          b.yspeed = 0
        }
      }
    }
  }

  function coBridgeEdge(p) {
    let m
    m = r.main
    if (!p?.live) {
      return
    }
    if (((p?._y + m?._y) > 382) && (p?.yspeed >= 0)) {
      p._y = (382 - m?._y)
      p.yspeed = 0
    }
  }

  function coBridgeReturn(p, anchor) {
    let m, xs, sy, i, x
    // During a camera freeze between vines there may be no visible floor.
    // Return to clear air by the survivor and let native gravity take over.
    m = r.main
    xs = [(anchor?._x - 20), (anchor?._x + 20), anchor?._x]
    sy = Math.max(65, Math.min(366, ((anchor?._y + m?._y) - 10)))
    i = 0
    while (i < xs?.length) {
      x = (xs?.[i] + m?._x)
      if ((x > 20) && (x < 575) && r.coLegal?.(x) && r.coFree?.(x, sy)) {
        p._x = xs?.[i]
        p._y = (sy - m?._y)
        p.xspeed = 0
        p.yspeed = 0
        p.good = false
        return true
      }
      i += 1
    }
    return false
  }

  // A floor at y=390 may be valid for a single frame yet leave the screen
  // before the owner can jump. For a confirmed fall in a climbing room,
  // try another real shelf in jump range of the leader. Never grant height
  // beyond the leader's nearby ledge or discard the original safe fallback.
  function coClimbShelf(scan, base) {
    let m, i, cx, cy
    m = r.main
    i = 0
    while (i < 11) {
      cx = scan?.[i]
      cy = r.coLanding?.(cx, Math.max(52, (base - 46)))
      if ((cy >= 50) && (cy >= (base - 52)) && (cy <= Math.min(338, (base + 140)))) {
        return [(cx - m?._x), (cy - m?._y)]
      }
      i += 1
    }
    return null
  }

  // The host chooses a new safe floor for both revival and rescue. Hold
  // its horizontal offset while the first new sequence crosses the network.
  // Never reuse a dead body's attachment or infer a landing for a jumper.
  function coRestoreCar(p) {
    let ride, train, trailer, elephant
    if ((p?._slot != 2) || !r.streaming || !r.daEnabled?.() || (p?.states == "jump")) {
      return
    }
    ride = r.active_map_drawer
    if (!ride?.just_move_targeter || !(ride?.instanceId > 0)) {
      return
    }
    train = ((r.stages == 3) && (r.stages_section == 16) && (ride?.linkId == 6343))
    trailer = ((r.stages == 4) && (r.stages_section == 6) && (ride?.linkId == 7914) && (Math.abs((ride?._x - p?._x)) <= 186))
    elephant = ((r.stages == 3) && (r.stages_section == 7) && (ride?.linkId == 6379) && (Math.abs((ride?._x - p?._x)) <= 51))
    if ((train || trailer || elephant) && r.daOnDeck?.(ride, p?._x, p?._y)) {
      p.daDeck = ride?.instanceId
      p.daOffX = (p?._x - ride?._x)
      p.daMounted = true
    }
  }

  function coRescue(p, anchor) {
    let m, xs, ys, i, count, center, scan, direct, near, j, x, y, cx, cy, n, shelf
    m = r.main
    // A real void can have no legal floor anywhere. Don't do an entire
    // screen search on every tick while the survivor hangs in the air.
    if ((p?.nextSearch > r.clock) && (p?.searchEpoch == r.epoch) && (p?.searchAlive == p?.live) && (Math.abs((anchor?._x - p?.searchX)) < 24) && (Math.abs((anchor?._y - p?.searchY)) < 24)) {
      if (!p?.live && (r.coBridgeFall?.() || r.coShaftDrop?.())) {
        return r.coBridgeReturn?.(p, anchor)
      }
      if (!r.coSafe?.((anchor?._x + m?._x), (anchor?._y + m?._y))) {
        return false
      }
    }
    xs = [(anchor?._x - 20), (anchor?._x + 20), anchor?._x, anchor?.safeX, (anchor?.safeX - 28), (anchor?.safeX + 28), p?.safeX]
    ys = [anchor?._y, anchor?._y, anchor?._y, anchor?.safeY, anchor?.safeY, anchor?.safeY, p?.safeY]
    i = 0
    if (p?.live) {
      xs?.pop?.()
      ys?.pop?.()
    }
    count = xs?.length
    center = (anchor?._x + m?._x)
    // Scan outward from the moving teammate. In 2-5, the hatch under the
    // arrow has no collision floor. The nearest floor is more than 90 px away.
    scan = [(center - 20), (center + 20), center, (center - 46), (center + 46), (center - 72), (center + 72), (center - 92), (center + 92), (center - 105), (center + 105), (center - 147), (center + 147), 295, 180, 410, 92, 498]
    // A teammate who has been jumping continuously can have a last safe
    // footprint hundreds of pixels behind. Test nearby floor before distant
    // cached footprints, keeping the latter as a fallback over real pits.
    direct = 3
    if (anchor?.good && (Math.abs((anchor?.safeX - anchor?._x)) <= 60) && (Math.abs((anchor?.safeY - anchor?._y)) <= 96)) {
      direct = 6
    }
    near = 9
    while (i < (count + scan?.length)) {
      if ((i < direct) || ((i >= (direct + near)) && (i < (count + near)))) {
        j = ((i < direct) ? i : (i - near))
        x = xs?.[j]
        y = ys?.[j]
      } else {
        j = ((i < (direct + near)) ? (i - direct) : (i - count))
        cx = scan?.[j]
        cy = r.coLanding?.(cx, Math.min(330, ((anchor?._y + m?._y) - 4)))
        if ((cy == 0) && (j >= near)) {
          cy = r.coLanding?.(cx, 52)
        }
        if (cy == 0) {
          i += 1
          continue
        }
        x = (cx - m?._x)
        y = (cy - m?._y)
      }
      if (r.coSafe?.((x + m?._x), (y + m?._y))) {
        if ((((y + m?._y) > 340) || (y > (anchor?._y + 155))) && p?.live && (p?._slot == 2) && (anchor != p) && r.streaming && r.daEnabled?.() && (r.stages == 3)) {
          n = r.stages_section
          if (((n == 8) || (n == 15)) && (r?.[("stg_direct_3_" + n)] == -2)) {
            shelf = r.coClimbShelf?.(scan, (anchor?._y + m?._y))
            if (shelf != null) {
              x = shelf?.[0]
              y = shelf?.[1]
            }
          }
        }
        r.coResetFeet?.(p)
        p._x = x
        p._y = y
        p.xspeed = 0
        p.yspeed = 0
        p.enemy_xspeed = 0
        p.states = "stand"
        p.in_water = false
        r.always_shine?.(p, "normal")
        p.stuck = 0
        p.safeX = x
        p.safeY = y
        p.nextSearch = 0
        p.good = true
        p.guard = 35
        p.unbreak = true
        if (p?.live) {
          p.inwater_count = undefined
          p.inwater_lostHP = undefined
          r.rescues += 1
          if ((p?._slot == 2) && r.daEnabled?.()) {
            r.daReset += 1
            r.daRescueAt = r.clock
            r.coRestoreCar?.(p)
          }
        }
        return true
      }
      i += 1
    }
    if (!p?.live && (r.coBridgeFall?.() || r.coShaftDrop?.())) {
      return r.coBridgeReturn?.(p, anchor)
    }
    p.nextSearch = (r.clock + 12)
    p.searchEpoch = r.epoch
    p.searchAlive = p?.live
    p.searchX = anchor?._x
    p.searchY = anchor?._y
    return false
  }

  function coSweep(b, distance, sign, vertical) {
    let m, moved, step, x, y
    m = r.main
    moved = 0
    while (moved < distance) {
      step = Math.min(2, (distance - moved))
      x = (b?._x + m?._x)
      y = (b?._y + m?._y)
      if (vertical) {
        y += (step * sign)
      } else {
        x += (step * sign)
      }
      if (!r.coFree?.(x, y)) {
        break
      }
      if ((b?.states != "jump") && (r.coProbe?.(x, (y + 5), false) < 0)) {
        break
      }
      if (vertical) {
        b._y += (step * sign)
      } else {
        b._x += (step * sign)
      }
      moved += step
    }
    return moved
  }

  // Called by draw_map01, after the host asks to scroll, before the original
  // code commits map creation/removal or an exit. move_maps only computes XY.
  function coMove(who, direction, limit, gap) {
    let m, a, b, oldX, oldY
    m = r.main
    a = m?.player
    b = m?.coopPlayer
    oldX = m?._x
    oldY = m?._y
    r.baseMove?.(who, direction, limit, gap)
    r.coPan?.(oldX, oldY, direction)
  }

  function coMoveX(speed) {
    let m, before
    m = r.main
    before = m?._x
    r.baseMoveX?.(speed)
    r.coPan?.(before, m?._y, ((m?._x > before) ? -1 : 1))
    put(r.front, "_x", m?._x)
  }

  function coMoveY(speed) {
    let m, before
    m = r.main
    before = m?._y
    r.baseMoveY?.(speed)
    r.coPan?.(m?._x, before, ((m?._y > before) ? -2 : 2))
    put(r.front, "_y", m?._y)
  }

  // 3-1, just past the electric fence. The two approaches end at a pit.
  // Stop spending the rear player's footing on camera motion. The camera
  // can still consume real slack as either player runs or jumps across.
  function coPitHold(b, oldX) {
    return ((oldX <= -4610) && (oldX > -4940) && (b?._x <= 4962) && (r.main?._y == 0) && r.main?.player?.live && r.streaming && r.daEnabled?.())
  }

  function coPan(oldX, oldY, direction) {
    let m, b, vertical, sign, desired, stair, catching, margin, reserve, slack, actual, push
    m = r.main
    b = m?.coopPlayer
    if (Math.abs(direction)===1 && b?.live && m.player?.live && direction*(b._x-m.player._x)>0) b=m.player
    vertical = (Math.abs(direction) == 2)
    sign = ((direction > 0) ? 1 : -1)
    desired = (sign * (vertical ? (oldY - m?._y) : (oldX - m?._x)))
    if ((desired <= 0) || !b?.live || !m.player?.live) {
      return
    }
    // While climbing, allow for the age of the last received foothold.
    // Avoid pushing the old pose up, then restoring that same stale pose
    // in the newly raised camera before the jump packet can arrive.
    stair = ((direction == -2) && r.coStairRoom?.())
    catching = ((stair || ((direction == -2) && (r.stages == 3) && ((m?.player?._y + oldY) > 90))) && r.streaming && r.daEnabled?.())
    if (vertical) {
      m._y = oldY
      margin = ((sign == 1) ? ((b?._y + oldY) - 59) : ((380 - b?._y) - oldY))
      // In the 4-1 ascent the mirror may still be on the last visible
      // slope. Do not spend its footroom by pushing a stale pose upward
      // only to have it replaced by the same real foot on the next tick.
      // Let 1P keep 52 px of headroom. Only reserve a pose that still
      // fits and never hold a falling player over a real drop.
      if ((direction == -2) && (r.stages == 4) && (r.stages_section == 1) && (r.stg_direct_4_1 == -2) && r.streaming && r.daEnabled?.() && m?.player?.live && b?.ctx?.can && !b?.injure && !b?.in_water && !b?.caught && ((b?._y + oldY) <= 400) && ((b?._y - m?.player?._y) <= 344) && ((b?.states == "stand") || ((b?.states == "jump") && (b?.yspeed <= 0) && ((b?.keys & 4) != 0)))) {
        catching = true
        margin = Math.max(margin, ((52 - m?.player?._y) - oldY))
      } else {
        if (catching) {
          reserve = Math.min(68, (5 * r.daFlight))
          if (stair) {
            margin = ((380 - r.coStairBase?.(b)) - oldY)
            reserve = Math.min(reserve, Math.max(0, ((m?.player?._y + oldY) - 64)))
          }
          margin -= reserve
        }
      }
    } else {
      m._x = oldX
      // Reserve a return lane even before an opposite input reaches the
      // host. This avoids waiting a full network round trip at an edge.
      const pad = r.active_map_drawer==='main.player' && m.player.live && m.coopPlayer.live ? 78 : 22
      margin = sign===1 ? b._x+oldX-pad : 590-pad-b._x-oldX
      if ((sign == 1) && (r.stages == 3) && (r.stages_section == 1) && r.coPitHold?.(b, oldX)) {
        catching = true
      }
      // A delayed jump can leave an empty gap while the owner approaches
      // the far bank. Do not fill that gap by pushing a past airborne
      // pose through a ledge. Keep the last confirmed x inside the frame.
      if ((sign == 1) && (m?._y < 0) && (r.stages == 1) && (r.stages_section == 1) && r.streaming && r.daEnabled?.()) {
        if (r.coRiverFresh?.(b) || ((b?.states == "jump") && ((b?.keys & 2) != 0))) {
          catching = true
          margin = Math.min(margin, ((b?.daOwnerX + oldX) - 22))
        }
      }
    }
    slack = Math.max(0, margin)
    actual = Math.min(desired, slack)
    if (desired > slack) {
      // In a shaft let gravity supply all downward displacement.
      // Pushing against an upward jump here moves the camera even
      // when the ledge stops the same body on the following tick.
      push = 0
      if (vertical && !catching && ((direction != 2) || !r.coShaftDrop?.())) {
        push = r.coSweep?.(b, (desired - slack), sign, vertical)
      }
      actual += push
      r.pushed += push
    }
    if (vertical) {
      m._y = (oldY - (sign * actual))
    } else {
      m._x = (oldX - (sign * actual))
    }
    if (vertical && actual < (desired - 0.05)) {
      r.pinned = true
      r.pinDirection = direction
      r.pins += 1
    }
  }

  function coCarrier(ob, old, speed, area) {
    let a, b, brake, entering, airborne
    // Same surface test as the original for each live player. Run the
    // carrier's own area callback only once after both bodies have moved.
    a = r.main?.player
    b = r.main?.coopPlayer
    if ((old == ob?.targeter2) && (old != null) && (old != ob?.targeter) && ((old == a) || (old == b))) {
      return
    }
    if ((old != a) && (old != b)) {
      r.baseCarrier?.(ob, old, speed, area)
      return
    }
    if (ob?.can_move_targeter && b?.live) {
      brake = (((ob?.linkId == 5296) || (ob?.linkId == 6379) || (ob?.linkId == 6343) || (ob?.linkId == 7914)) && !ob?.just_move_targeter && (b?.daMounted || (b?.states == "jump")))
      // After the scripted 2-7 ride, the guest's ordinary landing and
      // jump already include the coasting horse. Do not apply its
      // native delta a second time between owner packets.
      if ((ob?.linkId == 5296) && (r.stages == 2) && (r.stages_section == 7) && (ob?.daEndTick != null) && !ob?.just_move_targeter) {
        brake = true
      }
      // The first reports after the platform starts still describe
      // an actor in free fall. Do not add forced movement to them.
      entering = (ob?.just_move_targeter && !b?.daMounted && ((ob?.linkId == 5296) || (ob?.linkId == 6379) || (ob?.linkId == 6343) || (ob?.linkId == 7914)))
      // A jump can still be inside the original floor tolerance for a
      // tick. The owner's first free pose already includes the last
      // ride delta. Do not drag that pose again on an ordinary deck.
      airborne = false
      if ((ob?.linkId == 7196) && r.streaming && r.daEnabled?.() && r.daSlidingStep?.(ob)) {
        // Occupancy comes from the owner's confirmed foot position.
        // Never let a passing edge shift an already airborne player.
        airborne = ((b?.states == "jump") || (b?.daDeck != ob?.instanceId))
      }
      if (r.streaming && r.daEnabled?.() && r.daFlatDeck?.(ob)) {
        // A jump, a walk-off and a different truck all have no
        // attachment to this vehicle. Never rerun native transport.
        r.daCarryFlat?.(b, ob)
      } else {
        if (r.streaming && r.daEnabled?.() && (ob?.linkId == 6042)) {
          // A boulder can kick the actor several times between two
          // snapshots. Replay this displacement on the local body only.
          ob.daRoll = (r.daN?.(ob?.daRoll) + Math.round(((speed * ob?.can_move_targeter) * 10)))
        } else {
          if (!(r.streaming && r.daEnabled?.() && ((ob?.linkId == 4732) || brake || entering || airborne))) {
            r.baseCarrier?.(ob, b, speed, false)
          }
        }
      }
    }
    if (a?.live) {
      r.baseCarrier?.(ob, a, speed, area)
    } else {
      if (area) {
        ob?.enemy_limited_area_Action?.()
      }
    }
  }

  // The last gap at the top of 3-8 can park an already protected falling
  // player at a variable height. The native jump callback stops even
  // if protection absorbs a lethal fall. Look for two different world
  // samples with the same foot and positive vertical velocity.
  // No local gravity changes and no assumptions from a missing packet.
  function coFrozenSample(p, u) {
    let a, tick, seq, last, y, vy, stamp
    a = r.main?.player
    tick = int(u?.[1])
    seq = int(u?.[6])
    last = p?.daDropSample
    p.daDropSample = null
    if (a?.live || !p?.live || p?.in_water || p?.injure || p?.caught || (r.main?._y != 1600) || (r.stg_direct_3_8 != 1)) {
      return
    }
    if (!p?.ctx?.can || ((int(u?.[17]) & 3) != 1) || (tick >= r.clock) || ((r.clock - tick) > 24)) {
      return
    }
    if ((tick < a?.diedAt) || (tick != r.daReplyTick) || (r.daReplySeq != seq) || (r.daReplyWhen != r.clock)) {
      return
    }
    y = (Number(u?.[8]) / 10)
    vy = int(u?.[19])
    if ((int(u?.[12]) != 1) || (vy <= 0) || ((y + r.main?._y) <= 450) || (Math.abs((p?._y - y)) > 0.1)) {
      return
    }
    stamp = tick
    if ((last != null) && (last?.epoch == r.epoch) && (last?.down == a?.diedAt) && (last?.life == p?.deaths) && (last?.reset == r.daReset) && (last?.seq < seq) && (last?.at >= (r.clock - 12)) && (y == last?.y) && (vy == last?.vy)) {
      stamp = last?.stamp
    }
    p.daDropSample = {"epoch": r.epoch, "down": a?.diedAt, "life": p?.deaths, "reset": r.daReset, "seq": seq, "stamp": stamp, "at": r.clock, "y": y, "vy": vy}
  }

  function coFrozenStall(p) {
    let rows
    if ((r.stages != 3) || (r.stages_section != 8) || !r.streaming || !r.daEnabled?.() || p?.caught || (p?.yspeed <= 0)) {
      return false
    }
    rows = p?.daDropSample
    if ((rows == null) || (rows?.at != r.clock) || (rows?.seq != p?.pseq) || (rows?.seq != r.daSeq) || (rows?.reset != r.daReset)) {
      return false
    }
    return ((rows?.stamp < r.daReplyTick) && (rows?.life == p?.deaths) && (rows?.epoch == r.epoch) && (rows?.down == r.main?.player?.diedAt) && (Math.abs((p?._y - rows?.y)) <= 0.1) && (r.main?._y == 1600) && p?.ctx?.can)
  }

  // While 1P is down the camera is frozen and coClamp is not called.
  // A solid landing outside the screen can otherwise leave a living 2P
  // invisible (notably the slanted shelf below the first climb in 3-8).
  // Keep true falls and acid damage. Relocate only a grounded survivor
  // or a repeated owner-confirmed stall beyond the last visible shelf.
  function coFrozenFloor(b) {
    let stalled, m, by, bx, guard, immune, rescueAt
    if (!b?.live || b?.in_water || b?.injure) {
      return
    }
    stalled = ((b?.states == "jump") && r.coFrozenStall?.(b))
    if ((b?.states == "jump") && !stalled) {
      return
    }
    m = r.main
    by = (b?._y + m?._y)
    bx = (b?._x + m?._x)
    if (stalled || (((by > 400) || (by < 20) || (bx < 0) || (bx > 590)) && (r.coProbe?.(bx, (by + 3), true) > 0))) {
      guard = b?.guard
      immune = b?.unbreak
      rescueAt = r.daRescueAt
      if (r.coRescue?.(b, b)) {
        // A camera safeguard is not a revival. Keep the old grace period.
        b.guard = guard
        b.unbreak = immune
        r.daRescueAt = rescueAt
      }
    }
  }

  function coStairRoom() {
    let n
    n = r.stages_section
    return ((r.stages == 4) && ((n == 7) || (n == 16) || (n == 18) || (n == 20)))
  }

  function coStairBase(b) {
    if ((b?.daFloorEpoch == r.epoch) && (b?.daFloorLife == b?.deaths) && (b?.daFloorRev == r.daReset)) {
      return Math.max(b?._y, b?.daFloorY)
    }
    return b?._y
  }

  function coStairMark(p) {
    p.daFloorY = p?._y
    p.daFloorEpoch = r.epoch
    p.daFloorRev = r.daReset
    p.daFloorLife = p?.deaths
  }

  // Reserve enough headroom for 1P to land on its takeoff step too. 2P
  // receives only the resulting camera ceiling, never a new stage unlock.
  function coStairLimit(a) {
    let n, limit, top
    n = r.stages_section
    limit = (r.daN?.(r?.[("allow_area_array_4_" + n)]) + (r.daN?.(r.map_repeated_y) * 400))
    top = ((n == 7) ? 400 : 964)
    return Math.max(0, Math.floor(Math.min(top, Math.min(limit, (364 - r.coStairBase?.(a))))))
  }

  function coStairStop(p, lastX, lastY, line) {
    let moved, dx, previous
    if (p?._y >= line) {
      return
    }
    if (p?.states == "jump") {
      if (p?.yspeed < 0) {
        moved = r.coSweep?.(p, Math.min(24, (line - p?._y)), 1, true)
        if (moved > 0) {
          p.yspeed = 0
          p.ay += moved
        }
      }
    } else {
      if ((p?._y < lastY) && (Math.abs((lastX - p?._x)) <= 14) && (Math.abs((lastY - p?._y)) <= 24)) {
        // Stock moveX_action adjusts Y at LAST X before moving horizontally.
        // The first step back down therefore still has an uphill Y delta.
        // Keep that legal horizontal move, suppress only the stale lift.
        dx = (p?._x - lastX)
        previous = (((p?.daStepAt == (r.clock - 1)) && (p?.daStepWall == lastX)) ? p?.daStepDirection : 0)
        p.ay += (lastY - p?._y)
        p._y = lastY
        p.yspeed = 0
        if ((previous * dx) < 0) {
          return
        }
        p.daStepDirection = ((dx != 0) ? dx : previous)
        p.daStepAt = r.clock
        p.daStepWall = lastX
        p.ax += (lastX - p?._x)
        p._x = lastX
        p.xspeed = 0
      }
    }
  }

  // Both clients derive visibility from the same leader pose and camera.
  // The owner can ease an earlier shift back to zero. For admission the
  // host uses only the smallest offset that would keep both actors in view.
  function coClimbShift(foot, cam, leader, direction, eased, top) {
    let lower, upper, lead
    lower = Math.max((0 - cam), -98)
    upper = 0
    if (leader != null) {
      lead = (leader + cam)
      lower = Math.max((0 - cam), Math.max(-168, Math.min(0, (52 - lead))))
      if ((direction == -2) && r.coStairRoom?.() && (top != null)) {
        upper = Math.max(0, Math.min((top - cam), Math.min(132, (374 - lead))))
      }
    }
    return Math.max(lower, Math.min(upper, Math.max((52 - foot), Math.min((378 - foot), eased))))
  }

  // On the unlocked stairway allow a little more headroom inside the leader's
  // view. Do not unlock any part of the stage. The host's
  // current lock and both players' headroom remain the upper bounds.
  function coStairView(a, b, lastX, lastY) {
    let n, m, y, floor, line, room, ceiling
    if (!b?.live || !a?.live || !r.streaming || !r.coStairRoom?.()) {
      return
    }
    n = r.stages_section
    m = r.main
    y = (b?._y + m?._y)
    if (r?.[("stg_direct_4_" + n)] != -2) {
      return
    }
    // A stunned partner can stay on a step for nearly two seconds.
    // Stop only further upward movement at the common top edge. Otherwise
    // repeated sweeps of the same old pose could pan a whole floor past it.
    floor = r.coStairBase?.(b)
    line = Math.max((52 - m?._y), (floor - 320))
    if ((floor - a?._y) > 304) {
      r.coStairStop?.(a, lastX, lastY, line)
    }
    if (a?.states != "jump") {
      r.coStairMark?.(a)
    }
    if (y >= 76) {
      return
    }
    // draw_map01 scrolls these rooms with move_maps. The alternate
    // move_maps_y expects map_height_max, only defined for 4-1.
    room = (r.coStairLimit?.(a) - m?._y)
    if (room > 0) {
      ceiling = (m?._y + Math.min(room, Math.min((76 - y), 21)))
      r.coMove?.(a, -2, ceiling, 80)
    }
  }

  function coRiverValid(p, rows) {
    return ((rows != null) && p?.live && (rows?.life == p?.deaths) && (rows?.epoch == r.epoch) && (rows?.reset == r.daReset) && (rows?.until >= r.clock))
  }

  function coRiverFresh(p) {
    return r.coRiverValid?.(p, p?.daRiver)
  }

  function coRiverView(a, b) {
    let m, rows, reserve, edge
    if (!a?.live || !r.coRiverFresh?.(b)) {
      return
    }
    m = r.main
    rows = b?.daRiver
    // Only stop the rising camera. The actual swimmer still moves, jumps,
    // takes the original water damage and has to get out of the river.
    // A sinking swimmer can still travel 5 px for each unobserved step.
    // Leave that room until a new dry pose arrives. Respect the original
    // lower camera bound and keep the leader's head visible.
    reserve = (((b?.states == "jump") && (b?.yspeed > 0)) ? (5 * r.daFlight) : 0)
    edge = Math.max(-151, Math.max(((380 - rows?.y) - reserve), (52 - a?._y)))
    if (((rows?.y + m?._y) > 404) && ((rows?.y + edge) > 404) && r.coRescue?.(b, a)) {
      return
    }
    if (m?._y > edge) {
      m._y = edge
      put(r.front, "_y", edge)
      r.freezeY = edge
      b.daRiverPin = r.clock
    }
  }

  // At the same pit, a genuine missed jump drops from y=404 to the
  // stock lethal plane a few physics steps later. Give that event time
  // to arrive before the ordinary off-screen rescue. A missing report
  // cannot restart this small window or freeze the team indefinitely.
  function coPitFalling(b, by) {
    let wait
    if (by <= 400) {
      b.daPitWait = null
      return false
    }
    if ((by <= 404) || (b?._x < 4700) || (b?._x > 4962) || (r.main?._y != 0) || (b?.guard > 0) || r.game_god) {
      return false
    }
    if ((b?.states != "jump") || (b?.yspeed <= 0) || b?.in_water || b?.caught || b?.daMounted) {
      return false
    }
    wait = b?.daPitWait
    if ((wait == null) || (wait?.epoch != r.epoch) || (wait?.life != b?.deaths) || (wait?.reset != r.daReset)) {
      wait = {"epoch": r.epoch, "life": b?.deaths, "reset": r.daReset, "until": ((r.clock + Math.min(16, Math.max(6, r.daFlight))) - 1)}
      b.daPitWait = wait
    }
    return (r.clock <= wait?.until)
  }

  // During forced train travel a seat ID says which horizontal frame to
  // use, not that the feet touch a roof. At the bottom of this shaft the
  // original fall callback fires several steps AFTER the common rescue line.
  // Do not change the life/reset generation while that reliable event is in
  // flight. Neither elapsed wall time nor a camera coordinate deals damage.
  function coRailFall(b, by) {
    let d, a
    if (!b?.live) {
      return false
    }
    if (b?.guard > 0) {
      b.daRailShield = {"epoch": r.epoch, "life": b?.deaths, "reset": r.daReset, "end": (r.clock + b?.guard)}
      return false
    }
    if ((by <= 404) || r.game_god || b?.caught || b?.in_water || (b?.yspeed <= 0) || (b?.states != "jump")) {
      return false
    }
    d = r.active_map_drawer
    if ((d?.linkId != 6343) || !d?.just_move_targeter || !d?.can_move_targeter) {
      return false
    }
    if ((b?.daSeenEpoch != r.epoch) || (b?.daSeenLife != b?.deaths) || (b?.daSeenReset != r.daReset)) {
      return false
    }
    // A delayed pose can still cite a protected snapshot after the timer
    // expires on the host. A new death, section or rescue invalidates it.
    a = b?.daRailShield
    if ((a != null) && (a?.epoch == r.epoch) && (a?.life == b?.deaths) && (a?.reset == r.daReset) && (b?.daSeenTick < a?.end)) {
      return false
    }
    // A workshop player can survive the stock 999 hit. In that case the
    // actual debit is final and the living player can be moved to safety.
    a = b?.daRailPaid
    if ((a != null) && (a?.epoch == r.epoch) && (a?.life == b?.deaths) && (a?.reset == r.daReset)) {
      return false
    }
    return true
  }

  function coValleyTakeoff(b, by) {
    let rows
    if ((by <= 404) || (by > 440) || (r.stg_direct_4_1 != -2) || b?.injure || b?.caught || b?.in_water || (b?.yspeed > 0)) {
      return false
    }
    rows = b?.daValleyTakeoff
    if ((rows == null) || (rows?.seq != b?.pseq) || !r.coRiverValid?.(b, rows)) {
      return false
    }
    if (rows?.landed) {
      if ((b?.states != "stand") || (b?.yspeed != 0)) {
        return false
      }
    } else {
      if (b?.states != "jump") {
        return false
      }
    }
    // The age gap must come from the camera, not the actor falling.
    return ((r.main?._y > (rows?.camera + 1)) && (b?._y <= (rows?.y + 0.1)))
  }

  function coClamp(a, b, last) {
    let m, bx, by, gap, d, blocking, floor, used, late, moved, descending, rising, delayed, rows, wedged, pit
    if (!a?.live || !b?.live) {
      b.daBankUsed = null
      b.stuck = 0
      return
    }
    m = r.main
    if (r.streaming && (r.stages == 1) && (r.stages_section == 2) && r.daEnabled?.()) {
      r.daHillView?.(a, b)
    }
    bx = (b?._x + m?._x)
    by = (b?._y + m?._y)
    if ((bx < 21) && r.coRiverFresh?.(b)) {
      // The owner can reach water before the host sees the first wet
      // packet. Yield camera space inside the current pair of tiles,
      // never change the swimmer's actual position or reopen a column.
      gap = (21 - bx)
      if ((gap <= ((7 * r.daFlight) + 21)) && (((a?._x + 21) - b?._x) <= 568) && (Math.floor(((b?._x - 21) / 590)) == Math.floor((-m?._x / 590)))) {
        m._x += Math.min(gap, Math.max(7, (7 - bx)))
        put(r.front, "_x", m?._x)
        r.freezeX = m?._x
        bx = (b?._x + m?._x)
      }
    }
    if ((a?._x > last) && ((a?._x - b?._x) > pair.dx)) {
      a._x = Math.max(last, (b?._x + pair.dx))
      r.clamps += 1
    }
    if ((a?._x < last) && ((b?._x - a?._x) > pair.dx)) {
      a._x = Math.min(last, (b?._x - pair.dx))
      r.clamps += 1
    }
    if ((b?.daRiverPin == (r.clock - 1)) && r.coRiverFresh?.(b)) {
      r.pinDirection = -2
      r.pinned = true
      r.pins += 1
    }
    d = r.pinDirection
    blocking = (((d == 1) && ((a?.keys & 2) != 0) && (b?._x <= (b?.lastPin + 2))) || ((d == -1) && ((a?.keys & 1) != 0) && (b?._x >= (b?.lastPin - 2))))
    if (r.pinned && (blocking || (Math.abs(d) == 2))) {
      if ((d == -2) && r.streaming && r.coStairRoom?.()) {
        floor = r.coStairBase?.(b)
        // A long ascent can keep draw_map pinned even as both
        // characters make progress. Only count time without a new
        // higher foothold. Jumping in place must not reset the clock.
        if ((b?.stuck == 0) || (b?.daBestY == null) || (floor < (b?.daBestY - 12))) {
          b.daBestY = floor
          b.stuck = 0
        }
      }
      b.stuck += 1
    } else {
      b.stuck = 0
      b.daBankUsed = null
    }
    // Horizontal progress already broke the pin. A separate crossing
    // can count once on the next pin. Bouncing in place cannot renew it.
    if ((b?.stuck > 0) && r.coRiverValid?.(b, b?.daBankLift)) {
      used = b?.daBankUsed
      if ((used == null) || (used?.epoch != r.epoch) || (used?.life != b?.deaths) || (used?.reset != r.daReset)) {
        b.daBankUsed = b?.daBankLift
        b.stuck = 0
      }
    }
    b.lastPin = b?._x
    late = ((by > 380) && r.streaming && ((r.stages == 3) || r.coStairRoom?.()) && (b?.daVisibleUntil >= r.clock) && (m?._y > (b?.daViewY + 1)))
    if (late) {
      // Only move along a collision-free path. If a ceiling intervenes,
      // wait for fresh input instead of inventing a fall or a landing.
      moved = r.coSweep?.(b, Math.min(170, (by - 380)), -1, true)
      r.pushed += moved
      b.ay -= moved
      by -= moved
    }
    // The falling bridge scrolls down even while a jumping teammate is
    // descending. A delayed position that was in view may now appear above
    // the camera. Sweep this virtual edge without fabricating a landing.
    descending = ((by < 59) && r.streaming && (r.stages == 4) && (r.stages_section == 3) && (b?.daVisibleUntil >= r.clock) && (b?.daViewY > (m?._y + 1)))
    rising = ((by < 50) && r.streaming && r.coStairRoom?.() && (b?.daVisibleUntil >= r.clock) && (b?.daViewY > (m?._y + 1)))
    if (descending || rising) {
      moved = r.coSweep?.(b, Math.min(190, ((rising ? 50 : 59) - by)), 1, true)
      r.pushed += moved
      b.ay += moved
      by += moved
    }
    // Don't grant permanent immunity to a climber who remains outside
    // the shared view, for example if the other player never catches up.
    delayed = (((by < 0) && rising) || ((by > 404) && late && r.coStairRoom?.()))
    b.daOffStair = (delayed ? (r.daN?.(b?.daOffStair) + 1) : 0)
    // Bound the last-moment escape by the original counter. A sequence
    // of jumps cannot keep postponing rescue, and hard bounds stay active.
    // A recovery may be buffered just behind the final hurt pose.
    // Wait a single measured flight (4..16) for a fresh hurt swimmer.
    // A real recovery or jump supersedes this short wait, never the cap.
    if ((b?.stuck == 88) && r.coRiverFresh?.(b) && !b?.daRiver?.can && (b?.daRiver?.until >= (r.clock + 21)) && !r.coRiverValid?.(b, b?.daRiverExit)) {
      rows = b?.daRiver
      b.daRiverExit = {"life": rows?.life, "reset": rows?.reset, "epoch": rows?.epoch, "until": ((r.clock + Math.max(4, r.daFlight)) - 1)}
    }
    wedged = ((b?.stuck >= 88) && ((b?.stuck >= 112) || !r.coRiverValid?.(b, b?.daRiverExit)))
    pit = ((r.stages == 3) && (r.stages_section == 1) && r.streaming && r.daEnabled?.() && r.coPitFalling?.(b, by))
    if ((r.stages == 4) && (r.stages_section == 1) && r.streaming && r.daEnabled?.() && r.coValleyTakeoff?.(b, by)) {
      late = true
    }
    if ((r.stages == 3) && (r.stages_section == 16) && r.streaming && r.daEnabled?.() && r.coRailFall?.(b, by)) {
      return
    }
    if (wedged || (b?.daOffStair >= 88) || (bx < -4) || (bx > 594) || ((by < 0) && !descending && !rising) || ((by > 404) && !late && !pit)) {
      // A re-used footprint up on the same ledge would immediately
      // pin both players again. Use the leader's already clear path.
      if ((b?.stuck >= 88) && ((a?._y - b?._y) >= 232) && r.coShaftDrop?.()) {
        if (r.coBridgeReturn?.(b, a)) {
          r.coResetFeet?.(b)
          b.stuck = 0
          b.guard = 35
          b.unbreak = true
          r.rescues += 1
          if (r.daEnabled?.()) {
            r.daReset += 1
            r.daRescueAt = r.clock
          }
          return
        }
      }
      if (!r.coRescue?.(b, a)) {
        b.stuck = 86
      }
    }
  }

  function coRestrict(where, dx, x, dy, y) {
    let rule
    rule = {"where": where, "dx": dx, "x": x, "dy": dy, "y": y, "epoch": r.epoch}
    where.coRule = rule
    r.walls?.push?.(rule)
  }

  function coClearRestrict(where) {
    where.coRule = null
  }

  // Four authored first-chapter gunports open to the left. The stock
  // horizontal test samples the head and shin but not the torso. A short
  // hop can slide between these samples into a 34px opening, then prevent
  // both movement directions and the jump. Coordinates are tile-local.
  function coGunport(p) {
    let m, name, tile, f, edge, floor, steps, g, x, y, exitX, i, sx, sy
    m = r.main
    for (name of names(m?.bg)) {
      tile = m?.bg?.[name]
      f = tile?._currentframe
      if (f == 5) {
        edge = (tile?._x + 250.95)
        floor = (tile?._y + 289.65)
      } else {
        if (f == 12) {
          edge = (tile?._x + 319.95)
          floor = (tile?._y + 342.5)
        } else {
          if (f == 15) {
            edge = (tile?._x + 274)
            floor = (tile?._y + 332.4)
          } else {
            if (f == 26) {
              edge = (tile?._x + 191)
              floor = (tile?._y + 322.65)
            } else {
              continue
            }
          }
        }
      }
      // A croucher can step UP onto the lip from as much as 15px
      // below the sill. Keep limiting entry on the descent outside it.
      if ((p?._x < (edge - 12)) || (p?._x > (edge + 75)) || (p?._y < (floor - 35)) || (p?._y > (floor + 16))) {
        continue
      }
      // Keep the stock arc (including the earlier entry of the faster
      // second player) if its remaining ascent clears the roof.
      if ((p?.states == "jump") && (p?.yspeed < 0)) {
        steps = Math.floor((-p?.yspeed / 0.85))
        if (((p?._y + (steps * p?.yspeed)) + ((0.425 * steps) * (steps + 1))) <= (floor - 68)) {
          return
        }
      }
      g = tile?.g
      x = ((edge + 2) + m?._x)
      y = (floor + m?._y)
      if ((g == null) || (r.get_ground_hit?.(g, x, (y - 48), false) != 1) || (r.get_ground_hit?.(g, x, (y - 17), false) != 0) || (r.get_ground_hit?.(g, x, (y + 4), false) != 1)) {
        continue
      }
      // player_max_x belongs to this step only. Never widen an existing
      // fence or block the player's vertical motion or retreat.
      if ((r.player_max_x == undefined) || (r.player_max_x > edge)) {
        r.player_max_x = edge
      }
      // A hit can interrupt a previously legal climb. A standing or
      // crouching head already embedded in the ceiling cannot fit
      // through this aperture. Leave all airborne motion alone.
      if ((p?._x < edge) || (p?.states == "jump") || !p?.stand_hit_head || (p?._y < (floor - 4)) || (p?._y > (floor + 4)) || p?.caught || p?.in_water) {
        return
      }
      if (r.get_ground_hit?.(g, (p?._x + m?._x), (y - 47), false) != 1) {
        return
      }
      exitX = (Math.floor(edge) - 1)
      i = p?._x
      while (i > exitX) {
        if (r.get_ground_hit?.(g, (i + m?._x), (y - 17), false) != 0) {
          return
        }
        i -= 2
      }
      // A moving mask may occupy the very first pixel outside. Check
      // further along the same clear path, never through a terrain wall.
      sx = (exitX + m?._x)
      sy = (p?._y + m?._y)
      // A scripted gate can be tighter than the opening (tile 15).
      // Continue left until the position also lies INSIDE that gate.
      while ((sx >= 21) && (sx <= 575) && (sx >= ((exitX + m?._x) - 36))) {
        if ((r.coProbe?.(sx, (sy - 43), false) != 0) || (r.coProbe?.(sx, (sy - 16), false) != 0) || (r.coProbe?.(sx, (sy - 3), false) != 0)) {
          return
        }
        if (r.coLegal?.(sx) && r.coFree?.(sx, sy)) {
          p._x = (sx - m?._x)
          return
        }
        sx -= 2
      }
      return
    }
  }

  function coStep(p) {
    let mn, mx, py, stairLock, i, w, left, right, line, hatch
    mn = r.player_min_x
    mx = r.player_max_x
    py = (p?._y + r.main?._y)
    stairLock = false
    i = 0
    while (i < r.walls?.length) {
      w = r.walls?.[i]
      if ((w?.epoch == r.epoch) && (w?.where?.coRule == w)) {
        if ((w?.dy == -2) && (w?.y == 59) && (r.stages == 4)) {
          stairLock = true
        }
        if (((w?.dy == -2) && (py <= w?.y)) || ((w?.dy == 2) && (py >= w?.y))) {
          if ((w?.dx == 1) && ((r.player_max_x == undefined) || (r.player_max_x > w?.x))) {
            r.player_max_x = w?.x
          }
          if ((w?.dx == -1) && ((r.player_min_x == undefined) || (r.player_min_x < w?.x))) {
            r.player_min_x = w?.x
          }
        }
      }
      i += 1
    }
    // The ceiling over the lower gallery starts exactly at x = 2360.
    // Shooting the truck early opens the camera while a player can still be
    // above its collision mask. Keep that player in the shaft until below it.
    if ((r.stages == 3) && (r.stages_section == 9) && (r.stages_part >= 8) && (p?._x <= 2360) && (p?._y < 1810)) {
      if ((r.player_max_x == undefined) || (r.player_max_x > 2346)) {
        r.player_max_x = 2346
      }
    }
    if (p?._slot == 2) {
      left = (21 - r.main?._x)
      right = (575 - r.main?._x)
      if ((r.player_min_x == undefined) || (r.player_min_x < left)) {
        r.player_min_x = left
      }
      if ((r.player_max_x == undefined) || (r.player_max_x > right)) {
        r.player_max_x = right
      }
    }
    if ((r.stages == 1) && (r.stages_section <= 2) && p?.live) {
      r.coGunport?.(p)
    }
    // In 4-3 a shove can have crossed the bridge fence *before* the
    // authored fight switches on its min/max. Walk the body back inside
    // using the same two-pixel sweeps as the camera. Never cross a wall.
    if ((r.stages == 4) && (r.stages_section == 3) && (mn == 2410) && (mx == 2870) && p?.live) {
      if (p?._x > mx) {
        r.coSweep?.(p, ((p?._x - mx) + 1), -1, false)
      }
      if (p?._x < mn) {
        r.coSweep?.(p, ((mn - p?._x) + 1), 1, false)
      }
    }
    const limits=bounds(r,p._slot)
    if(limits)[r.player_min_x,r.player_max_x]=limits
    move(r,p)
    if((r.stages===4 && r.stages_section===24)||p.pilotPad)moveDeck(r,p)
    // The exits in 2-4 and 2-5 are open floor hatches. Stock only checks
    // 1P for the transition. Let 2P wait at the mouth instead of dying below
    // the camera if they get there first. Never apply this to pits or acids.
    if ((p?._slot == 2) && p?.live && (r.stages == 2) && ((r.stages_section == 4) || (r.stages_section == 5))) {
      line = 0
      if (r.daLocal) {
        line = r.daHatch
      } else {
        if (!r.next_scence_blocked && (r.main?._x == (0 - r?.[("stg_width_2_" + r.stages_section)]))) {
          hatch = r?.[("stg_end_2_" + r.stages_section)]
          line = hatch?.[2]
        }
      }
      if ((line > 0) && ((p?._y + r.main?._y) >= (line - 3))) {
        p._y = ((line - 4) - r.main?._y)
        p.yspeed = 0
        if (p?.states == "jump") {
          r.coResetFeet?.(p)
        }
      }
    }
    // At an uncleared stair landing the original restricts lateral walking
    // above y=59 but lets a jump lift either actor wholly outside the view.
    // The limit belongs only to the active stair rule, never to an open exit.
    if (stairLock && p?.live && ((p?._y + r.main?._y) < 50)) {
      p._y = (50 - r.main?._y)
      if (p?.yspeed < 0) {
        p.yspeed = 0
      }
    }
    r.player_min_x = mn
    r.player_max_x = mx
  }

  function coAdvance() {
    if ((r.main?.player?.live || r.main?.coopPlayer?.live) && (r.ending == 0) && !r.exiting) {
      r.exiting = true
      r.coFade = 7
    }
  }

  function coArrange(p) {
    p.epoch = r.epoch
    p.injure = false
    p.unbreak = false
    p.in_water = false
    p.inwater_lostHP = undefined
    p.inwater_count = undefined
    p.yspeed = 0
    p.xspeed = 0
    p.enemy_xspeed = 0
    p.guard = 0
    p.caught = false
    p.stuck = 0
    put(p?.ctx, "can", p?.live)
    p._visible = p?.live
    p._alpha = 100
    p.safeX = p?._x
    p.safeY = p?._y
    p.safeStep = r.clock
    p.good = false
    p.states = "stand"
    p?.jumper?.removeMovieClip?.()
    p?.driver?.removeMovieClip?.()
    p?.unbreaker?.removeMovieClip?.()
    remove(p, "onEnterFrame")
    r.coCancel?.(p)
    p?.gotoAndStop?.("man")
    r.coResetFeet?.(p)
    p?.up?.stop?.()
    p?.up?.r_arm?.gotoAndStop?.(p?.gun_array?.[p?.gun_point])
  }

  function coTransition() {
    let m, a, b, leftward
    r.exiting = false
    if ((r.stages_section >= r.ends?.[r.stages]) && (r.specific_stage == undefined)) {
      r.coFinish?.(1)
      return
    }
    r.active_map_drawer = "main.player"
    r.active_object_speed = 0
    r.flying = null
    r.helicopter = null
    r.flightStage = null
    r.flightSpeed = undefined
    r.bossRef = null
    r.arrowRef = null
    r.arrowPair = null
    if (r.daEnabled?.()) {
      r.daFxLayer?.removeMovieClip?.()
      r.daGuards = {}
      r.daQueued = {}
      r.daTargets = {}
      r.daFx = {}
    }
    r.epoch += 1
    r.walls = []
    r.next_scene?.()
    m = r.main
    a = m?.player
    b = m?.coopPlayer
    leftward = (r?.[((("stg_direct_" + r.stages) + "_") + r.stages_section)] == -1)
    b._x = Math.max(22, Math.min(568, (a?._x + (leftward ? 22 : -22))))
    if ((r.stages == 3) && (a?._x < 44)) {
      b._x = (a?._x + 26)
    }
    if ((r.stages == 4) && (r.stages_section == 3) && (b?._x < 85)) {
      b._x = (a?._x + 22)
    }
    if ((r.stages == 4) && (r.stages_section == 19) && (b?._x < 50)) {
      b._x = (a?._x + 22)
    }
    if ((r.stages == 4) && (r.stages_section == 8) && (b?._x < 135)) {
      b._x = 135
    }
    b._y = a?._y
    r.coArrange?.(a)
    r.coArrange?.(b)
    m?.effects?.swapDepths?.(m?.getNextHighestDepth?.())
    put(r.front, "_x", m?._x)
    put(r.front, "_y", m?._y)
    r.coLoad?.(a)
    if (r.active_map_drawer == undefined) {
      r.active_map_drawer = "main.player"
    }
    r.coRetarget?.()
    r.crossings += 1
  }

  // All four final boss timelines call this same stock function after their
  // defeat animation. Keep the player's original save/achievement branch isolated.
  function coMission(unlocked) {
    r.boss_killed = true
    r.coFinish?.(1)
  }

  // stage3_bg frame 109. Both players begin translating with the train as
  // soon as either lands, including a jumper still 200 pixels above the roof.
  // No relative catch-up can be counted after that first contact. Align the
  // approaching train once while it is still below the viewport.
  function coRailSpot(p, deck, approach) {
    let x, direction, steps
    if (!p?.live) {
      return -1000
    }
    x = (p?._x + r.main?._x)
    direction = (((p?.keys & 2) ? 1 : 0) - ((p?.keys & 1) ? 1 : 0))
    steps = Math.max(0, Math.ceil(((deck - approach) / 15)))
    return Math.max(14, Math.min(580, (x + ((direction * p?.speed) * steps))))
  }

  function coRailReach(p, ticks) {
    let x
    if (!p?.live) {
      return -1000
    }
    x = (p?._x + r.main?._x)
    // The furthest reachable point before the first contact. Allow
    // two extra steps plus recoil but do not target the far right edge
    // when both players are still on the left side of the shaft.
    return Math.min(580, ((x + (p?.speed * (ticks + 2))) + 12))
  }

  function coRailEntry(a, b, ob) {
    let y, by, floor, hold, ticks, mx, reach, start, deck, gap, first, second, ax, bx, best, margin, shift, room
    if (!a?.live && !b?.live) {
      return ob?._x
    }
    y = (a?.live ? a?._y : b?._y)
    by = b?._y
    if (b?.live) {
      // When a is still near the top, coBridgeEdge can hold b
      // against the lower edge until the camera pans. Gravity
      // restarts at zero there. The first 16 accelerated steps
      // cover about 125 px less than a terminal-speed descent.
      floor = (382 - r.main?._y)
      hold = Math.max(0, Math.ceil((((190 - a?._y) - r.main?._y) / 15)))
      if (a?.live && (hold > 0) && ((b?._y + (hold * 15)) > floor)) {
        by = ((floor - (hold * 15)) - 125)
      }
      y = Math.max(y, by)
    }
    // Highest deck is 176 above the pivot, gravity is capped at 15 per
    // tick and train speed is 10. Its front mask ends at +190. Leave
    // room for one update and the edges of both actors at max separation.
    ticks = Math.max(0, (Math.floor((((ob?._y - 176) - y) / 15)) - 1))
    mx = r.main?._x
    reach = Math.max(r.coRailReach?.(a, ticks), r.coRailReach?.(b, ticks))
    // Keep the leading edge at the edge of the screen after the
    // hand-off. Otherwise a runner can outpace the front car when
    // both players started on the left and held right throughout.
    reach = Math.max(520, reach)
    start = Math.max(ob?._x, (((reach - mx) - (10 * ticks)) - 156))
    // The gap between the two real roof masks is near x=-342. Once
    // the lead jumper touches down that gap stays fixed on screen.
    // Try a few earlier entries, keeping the back of the train in view
    // and the gap clear of both projected landing positions.
    deck = (ob?._y - 151)
    gap = (((start + mx) + (10 * Math.ceil(((deck - y) / 15)))) - 342)
    first = r.coRailSpot?.(a, deck, a?._y)
    second = r.coRailSpot?.(b, deck, by)
    // Walking in short bursts can cancel almost all of the movement
    // projected from a single key sample. Check that case as well.
    ax = (a?.live ? (a?._x + mx) : -1000)
    bx = (b?.live ? (b?._x + mx) : -1000)
    best = 0
    margin = 0
    shift = 0
    while ((shift <= 128) && (margin < 64)) {
      room = Math.min(Math.abs(((first - gap) - shift)), Math.abs(((second - gap) - shift)))
      room = Math.min(room, Math.min(Math.abs(((ax - gap) - shift)), Math.abs(((bx - gap) - shift))))
      if (room > margin) {
        margin = room
        best = shift
      }
      shift += 8
    }
    return (start + best)
  }

  // A moving stage is still a stock enemy, with its own per-frame callbacks.
  // Transport stays active as long as there is one surviving rider.
  function coVehicle(ob, dx, dy) {
    let m
    if ((ob?.linkId == 6343) && !ob?.approachSet && (r.stages == 3) && (r.stages_section == 16) && (r.stg_direct_3_16 == 2)) {
      ob.approachSet = true
      // Adjust the initial approach only while completely below the view.
      // Keep the original speed, contact masks, startAction and camera.
      m = r.main
      if (((ob?._y + m?._y) > 620) && (ob?.startAction != null)) {
        ob._x = r.coRailEntry?.(m?.player, m?.coopPlayer, ob)
      }
    }
    if ((ob == r.active_map_drawer) && !r.main?.player?.live && !r.main?.coopPlayer?.live) {
      ob.moved_xspeed2 = 0
      ob.moved_yspeed2 = 0
      r.active_object_speed = 0
      return ob?.hit_ground
    }
    return r.baseVehicle?.apply?.(r, arguments)
  }

  // 4-8 starts when either actor touches the helicopter. It only has a 60px cabin
  // and translates itself directly, bypassing enemy_move and all carrier hooks.
  function coBoard(p, craft) {
    r.coResetFeet?.(p)
    p._x = (craft?._x + ((p?._slot == 1) ? 10 : -10))
    p._y = (craft?._y - 45)
    p.xspeed = 0
    p.yspeed = 0
    p.safeX = p?._x
    p.safeY = p?._y
    p.safeStep = r.clock
    p.good = true
    p.stuck = 0
    p.in_water = false
  }

  function coHeliStep() {
    let oldX, oldY
    if ((r.main?.player?.live||r.main?.coopPlayer?.live) && !r.game_paused) {
      oldX = this._x
      oldY = this._y
      this.stockLift?.apply?.(this, [])
      if (r.daEnabled?.() && (r.flying == this)) {
        r.daTranslate?.((this._x - oldX), (this._y - oldY))
        if (r.main?.coopPlayer?.live) {
          put(r.main?.coopPlayer, "_x", r.main?.coopPlayer?._x + (this._x - oldX))
          put(r.main?.coopPlayer, "_y", r.main?.coopPlayer?._y + (this._y - oldY))
        }
      }
    }
  }

  function coFlyTogether(a, b) {
    let h
    h = r.helicopter
    if ((h == null) || (h?._parent == null) || (h?.cantRemoveByFar != true) || (h?.onEnterFrame == null)) {
      return
    }
    if (r.flying != h) {
      r.flying = h
      if (r.daEnabled?.()) {
        r.daJourneyStart?.()
      }
      h.stockLift = h?.onEnterFrame
      h.onEnterFrame = r.coHeliStep
      if (a?.live) {
        r.coBoard?.(a, h)
      }
      if (b?.live) {
        r.coBoard?.(b, h)
      }
    }
    if (a?.live && (a?._y > (h?._y - 22))) {
      r.coBoard?.(a, h)
    }
    if (b?.live && (b?._y > (h?._y - 22))) {
      r.coBoard?.(b, h)
    }
  }

  function coFlightSeat(p,other) {
    seat(r,p,other)
  }
  function coFlightFrame() {
    flightFrame(r,this)
  }

  function coFlightBind(c) {
    if ((c != null) && (c?._parent != null) && (c?.onEnterFrame != null) && (c?.onEnterFrame != r.coFlightFrame)) {
      c.flightOriginal = c?.onEnterFrame
      c.onEnterFrame = r.coFlightFrame
    }
  }

  function coFlightStage(a, b) {
    let focus, deck
    focus = r.active_map_drawer
    if ((kind(focus) == "movieclip") && (focus?.linkLabel == "变形平台") && (r.flightStage == null)) {
      launch(r,focus,a,b)
    }
    deck = r.flightStage
    if (deck == null) {
      return
    }
    crewHandoff(r)
    r.coFlightBind?.(deck)
    r.coFlightBind?.(r.bossRef)
    if (!a?.live && !b?.live) {
      if (r.flightSpeed == undefined) {
        r.flightSpeed = r.active_object_speed
      }
      r.active_object_speed = 0
    } else {
      if (r.flightSpeed != undefined) {
        r.active_object_speed = r.flightSpeed
        r.flightSpeed = undefined
      }
    }
    if (deck == focus && !deck.transfer) {
      if (a?.live && (a?._y > (deck?._y + 62))) {
        r.coFlightSeat?.(a, b)
      }
      if (b?.live && (b?._y > (deck?._y + 62))) {
        r.coFlightSeat?.(b, a)
      }
    }
  }

  // The stock timber steps at stage3_bg frames 52, 63 and 96 can be
  // triggered by either set of feet. A vertical scroll then stops following
  // the horizontal axis. Finish the pan if 2P reached the switch early, using
  // only 1P's actual position, the stock width of one tile and the wall sweep.
  function coShaftPan(a) {
    let n, m, column, dest, before
    n = r.stages_section
    if ((n != 8) && (n != 9) && (n != 15)) {
      return
    }
    if (Math.abs(r?.[("stg_direct_3_" + n)]) != 2) {
      return
    }
    m = r.main
    column = ((n == 8) ? 2 : ((n == 9) ? 3 : 1))
    dest = Math.max((0 - (590 * column)), (217 - a?._x))
    if (m?._x > dest) {
      before = m?._x
      m._x = Math.max(dest, (before - 10))
      r.coPan?.(before, m?._y, 1)
      put(r.front, "_x", m?._x)
    }
  }

  Object.assign(r, {
    coProbe, coFree, coLegal, coSafe, coMark, coResetFeet,
    coLanding, coBridgeFall, coShaftDrop, coShaftPair, coBridgeEdge, coBridgeReturn,
    coClimbShelf, coRestoreCar, coRescue, coSweep, coMove, coMoveX,
    coMoveY, coPitHold, coPan, coCarrier, coFrozenSample, coFrozenStall,
    coFrozenFloor, coStairRoom, coStairBase, coStairMark, coStairLimit, coStairStop,
    coClimbShift, coStairView, coRiverValid, coRiverFresh, coRiverView, coPitFalling,
    coRailFall, coValleyTakeoff, coClamp, coRestrict, coClearRestrict, coGunport,
    coStep, coAdvance, coArrange, coTransition, coMission, coRailSpot,
    coRailReach, coRailEntry, coVehicle, coBoard, coHeliStep, coFlyTogether,
    coFlightSeat, coFlightFrame, coFlightBind, coFlightStage, coShaftPan,
  })
}
