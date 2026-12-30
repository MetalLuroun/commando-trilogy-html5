export default function install({r, Math, int, kind, remove, names, put}) {

  // Keep a short history independent of the lifetime of the native projectile.
  // A projectile stopped by the first player's shape cannot travel through it.
  function daGuard(shot) {
    let id, g, d
    id = shot?.instanceId
    g = r.daGuards?.[id]
    if (g == null) {
      g = {"id": id, "clip": shot, "power": r.daN?.(shot?.power), "used": false, "waiting": false, "x": shot?._x, "y": shot?._y, "start": r.clock}
      g.sound = shot?.coImpactSound
      if (r.daRideEpoch == r.epoch) {
        g.travelX = r.daTravelX
        g.travelY = r.daTravelY
      }
      if ((r.stages == 3) && (r.stages_section == 16)) {
        d = r.active_map_drawer
        if ((d?.linkId == 6343) && d?.just_move_targeter && (d?.instanceId > 0)) {
          g.railId = d?.instanceId
          g.railStartX = d?._x
        }
      }
      put(r.daGuards, id, g)
    }
    g.step = r.clock
    return g
  }

  // An observed age is the whole path, from host snapshot to guest
  // simulation and back. Preserve a short, decaying high-water mark across
  // a section boundary. Salient jitter must not be erased by a newer pose
  // from the same network batch. Camera/movement use their own estimate.
  function daRecentFlight() {
    if ((r.daPeakAt == null) || (r.daPeakAt > r.clock)) {
      return 0
    }
    return Math.max(0, (r.daPeak - ((r.clock - r.daPeakAt) / 8)))
  }

  function daWaitForHit() {
    let usual
    usual = Math.min(18, Math.max(7, (Math.ceil((r.daFlight * 1.35)) + 4)))
    return Math.min(24, Math.max(usual, (Math.ceil(r.daRecentFlight?.()) + 4)))
  }

  function daStopAtOne(shot, p) {
    let m, b, g, x, y, margin, left, right, possible, passenger
    m = r.main
    b = m?.coopPlayer
    if (!(shot?.instanceId > 0)) {
      return false
    }
    g = r.daGuard?.(shot)
    if (g?.waiting || g?.used) {
      return true
    }
    // No wait if 2P cannot be on this shot's earlier trajectory, including
    // a margin for motion while a report travels and a full hero height.
    x = shot?.daEndX
    y = shot?.daEndY
    if ((r.daRideEpoch == r.epoch) && (g?.travelX != null)) {
      // Represent both ends in the same carrier position. The request
      // can be delivered after a missing snapshot, without a prior tip.
      g.x += (r.daTravelX - g?.travelX)
      g.y += (r.daTravelY - g?.travelY)
      g.travelX = r.daTravelX
      g.travelY = r.daTravelY
    }
    margin = (44 + Math.min(110, (7 * r.daFlight)))
    left = (Math.min(g?.x, x) - margin)
    right = (Math.max(g?.x, x) + margin)
    possible = ((b?._x >= left) && (b?._x <= right))
    if (!possible && (r.stages == 3) && (r.stages_section == 16)) {
      // A pre-boarding report can still be in flight. Either estimate
      // can justify waiting for the owner. Neither can award a hit.
      passenger = r.coPassengerX?.(b)
      possible = ((passenger != null) && (passenger >= left) && (passenger <= right))
    }
    if (!b?.live || !possible || (b?._y < (Math.min(g?.y, y) - margin)) || (b?._y > ((Math.max(g?.y, y) + margin) + 94))) {
      g.used = true
      return false
    }
    g.waiting = true
    g.aLife = p?.deaths
    g.bLife = b?.deaths
    g.xx = x
    g.yy = y
    g.t = r.clock
    g.deadline = (g?.t + r.daWaitForHit?.())
    put(r.daQueued, g?.id, g)
    r.daWaitCount += 1
    return true
  }

  function daPayOne(g) {
    let p
    if (g?.used || !g?.waiting) {
      return false
    }
    g.waiting = false
    g.used = true
    remove(r.daQueued, g?.id)
    p = r.main?.player
    if (p?.live && (p?.deaths == g?.aLife)) {
      r.daP1 += 1
      r.coDamage?.(p, "shoot", g?.power)
    }
    return true
  }

  function daPending() {
    let k, g, b, same, delayed
    for (k of names(r.daQueued)) {
      g = r.daQueued?.[k]
      if (!g?.used && (r.clock >= g?.deadline)) {
        // A burst may only become measurable after the shot. The
        // deadline is always anchored to the original 1P crossing.
        g.deadline = (g?.t + r.daWaitForHit?.())
        if (r.clock >= g?.deadline) {
          b = r.main?.coopPlayer
          same = (b?.live && (b?.deaths == g?.bLife) && (r.daReplyLife == g?.bLife))
          // Only allow an extra step while fresh inputs still
          // describe the world before the stop. Never renew the
          // hard cap, or wait for a missing or disconnected peer.
          delayed = (same && (r.daReplyTick < g?.t) && ((r.clock - r.daReplyWhen) <= 8) && ((r.clock - g?.t) < 36))
          if (!delayed) {
            r.daTimeouts += 1
            r.daPayOne?.(g)
          }
        }
      }
    }
  }

  function daEnds(out) {
    let k, g, dx, dy, fromX, d, stop, birth, startX
    for (k of names(r.daQueued)) {
      g = r.daQueued?.[k]
      if (g?.waiting && !g?.used) {
        dx = 0
        dy = 0
        if ((r.daRideEpoch == r.epoch) && (g?.travelX != null)) {
          dx = (r.daTravelX - g?.travelX)
          dy = (r.daTravelY - g?.travelY)
        }
        fromX = g?.x
        if (g?.railId > 0) {
          // The train carries everyone horizontally, including a
          // jumper. The terminal may be the first sample of the
          // bullet. Move both its birth and its first 1P contact
          // into today's train frame. Never extend the shot past 1P.
          d = r.daTargets?.[g?.railId]
          if ((d?.linkId == 6343) && (d?.instanceId == g?.railId)) {
            stop = r.daHistoryAt?.(d, g?.t)
            if ((stop != null) && stop?.[4] && (d?.daEndTick >= g?.t)) {
              birth = r.daHistoryAt?.(d, g?.start)
              startX = (((birth != null) && birth?.[4]) ? birth?.[1] : g?.railStartX)
              fromX += (stop?.[1] - startX)
              dx = (d?.daEndX - stop?.[1])
            }
          }
        }
        out?.push?.([g?.id, 64, Math.round(((fromX + dx) * 10)), Math.round(((g?.y + dy) * 10)), Math.round(((g?.xx + dx) * 10)), Math.round(((g?.yy + dy) * 10)), g?.t]?.join?.(","))
      }
    }
  }

  // Only a spent, authorized enemy shot may draw one visual. The original
  // bullet's "hit" frame contains an eleven-frame, self-removing animation.
  // This clip has no projectile driver, target, damage, or collision callback.
  function daImpact(p, g, point) {
    let x, y, layer, depth, fx
    x = p?._x
    y = (p?._y - 32)
    if ((point >= 1) && (point <= 8064)) {
      x += (int(((point - 1) / 128)) - 31)
      y = ((p?._y + ((point - 1) % 128)) - 107)
    }
    layer = r.main?.effects
    depth = layer?.getNextHighestDepth?.()
    fx = layer?.attachMovie?.("敌人_枪械子弹", ("impactB" + depth), depth, {"_x": x, "_y": y})
    fx?.gotoAndStop?.("hit")
    if ((g?.sound != null) && (r.links?.[g?.sound] > 0)) {
      r.play_soundAction?.(g?.sound, false)
    }
  }

  function daPayShot(u, p, kind) {
    let id, g, stopped, oldHP
    id = int(u?.[2])
    g = r.daGuards?.[id]
    if ((g == null) || g?.used || ((r.clock - g?.step) > 60) || (int(u?.[7]) < (g?.start - 1))) {
      return false
    }
    if (kind == 6) {
      if (!g?.waiting || (int(u?.[7]) < g?.t)) {
        return false
      }
      return r.daPayOne?.(g)
    }
    if (!p?.live || (int(u?.[6]) != p?.deaths) || (g?.waiting && (g?.bLife != p?.deaths))) {
      return false
    }
    // A terminal at 1P has already played the stock collision once.
    stopped = g?.waiting
    if (g?.waiting) {
      r.daP2 += 1
      remove(r.daQueued, id)
    }
    g.used = true
    g.waiting = false
    if (g?.clip?.instanceId == id) {
      g?.clip?.removeMovieClip?.()
    }
    // The shot is spent even when the first body was invulnerable.
    if ((p?.guard == 0) && !p?.unbreak && !p?.injure && !r.game_god) {
      r.daHurts += 1
      oldHP = p?.ctx?.hp
      r.coDamage?.(p, "shoot", g?.power)
      if ((p?.ctx?.hp < oldHP) && !stopped) {
        r.daImpact?.(p, g, int(u?.[8]))
      }
    }
    return true
  }

  Object.assign(r, {
    daGuard, daRecentFlight, daWaitForHit, daStopAtOne, daPayOne, daPending,
    daEnds, daImpact, daPayShot,
  })
}
