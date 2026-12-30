import {needsSupplies} from './supplies.js'

export default function install({r, Math, remove, names, put}) {

  function coHp(p, delta) {
    let old
    if ((p == null) || (p?.live != true) || isNaN(delta)) {
      return
    }
    if ((delta < 0) && r.game_god) {
      return
    }
    old = p?.ctx?.hp
    put(p?.ctx, "hp", Math.max(0, Math.min(p?.ctx?.max, (old + Math.round(delta)))))
    if ((r.active == p) || ((r.active == null) && (p?._slot == 1))) {
      r.life_left = p?.ctx?.hp
    }
    if (p?.ctx?.hp < old) {
      p.hits += 1
      p.hurtAt = r.clock
      p.flash = 6
      p.regen = Math.round(((old - p?.ctx?.hp) * 0.35))
      p.regenAt = (r.clock + 100)
    }
    if (p?.ctx?.hp > old) {
      p.heals += 1
    }
    if (p?.ctx?.hp <= 0) {
      r.coDown?.(p)
    }
  }

  function coLife(delta, instant) {
    let p
    p = r.active
    if (p == null) {
      if (delta != 0) {
        r.unknownHp += 1
      }
      return
    }
    r.coHp?.(p, delta)
  }

  function coDown(p) {
    if (p?.live != true) {
      return
    }
    p.live = false
    p.caught = false
    p._visible = false
    p.deaths += 1
    p.respawn = 175
    p.diedAt = r.clock
    put(p?.ctx, "can", false)
    if (r.active == p) {
      r.control_able = false
    }
    p.injure = false
    p.unbreak = false
    p.yspeed = 0
    p.regen = 0
    p.stuck = 0
    r.coCancel?.(p)
    remove(p, "onEnterFrame")
    p?.jumper?.removeMovieClip?.()
    p?.driver?.removeMovieClip?.()
    p?.unbreaker?.removeMovieClip?.()
    r.play_soundAction?.(("主角死亡" + p?._slot), false)
    r.coRetarget?.()
    if ((r.main?.player?.live != true) && (r.main?.coopPlayer?.live != true)) {
      r.coFinish?.(-1)
    }
  }

  function coDamage(p, how, power) {
    let amount, oldHP, ok
    if ((p == null) || (p?.live != true) || (p?.unbreak == true) || (r.ending != 0) || r.game_paused) {
      return false
    }
    if ((power == null) || isNaN(power)) {
      return false
    }
    // Still report physical contact so that bullets and impact effects
    // resolve normally. A protected player is never put into a death pose.
    if (r.game_god) {
      return true
    }
    if (!r.coCtx?.(p)) {
      return false
    }
    amount = Math.round((power * (0.5 + (r.c2Tier * 0.25))))
    oldHP = p?.ctx?.hp
    ok = true
    if (amount >= r.life_left) {
      r.coHp?.(p, -amount)
    } else {
      ok = r.baseDie?.(p, how, power)
      r.coWrapFrame?.(p)
      if ((p?._slot == 2) && r.streaming && p?.live && (p?.ctx?.hp < oldHP) && !p?.in_water) {
        r.shot_shine?.(p, "pink", 4)
      }
    }
    r.coDone?.()
    return ok
  }

  function coRecover(p, other) {
    if (p?.live) {
      if (p?.guard > 0) {
        p.guard -= 1
        p.unbreak = (p?.guard > 0)
        p._alpha = (((p?.guard % 10) >= 5) ? 64 : 100)
      }
      if ((p?.regen > 0) && (r.clock >= p?.regenAt)) {
        p.regen -= 1
        p.regenAt = (r.clock + 100)
        r.coHp?.(p, 1)
      }
      if (p?.flash > 0) {
        p.flash -= 1
      }
      return
    }
    if (!other?.live || (p?.diedAt == r.clock)) {
      return
    }
    if (p?.respawn > 0) {
      p.respawn -= 1
    }
    if (p?.respawn > 0) {
      return
    }
    if (r.flightStage && (r.flightStage._parent || r.bossRef?.get_player)) {
      r.coFlightSeat?.(p, other)
    } else {
      if ((r.flying != null) && (r.flying?._parent != null)) {
        r.coBoard?.(p, r.flying)
      } else {
        if (!r.coRescue?.(p, other)) {
          p.respawn = 1
          return
        }
      }
    }
    p?.gotoAndStop?.("man")
    r.coResetFeet?.(p)
    p?.up?.stop?.()
    p?.up?.r_arm?.gotoAndStop?.(p?.gun_array?.[p?.gun_point])
    put(p?.ctx, "can", true)
    put(p?.ctx, "hp", p?.ctx?.max)
    p._visible = true
    p._alpha = 100
    p.live = true
    p.daRevivalAt = r.clock
    r.coRestoreCar?.(p)
    p.guard = 35
    p.unbreak = true
    p.injure = false
    p.in_water = false
    p.caught = false
    p.inwater_count = undefined
    p.inwater_lostHP = undefined
    p.shootLimit = 0
    r.coCancel?.(p)
    if (p?._slot == 1) {
      r.coLoad?.(p)
    }
  }

  function coContact(area, old, how, power, sound, effect) {
    let a, b, plant, t, other, anyHit
    if ((r.ending != 0) || (area == null)) {
      return false
    }
    a = r.main?.player
    b = r.main?.coopPlayer
    // A grab triggers a follow-up on the actor that actually touched the plant.
    // A second body can still be struck by regular explosions and contact damage.
    plant = area?._parent
    if (plant?.linkLabel == "中立_吸血草") {
      t = plant?.targeter
      if (plant?.attacked) {
        return (t?.live && r.baseContact?.(area, t, how, power, sound, effect))
      }
      other = ((t == a) ? b : a)
      if (t?.live && !t?.caught && (t?.states == "stand") && r.baseContact?.(area, t, how, power, sound, effect)) {
        return true
      }
      if (other?.live && !other?.caught && (other?.states == "stand") && r.baseContact?.(area, other, how, power, sound, effect)) {
        plant.targeter = other
        return true
      }
      return false
    }
    anyHit = false
    if (a?.live && r.baseContact?.(area, a, how, power, sound, effect)) {
      anyHit = true
    }
    if (b?.live && r.baseContact?.(area, b, how, power, sound, effect)) {
      anyHit = true
    }
    return anyHit
  }

  // The original trajectory and collision with the map have already run here.
  // Only select the first live body intercepted, never the intended AI target.
  function coBulletTest(p, bullet, x, y) {
    if ((p == null) || (p?.live != true) || (p?.g == null)) {
      return false
    }
    if ((bullet?.g != null) && p?.g?.hitTest?.(bullet?.g)) {
      return true
    }
    return p?.g?.hitTest?.(x, y, true)
  }

  function coFindBody(bullet, oldx, oldy) {
    let pos, nx, ny, dx, dy, a, b, left, right, ax, bx, testA, owned, testB, n, i, x, y, ha, hb, t
    if ((bullet == null) || (bullet?._parent == null) || (bullet?.onEnterFrame == null) || (r.ending != 0)) {
      return
    }
    pos = r.get_map_point?.(bullet)
    nx = pos?.[0]
    ny = pos?.[1]
    if ((oldx == undefined) || isNaN(oldx) || (oldy == undefined) || isNaN(oldy)) {
      oldx = nx
      oldy = ny
    }
    dx = (nx - oldx)
    dy = (ny - oldy)
    a = r.main?.player
    b = r.main?.coopPlayer
    // Fast reject before any shape tests.
    left = (Math.min(oldx, nx) - 42)
    right = (Math.max(oldx, nx) + 42)
    ax = (a?._x + r.main?._x)
    bx = (b?._x + r.main?._x)
    testA = (a?.live && (ax >= left) && (ax <= right))
    owned = r.daEnabled?.()
    testB = (b?.live && (bx >= left) && (bx <= right) && !owned)
    if (!testA && !testB) {
      return
    }
    n = Math.min(60, Math.max(1, Math.ceil((Math.max(Math.abs(dx), Math.abs(dy)) / (owned ? 2 : 5)))))
    i = 0
    while (i <= n) {
      x = (oldx + ((dx * i) / n))
      y = (oldy + ((dy * i) / n))
      if (owned) {
        ha = (testA && (a?.g?.hitTest?.(x, y, true) || ((i == n) && (bullet?.g != null) && a?.g?.hitTest?.(bullet?.g))))
        if (ha) {
          bullet.daEndX = (x - r.main?._x)
          bullet.daEndY = (y - r.main?._y)
        }
      } else {
        ha = (testA && r.coBulletTest?.(a, bullet, x, y))
      }
      hb = (testB && r.coBulletTest?.(b, bullet, x, y))
      if (ha || hb) {
        t = (ha ? a : b)
        if (ha && hb && ((((a?._x - b?._x) * dx) + ((a?._y - b?._y) * dy)) > 0)) {
          t = b
        }
        return t
      }
      i += 1
    }
    return null
  }

  function coPick(item) {
    let a, b, ha, hb, da, db
    a = r.main?.player
    b = r.main?.coopPlayer
    ha = (a?.live && item?.items?.hitTest?.(a?.g))
    hb = (b?.live && item?.items?.hitTest?.(b?.g))
    if(item.coCrate){
      if(ha&&!needsSupplies(a))ha=false
      if(hb&&!needsSupplies(b))hb=false
    }
    if (ha && hb) {
      da = (Math.abs((a?._x - item?._x)) + Math.abs((a?._y - item?._y)))
      db = (Math.abs((b?._x - item?._x)) + Math.abs((b?._y - item?._y)))
      if (item?.type == null && !item.coCrate) {
        if (a?.gun_amr?.[a?.gun_point]?.[0] >= a?.gun_amr?.[a?.gun_point]?.[1]) {
          da += 200
        }
        if (b?.gun_amr?.[b?.gun_point]?.[0] >= b?.gun_amr?.[b?.gun_point]?.[1]) {
          db += 200
        }
      }
      item.targeter = ((db < da) ? b : a)
    } else {
      item.targeter = (ha ? a : (hb ? b : null))
    }
    if ((ha || hb) && !item.coCrate && !item?.taken && item?.targeter?.live) {
      item.taken = true
      put(item?.targeter, "pickups", item?.targeter?.pickups + 1)
    }
  }

  function coEat(item) {
    let p
    p = item?.targeter
    if (p?.live && !item?.consumed) {
      item.consumed = true
      r.coHp?.(p, Number(item?.numbers))
    }
  }

  function coTarget(e, a, b) {
    let d1, d2
    if (!a?.live) {
      return b
    }
    if (!b?.live) {
      return a
    }
    if ((e?.c2Look != null) && (e?._currentframe == 76) && ((e?.targeter == a) || (e?.targeter == b))) {
      return e?.targeter
    }
    d1 = Math.abs(e._x-a._x)+Math.abs(e._y-a._y)
    d2 = Math.abs(e._x-b._x)+Math.abs(e._y-b._y)
    const held = e.targeter===a?1:e.targeter===b?2:0
    const boss = e===r.bossRef || /^敌人_BOSS/.test(e.linkLabel)
    return r.threats.select(e,r.clock,d1,d2,held,boss)===2?b:a
  }

  const gunMounts=['man','gun1','gun2','canon','child']
  const rocketMounts=['fire','g1','g2','g3','g4','g5','g6','r1','r2','r3','r4']
  function coRetarget() {
    let m, a, b, k, e
    m = r.main
    a = m?.player
    b = m?.coopPlayer
    if (!a?.live && !b?.live) {
      return
    }
    for (k of names(m?.enemies)) {
      e = m?.enemies?.[k]
      if (e?.isEnemy && e?.live && (e?.isBullet != true)) {
        if ((e?.linkLabel == "中立_吸血草") && e?.attacked) {
          if (!e?.targeter?.live) {
            e?.back?.()
          }
        } else {
          if (!e.just_move_targeter && (e!==r.active_map_drawer||e.linkId===8158)) {
            e.targeter=r.coTarget(e,a,b)
          } else if (!e.targeter?.live && (e.targeter===a||e.targeter===b)) {
            e.targeter=a.live?a:b
          }
          // Some cannons copy the driver's reference on the frame where
          // the vehicle appears. Update the actual firing mounts together.
          const aim=e.targeter
          if (aim===a||aim===b) {
            const parts=e.linkId>=7971&&e.linkId<=8069?rocketMounts:gunMounts
            for(const key of parts) {
              const mount=e[key]
              if (mount && (mount.targeter===a||mount.targeter===b)
                  && (mount._parent===e||mount.mother===e)) mount.targeter=aim
            }
          }
        }
      }
    }
  }

  Object.assign(r, {
    coHp, coLife, coDown, coDamage, coRecover, coContact,
    coBulletTest, coFindBody, coPick, coEat, coTarget, coRetarget,
  })
}
