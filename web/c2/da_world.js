export default function install({r, Math, MovieClip, int, kind, remove, names, put}) {

  // Authoritative world registration. IDs are stamped on attach/duplicate.
  // Other clients cannot address a MovieClip by script name or property path.
  function daWorldBoot() {
    r.main?.coopPlayer?.jumper?.removeMovieClip?.()
    r.main?.coopPlayer?.driver?.removeMovieClip?.()
    r.daGuards = {}
    r.daTargets = {}
    r.daFx = {}
    r.daFxFrame = 0
    r.daRejections = [0, 0, 0, 0, 0, 0, 0, 0]
    r.daQueued = {}
    r.daSeats = 0
    r.daRides = 0
    r.daEdges = 0
    r.daBlocked = 0
    r.daScrollSum = 0
    r.daScrollTick = -1
    r.daScrollFrame = []
    r.daScrollX = 0
    r.daScrollY = 0
    r.daFxWhen = -1
    r.daFxGrace = 0
    r.daFlight = 5
    r.daCameras = []
    put(r.main?.coopPlayer, "daVisibleUntil", 0)
    put(r.main?.coopPlayer, "daOffStair", 0)
    r.daWaitCount = 0
    r.daP1 = 0
    r.daP2 = 0
    r.daTimeouts = 0
    r.daSurvived = 0
    r.daFxLayer?.removeMovieClip?.()
    r.daFxLayer = r.main?.createEmptyMovieClip?.("guestFx", r.main?.getNextHighestDepth?.())
    r.daResolved = {}
    r.daNextBudget = 0
  }

  // An interceptable rocket's native death callback stops flight but can
  // leave its explosion on the enemy layer with live still true. Enemy HP
  // alone is not a reliable indicator for scenery, multipart bosses or a
  // boulder that still has its native bounce. Test the precise AVM1 value.
  function daSpentTarget(e) {
    if (!e?.isBullet) {
      return false
    }
    if ((e?.coBridge != null) && (e?.realFrame != null) && (e?.onEnterFrame != r.coEnemyFrame)) {
      return true
    }
    return (!e?.bounce && (e?.blood != null) && (e?.blood <= 0))
  }

  function daRecord(entity, layer, out) {
    let id, sx, missile, g, total, j, piece, flags, allowed, depth, value
    id = entity?.instanceId
    if (!(id > 0) || (entity?._parent != layer) || !entity?._visible || (entity?._alpha <= 0)) {
      return
    }
    sx = (entity?._x + r.main?._x)
    if ((sx < -500) || (sx > 1090)) {
      return
    }
    if ((layer == r.main?.enemies) && entity?.isBullet && r.daSpentTarget?.(entity)) {
      // Keep its visible explosion, clear prior contact/target flags on
      // the passive clip and preserve the UID for rejecting late claims.
      put(r.daTargets, id, entity)
      out?.push?.([id, 2, 0, 0]?.join?.(","))
      return
    }
    missile = ((entity?.coBridge != null) && (entity?.realFrame != null) && (entity?.onEnterFrame == r.coEnemyFrame))
    if (!missile && (layer != r.main?.enemies)) {
      return
    }
    if (missile) {
      g = r.daGuard?.(entity)
      if (g?.used || g?.waiting) {
        return
      }
    }
    if (layer == r.main?.enemies) {
      put(r.daTargets, id, entity)
      // A delayed hit may cross the entire invulnerability interval. A
      // multipart boss can even reuse g1 for a different part in that time.
      if (entity?.no_damage || (entity?.live == false)) {
        entity.daProtectedThrough = r.clock
      }
      total = r.daN?.(entity?.enemy_parts)
      if ((entity?.daPreviousParts != null) && (entity?.daPreviousParts != total)) {
        entity.daProtectedThrough = (r.clock - 1)
      }
      entity.daPreviousParts = total
      if ((total > 0) && (entity?.linkId >= 7971) && (entity?.linkId <= 8158)) {
        j = 1
        while (j <= total) {
          piece = entity?.[("g" + j)]
          if (piece != null) {
            if ((piece?.daDamageSince == null) || piece?.no_damage || (piece?.live == false)) {
              piece.daDamageSince = r.clock
            }
          }
          j += 1
        }
      }
    }
    if ((entity?.linkId == 5296) && entity?.just_move_targeter && (r.active_map_drawer == entity)) {
      if (entity?.daStartTick == null) {
        entity.daStartTick = r.clock
      }
      entity.daEndTick = r.clock
      entity.daEndX = entity?._x
    }
    flags = (((((((missile ? 1 : 0) + (entity?.no_damage ? 2 : 0)) + (entity?.no_absorb ? 4 : 0)) + (entity?.no_score ? 8 : 0)) + (entity?.isEnemy ? 16 : 0)) + (entity?.live ? 32 : 0)) + ((r.daWalkableDeck?.(entity) && entity?.can_move_targeter && (!entity?.just_move_targeter || (entity?.linkId == 5296))) ? 128 : 0))
    // Native hit tests still collide with always_on surfaces during hurt.
    flags += ((entity?.always_on ? 256 : 0) + (512 * (r.daN?.(entity?.enemy_type) & 3)))
    out?.push?.([id, flags, r.daN?.(entity?.blood), r.daN?.(entity?.enemy_parts)]?.join?.(","))
    // A destroyed launcher is renamed g*_broken on the authoritative
    // timeline. The passive drawing still has a child with its old name.
    // Send the depths of actual live g1..g6, including the r1..r4 swap.
    if ((r.stages == 4) && (r.stages_section == 24) && (entity?.enemy_parts > 0) && ((entity?.linkId == 7971) || (entity?.linkId == 8021) || (entity?.linkId == 8069))) {
      allowed = [id, 71]
      j = 1
      while (j <= entity?.enemy_parts) {
        piece = entity?.[("g" + j)]
        depth = -1
        if ((kind(piece) == "movieclip") && (piece?._parent == entity) && (piece?.live != false) && !piece?.no_damage && (piece?.to_die != null)) {
          value = (16384 + piece?.getDepth?.())
          if ((value >= 0) && (value <= 16383)) {
            depth = value
          }
        }
        allowed?.push?.(depth)
        j += 1
      }
      out?.push?.(allowed?.join?.(","))
    }
    if ((entity?.linkId == 6042) && (r.stages == 2) && (r.stages_section == 6)) {
      out?.push?.([id, 67, r.daN?.(entity?.daRoll)]?.join?.(","))
    }
  }

  function daAlignEffects() {
    let old
    old = r.daScrollFrame?.[(r.daFxWhen % 70)]
    if ((old != null) && (old?.[0] == r.daFxWhen)) {
      put(r.daFxLayer, "_x", ((r.daScrollX - old?.[1]) / 10))
      put(r.daFxLayer, "_y", ((r.daScrollY - old?.[2]) / 10))
    } else {
      put(r.daFxLayer, "_x", 0)
      put(r.daFxLayer, "_y", 0)
    }
  }

  function daWorld() {
    let m, list, n, obj, j, shot, i, wall, hatch, direction, speed, k
    m = r.main
    list = []
    r.daTargets = {}
    // Apply the shared platform translation before any projectile tests.
    // The owner will still perform its independent step after all targets.
    if (r.stages == 4) {
      r.daSendTravel?.(list)
    }
    for (n of names(m?.enemies)) {
      obj = m?.enemies?.[n]
      if ((kind(obj) == "movieclip") && (obj?._name == n)) {
        r.daRecord?.(obj, m?.enemies, list)
      }
    }
    for (j of names(m?.effects)) {
      shot = m?.effects?.[j]
      if ((kind(shot) == "movieclip") && (shot?._name == j) && (shot?.coBridge != null)) {
        r.daRecord?.(shot, m?.effects, list)
      }
    }
    i = 0
    while (i < r.walls?.length) {
      wall = r.walls?.[i]
      if ((wall?.epoch == r.epoch) && (wall?.where?.coRule == wall)) {
        list?.push?.([(i + 1), 65, r.daN?.(wall?.dx), r.daN?.(wall?.x), r.daN?.(wall?.dy), r.daN?.(wall?.y)]?.join?.(","))
      }
      i += 1
    }
    if ((r.stages == 2) && ((r.stages_section == 4) || (r.stages_section == 5))) {
      if (!r.next_scence_blocked && (m?._x == (0 - r?.[("stg_width_2_" + r.stages_section)]))) {
        hatch = r?.[("stg_end_2_" + r.stages_section)]
        list?.push?.([1, 66, int(hatch?.[2])]?.join?.(","))
      }
    }
    // Native projectile steps add active_object_speed on the current
    // scroll axis. Accumulate once per simulation tick, even if a world
    // update gets skipped. Vehicle seats are transmitted independently.
    direction = r.daN?.(r?.[((("stg_direct_" + r.stages) + "_") + r.stages_section)])
    speed = r.daN?.(Math.round((10 * r.active_object_speed)))
    if (r.daScrollTick != r.clock) {
      if (r.daScrollDir != direction) {
        r.daScrollSum = 0
      }
      r.daScrollTick = r.clock
      r.daScrollDir = direction
      r.daScrollSum += speed
      if (Math.abs(direction) == 1) {
        r.daScrollX += speed
      }
      if (Math.abs(direction) == 2) {
        r.daScrollY += speed
      }
      put(r.daScrollFrame, (r.clock % 70), [r.clock, r.daScrollX, r.daScrollY])
    }
    // The host also sees the guest's bullets. Translate only their drawing,
    // even on ticks without a new packet. Do not replay damage or physics.
    r.daAlignEffects?.()
    list?.push?.([1, 68, direction, speed, r.daScrollSum]?.join?.(","))
    if (r.coStairRoom?.()) {
      list?.push?.([1, 72, r.daStairTop]?.join?.(","))
    }
    if (r.stages >= 3 || r.stages===2 && [6,7].includes(r.stages_section)) {
      r.daStageMeta?.(list)
    }
    r.daEnds?.(list)
    if ((r.clock % 35) == 0) {
      for (k of names(r.daGuards)) {
        if ((r.clock - r.daGuards?.[k]?.step) > 66) {
          remove(r.daGuards, k)
        }
      }
    }
    return list?.join?.(";")
  }

  // Reasons are counted separately: expired report, removed target, destroyed
  // target, protected target, absent part, invalid power, spent shot, stale life.
  function daRefuse(i) {
    put(r.daRejections, i, r.daRejections?.[i] + 1)
    return false
  }

  // Native flashes normally live for just one movie step. Owner reports
  // arrive after capture. Hold that particular shine through the next samples
  // without replaying the hit or changing its native color or reset callback.
  function daHoldShine(c) {
    let f
    f = c?.shine_mc
    if ((f != null) && (f?.count == 0) && (f?.shine_times > 0) && (f?.shine_times < 4)) {
      f.shine_times = 4
    }
  }

  function daDeal(u) {
    let uid, e, part, target, power, score, rock, old, gun, melee
    uid = int(u?.[2])
    e = r.daTargets?.[uid]
    if ((e == null) || (e?.instanceId != uid) || (e?._parent != r.main?.enemies)) {
      return r.daRefuse?.(1)
    }
    if (e?.no_damage) {
      return r.daRefuse?.(3)
    }
    if ((e?.live == false) || (e?.isBullet && r.daSpentTarget?.(e))) {
      return r.daRefuse?.(2)
    }
    if ((e?.daProtectedThrough != null) && (int(u?.[7]) <= e?.daProtectedThrough)) {
      return r.daRefuse?.(3)
    }
    part = int(u?.[3])
    target = e
    if (part > 0) {
      if (part > e?.enemy_parts) {
        return r.daRefuse?.(4)
      }
      target = e?.[("g" + part)]
    }
    if ((target == null) || (target?.to_die == null)) {
      return r.daRefuse?.(4)
    }
    if (target?.no_damage || ((target?.daDamageSince != null) && (int(u?.[7]) < target?.daDamageSince))) {
      return r.daRefuse?.(3)
    }
    if ((target?.live == false) || (e?.live == false)) {
      return r.daRefuse?.(2)
    }
    power = (Number(u?.[5]) / 100)
    if (!((power > 0) && (power <= 5000))) {
      return r.daRefuse?.(5)
    }
    e.prevShot = 2
    e.prevTick = r.clock
    r.threats.damage(e,2,power,r.clock)
    e.agroSlot = 2
    e.agroUntil = (r.clock + 42)
    score = !e?.no_score
    // Rock kick direction is based on targeter in the original callback,
    // even though a remote shot need not be from the current AI target.
    rock = (e?.linkId == 6042)
    if (rock) {
      old = e?.targeter
      e.targeter = r.main?.coopPlayer
    }
    target?.to_die?.(r.daReasonName?.(int(u?.[4])), power)
    r.daHoldShine?.(target)
    if (target != e) {
      r.daHoldShine?.(e)
    }
    if (e?.shine != null) {
      r.daHoldShine?.(e?.shine)
    }
    if (rock && (e?.instanceId == uid)) {
      e.targeter = old
    }
    r.daDeals += 1
    if (int(u?.[6]) < r.main?.coopPlayer?.deaths) {
      r.daSurvived += 1
    }
    if (score) {
      gun = int(u?.[9])
      melee = ((int(u?.[4]) == 5) && (int(u?.[8]) == 0) && ((gun == 1) || (gun == 2) || (gun == 59)))
      r.adjust_score?.(true, r.game_UI, (melee ? 50 : 10))
    }
    return true
  }

  // A single driver per barrel, shared with native 1P splashes. Reusing
  // be_moved_mc prevents two simultaneous inputs adding a second driver.
  function daDrift() {
    let pt, nx
    if (r.game_paused) {
      return
    }
    pt = r.get_map_point?.(this)
    nx = (pt?.[0] + this.power)
    if ((nx > 30) && (nx < 560)) {
      r.enemy_move?.(this._parent, this.power, 0)
      this.power *= 0.95
      if (Math.abs(this.power) >= 0.25) {
        return
      }
    }
    this.removeMovieClip?.()
  }

  function daPushDrum(u) {
    let id, ob, side, driver
    id = int(u?.[2])
    ob = r.daTargets?.[id]
    side = int(u?.[3])
    if ((r.stages != 2) || (r.stages_section != 6) || (ob?.linkId != 6043) || (ob?.instanceId != id) || (ob?._parent != r.main?.enemies)) {
      return r.daRefuse?.(1)
    }
    if ((int(u?.[5]) != 300) || ((side != 1) && (side != 2))) {
      return r.daRefuse?.(5)
    }
    driver = ob?.be_moved_mc
    if (driver == null) {
      driver = ob?.createEmptyMovieClip?.("be_moved_mc", ob?.getNextHighestDepth?.())
    }
    driver.power = ((side == 1) ? -3 : 3)
    if (driver?.onEnterFrame == null) {
      driver.onEnterFrame = r.daDrift
    }
    return true
  }

  function daWaterBalance(p, kind, group, amount) {
    let pool, same, old
    // Only actual debits build credit. A late report that exceeded the
    // event window, a previous body or an invincible actor cannot add HP.
    pool = p?.daWaterPool
    same = ((pool != null) && (pool?.group == group) && (pool?.life == p?.deaths) && (pool?.epoch == r.epoch) && (pool?.reset == r.daReset))
    if (kind == 4) {
      if (!same) {
        pool = {"group": group, "life": p?.deaths, "epoch": r.epoch, "reset": r.daReset, "paid": 0}
        p.daWaterPool = pool
      }
      old = p?.ctx?.hp
      r.coHp?.(p, (0 - amount))
      pool.paid += Math.max(0, (old - p?.ctx?.hp))
      return true
    }
    if (!same) {
      return false
    }
    p.daWaterPool = null
    if (pool?.paid > 0) {
      r.coHp?.(p, Math.min(pool?.paid, amount))
    }
    return true
  }

  function daSuffer(u, p, kind) {
    let power, hpBefore
    if ((kind == 2) || (kind == 6)) {
      return r.daPayShot?.(u, p, kind)
    }
    if (!p?.live || (int(u?.[6]) != p?.deaths)) {
      return false
    }
    // The old fall must not land after a rescue, even if a retry
    // arrives after grace has expired. daApplyEvents still advances ACK.
    if (((kind == 3) || (kind == 4)) && (int(u?.[7]) < r.daRescueAt)) {
      return false
    }
    if (kind == 3) {
      power = (Number(u?.[5]) / 100)
      if ((power >= 999) && (p?.guard == 0)) {
        p.unbreak = false
      }
      if (!p?.injure || (power >= 999)) {
        hpBefore = p?.ctx?.hp
        r.coDamage?.(p, r.daReasonName?.(int(u?.[4])), power)
        if ((r.stages == 3) && (r.stages_section == 16) && (power >= 999) && p?.live && (p?.ctx?.hp < hpBefore)) {
          p.daRailPaid = {"epoch": r.epoch, "life": p?.deaths, "reset": r.daReset}
        }
      }
      return true
    }
    if ((kind == 4) || (kind == 5)) {
      if (int(u?.[2]) > 0) {
        if ((int(u?.[7]) < r.daRescueAt) || (int(u?.[2]) > int(u?.[0]))) {
          return false
        }
        return r.daWaterBalance?.(p, kind, int(u?.[2]), (Number(u?.[5]) / 100))
      }
      r.coHp?.(p, ((((kind == 5) ? 1 : -1) * Number(u?.[5])) / 100))
      return true
    }
    return false
  }

  function daApplyEvents(data) {
    let events, i, u, eventId, ok, kind, projectile
    if ((data == "") || (data == null)) {
      return
    }
    events = data?.split?.(";")
    i = 0
    while (i < events?.length) {
      u = events?.[i]?.split?.(",")
      eventId = int(u?.[0])
      if (eventId == (r.daAck + 1)) {
        r.daAck = eventId
        ok = false
        kind = int(u?.[1])
        // Reliable retries can carry an old projectile on a fresh
        // pose after a network pause. Keep its lifetime through this
        // section only. daDeal still checks the live instance, phase,
        // protection and exact part. Other reports retain the age cap.
        projectile = ((kind == 1) && (int(u?.[8]) > 0))
        if ((projectile || ((r.clock - int(u?.[7])) <= 65)) && (int(u?.[7]) <= r.clock) && (r.ending == 0)) {
          if (kind == 1) {
            ok = r.daDeal?.(u)
          } else {
            if (kind == 7) {
              ok = r.daPushDrum?.(u)
            } else {
              if (kind == 8) {
                ok = r.daActivate?.(u)
              } else {
                ok = r.daSuffer?.(u, r.main?.coopPlayer, kind)
                if (!ok) {
                  r.daRefuse?.((((kind == 2) || (kind == 6)) ? 6 : 7))
                }
              }
            }
          }
        } else {
          r.daRefuse?.(0)
        }
        if (!ok) {
          r.daRejected += 1
        }
      }
      i += 1
    }
  }

  function daGhostRow(text) {
    let sub, h, id, symbol, name, c, d, i
    sub = text?.split?.(";")
    h = sub?.[0]?.split?.(",")
    id = int(h?.[0])
    symbol = int(h?.[1])
    name = r.daSafeFx?.[symbol]
    if (name == null) {
      return
    }
    c = r.daFx?.[id]
    if ((c == null) || (c?.daGhost != id) || (c?._parent != r.daFxLayer)) {
      d = r.daFxLayer?.getNextHighestDepth?.()
      c = r.daFxLayer?.attachMovie?.(name, ("ghost" + id), d)
      c.daGhost = id
      put(r.daFx, id, c)
    }
    c.daSeen = r.daFxFrame
    r.viewTransform?.(c, h, 4)
    i = 1
    while (i < sub?.length) {
      r.viewBone?.(c, sub?.[i]?.split?.(","))
      i += 1
    }
  }

  function daGhosts(lines, sounds) {
    let list, i, k, c, clips, label
    r.daFxFrame += 1
    if ((lines != "") && (lines != null)) {
      list = lines?.split?.("#")
      i = 0
      while (i < list?.length) {
        r.daGhostRow?.(list?.[i])
        i += 1
      }
    }
    for (k of names(r.daFx)) {
      c = r.daFx?.[k]
      if ((c == null) || (c?.daSeen != r.daFxFrame)) {
        if (c?.daGhost == int(k)) {
          c?.removeMovieClip?.()
        }
        remove(r.daFx, k)
      }
    }
    if ((sounds != "") && (sounds != null)) {
      clips = sounds?.split?.(",")
      i = 0
      while (i < clips?.length) {
        label = r.daSafeSound?.[(int(clips?.[i]) / 2)]
        if (label != null) {
          r.realSound?.(label, false)
        }
        i += 1
      }
    }
  }

  Object.assign(r, {
    daWorldBoot, daSpentTarget, daRecord, daAlignEffects, daWorld, daRefuse,
    daHoldShine, daDeal, daDrift, daPushDrum, daWaterBalance, daSuffer,
    daApplyEvents, daGhostRow, daGhosts,
  })
}
