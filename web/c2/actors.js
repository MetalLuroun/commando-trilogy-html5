export default function install({r, int, remove, put}) {

  // Globals required by unmodified AVM1 functions are scoped to one synchronous call.
  function coCtx(p) {
    if ((p == null) || ((p?._slot != 1) && (p?._slot != 2))) {
      r.ctxErrors += 1
      return false
    }
    if (r.active != null) {
      r.coStore?.(r.active)
    }
    r.stack?.push?.(r.active)
    r.active = p
    r.coLoad?.(p)
    return true
  }

  function coStore(p) {
    let c
    c = p?.ctx
    c.hp = r.life_left
    c.can = r.control_able
    c.jump = r.Wcode_pressed
    c.prev = r.Weapon_code1_pressed
    c.next = r.Weapon_code2_pressed
  }

  function coLoad(p) {
    let c
    c = p?.ctx
    r.life_left = c?.hp
    r.life_leftMax = c?.max
    r.control_able = c?.can
    r.Wcode_pressed = c?.jump
    r.Weapon_code1_pressed = c?.prev
    r.Weapon_code2_pressed = c?.next
    r.game_player_sex = p?._slot
    r.game_player_weapons = p?.gun_array
  }

  function coDone() {
    if (r.stack?.length == 0) {
      r.ctxErrors += 1
      return
    }
    r.coStore?.(r.active)
    r.active = r.stack?.pop?.()
    if (r.active != null) {
      r.coLoad?.(r.active)
    } else {
      if (r.main?.player?.ctx != null) {
        r.coLoad?.(r.main?.player)
      }
    }
  }

  function coAimX() {
    if (r.projectileOwner != null) {
      return r.projectileOwner?.ax
    }
    return ((r.active != null) ? r.active?.ax : r.main?.player?.ax)
  }

  function coAimY() {
    if (r.projectileOwner != null) {
      return r.projectileOwner?.ay
    }
    return ((r.active != null) ? r.active?.ay : r.main?.player?.ay)
  }

  function coSilent() {
    return false
  }

  function coSetup(p, slot) {
    let hp, speed
    p._slot = slot
    // Stock characters differ by one pixel per tick. Keep both co-op seats
    // on the original lead's movement and jump tuning.
    p.speed = 6
    p.ctx = {"hp": 100, "max": 100, "can": true, "jump": false, "prev": false, "next": false}
    // Only the numeric PlayerData values from a local Workshop export are read.
    if (r.playerSettings != null) {
      hp = int(r.playerSettings?.[2]) || int(r.playerSettings?.[4])
      speed = Number(r.playerSettings?.[3]) || Number(r.playerSettings?.[5])
      if ((hp >= 1) && (hp <= 1000)) {
        put(p?.ctx, "hp", hp)
        put(p?.ctx, "max", hp)
      }
      if ((speed >= 1) && (speed <= 10)) {
        p.speed = speed
      }
    }
    p.ax = (p?._x + 120)
    p.ay = (p?._y - 30)
    p.vx = 120
    p.vy = 0
    p.respawn = 0
    p.daRevivalAt = -1
    p.hold = 0
    p.press = 0
    p.pseq = 0
    p.firing = false
    p.epoch = r.epoch
    p.stuck = 0
    p.shots = 0
    p.hits = 0
    p.heals = 0
    p.deaths = 0
    p.pickups = 0
    p.controlTicks = 0
    p.safeX = p?._x
    p.safeY = p?._y
    p.safeStep = r.clock
    p.good = false
    p.guard = 0
    p.invAt = -1
    p.flash = 0
    p.firePulse = 0
    p.hitBy = 0
    p.caused = 0
    p._alpha = 100
    p.lastFire = -90
    p.keys = 0
  }

  // Six slots per actor, initialized independently before the stock add_player.
  // The AS2 table has gaps. Never jump to an absent weapon frame.
  function coGear(slot) {
    let kit, j, k
    kit = [1, 15, 22, 30, 37, 43]
    if ((r.playerSettings == null) || (r.playerSettings?.length < 18)) {
      return kit
    }
    j = 0
    while (j < 6) {
      k = int(r.playerSettings?.[((6 + ((slot - 1) * 6)) + j)])
      if ((k > 0) && (k <= 61) && (r.weapon_amr?.[k] != null) && (r?.[("doing_attack" + k)] != null)) {
        if ((j >= 2) || ((j == 1) && (k >= 8) && (k <= 18)) || ((j == 0) && (k <= 2))) {
          kit[j] = k
        }
      } else {
        if ((j >= 2) && (k == 0)) {
          kit[j] = 0
        }
      }
      j += 1
    }
    return kit
  }

  function coSpawn(x, y) {
    let m, bx, b, a
    m = r.main
    m?.addProperty?.("_xmouse", r.coAimX, null)
    m?.addProperty?.("_ymouse", r.coAimY, null)
    r.game_player_sex = 2
    r.game_player_weapons = r.coGear?.(r.game_player_sex)
    // Eight third-chapter entries start within 40 px of the left edge.
    // Use the other side of 1P on these narrow landings.
    bx = (((r.stages == 3) && (x < 44)) ? (x + 26) : (x - 26))
    // The forest bridge opens at x=85 with the player precisely at its
    // left limit. Choose the right-hand side before the first input packet.
    if ((r.stages == 4) && (r.stages_section == 3) && (bx < 85)) {
      bx = (x + 26)
    }
    // The opening in 4-19 starts at x=50. Keep both players within
    // that gate before the first movement or network report.
    if ((r.stages == 4) && (r.stages_section == 19) && (bx < 50)) {
      bx = (x + 26)
    }
    if ((r.stages == 4) && (r.stages_section == 8) && (bx < 135)) {
      bx = 135
    }
    b = r.baseSpawn?.(bx, y)
    b._name = "coopPlayer"
    r.coSetup?.(b, 2)
    r.game_player_sex = 1
    r.game_player_weapons = r.coGear?.(r.game_player_sex)
    a = r.baseSpawn?.(x, y)
    r.coSetup?.(a, 1)
    m?.effects?.swapDepths?.(m?.getNextHighestDepth?.())
    r.active_map_drawer = "main.player"
    r.coLoad?.(a)
    return a
  }

  function coKeys(code, alt1, alt2) {
    let p, keys
    p = r.active
    if ((p == null) || (p?.live != true)) {
      return false
    }
    keys = p?.keys
    if (code == r.Acode) {
      return ((keys & 1) != 0)
    }
    if (code == r.Dcode) {
      return ((keys & 2) != 0)
    }
    if (code == r.Wcode) {
      return ((keys & 4) != 0)
    }
    if (code == r.Scode) {
      return ((keys & 8) != 0)
    }
    if (code == r.Weapon_code1) {
      return ((keys & 32) != 0)
    }
    if (code == r.Weapon_code2) {
      return ((keys & 64) != 0)
    }
    return false
  }

  function coInput(p, inp) {
    let act, x, y
    act = inp?.split?.(",")
    p.hold = (int(act?.[0]) & 127)
    p.press = (int(act?.[1]) & 127)
    p.release = (int(act?.[2]) & 127)
    p.keys = (p?.hold | p?.press)
    x = int(act?.[3])
    y = int(act?.[4])
    p.choose = int(act?.[5])
    p.pseq = int(act?.[6])
    if (int(act?.[7]) == 1) {
      p.ax = (x - r.main?._x)
      p.ay = (y - r.main?._y)
    } else {
      if ((x != 0) || (y != 0)) {
        p.vx = x
        p.vy = y
      } else {
        if ((p?.keys & 3) != 0) {
          p.vx = (((p?.keys & 1) != 0) ? -120 : 120)
          p.vy = 0
        }
      }
      p.ax = (p?._x + p?.vx)
      p.ay = ((p?._y - 30) + p?.vy)
    }
    if ((p?.release & 4) != 0) {
      put(p?.ctx, "jump", false)
    }
    if ((p?.release & 32) != 0) {
      put(p?.ctx, "prev", false)
    }
    if ((p?.release & 64) != 0) {
      put(p?.ctx, "next", false)
    }
  }

  function coWrapFrame(p) {
    let fn, stamp
    fn = p?.onEnterFrame
    if ((fn == null) || (fn?.scoped == true)) {
      return
    }
    stamp = p?.epoch
    function run() {
      let depleted, mag
      if ((p?.epoch != stamp) || (p?.live != true) || r.game_paused) {
        return
      }
      if (r.coCtx?.(p)) {
        // Native start_shoot primes an empty gun with one round to
        // enter its firing branch. Keep the temporary round inside
        // this callback only. Actual pickups and other slots survive.
        depleted = null
        if (r.game_infiammo && p?.shooting) {
          mag = p?.gun_amr?.[p?.gun_point]
          if ((mag?.[0] == 0) && (mag?.[1] > 0)) {
            depleted = mag
          }
        }
        fn?.apply?.(p, [])
        if ((depleted != null) && (depleted?.[0] == 1)) {
          depleted[0] = 0
        }
        r.coDone?.()
      }
    }
    run.scoped = true
    p.onEnterFrame = run
  }

  function coStartShoot(p) {
    if ((p?.live == true) && r.coCtx?.(p)) {
      r.baseFire?.(p)
      r.coWrapFrame?.(p)
      r.coDone?.()
    }
  }

  function coEndShoot(p) {
    if (r.coCtx?.(p)) {
      r.baseStop?.(p)
      r.coWrapFrame?.(p)
      r.coDone?.()
    }
  }

  function coScopeAttack(name, idx) {
    let fn
    fn = r?.[name]
    if (fn == null) {
      return
    }
    function attack(a, b, c) {
      let p, result
      p = ((idx == 0) ? a : b)
      if ((p == null) || (p?.live != true) || (p?.epoch != r.epoch) || r.game_paused || (r.ending != 0)) {
        return
      }
      if ((p?._slot == 2) && r.daEnabled?.() && r.streaming && !r.daLocal) {
        return
      }
      if (r.coCtx?.(p)) {
        if ((name != "doing_attack59_check") && (name != "doing_attack59_release")) {
          p.shots += 1
          p.lastFire = r.clock
        }
        result = fn?.apply?.(r, [a, b, c])
        r.coDone?.()
        return result
      }
    }
    r[name] = attack
  }

  function coAmmo(p, init) {
    if (p?._slot != 2) {
      r.baseAmmo?.(p, init)
    }
  }

  // A focus change or a lost link is not a deliberate trigger release.
  // Clear the wind-up before the native stop animation. Preserve the active
  // jumper and injury timelines so a movement key cannot leave a hero in air.
  function coDropInput(p) {
    if (p == null) {
      return
    }
    p.daWetPress = -1
    p.keys = 0
    p.press = 0
    p.hold = 0
    p.release = 0
    p.choose = 0
    put(p?.ctx, "jump", false)
    put(p?.ctx, "prev", false)
    put(p?.ctx, "next", false)
    p.doing_attack59_count = undefined
    if (p?.live && p?.firing) {
      p.firing = false
      r.stop_shoot?.(p)
    }
  }

  function coCancel(p) {
    if (p == null) {
      return
    }
    p.daWetPress = -1
    p.keys = 0
    p.press = 0
    p.hold = 0
    if (p?.doing_attack59_count != undefined) {
      p.doing_attack59_count = undefined
    }
    p.firing = false
    p.shooting = false
    p.recoilX = 0
    p.recoilY = 0
    p.xspeed = 0
    put(p?.ctx, "jump", false)
    put(p?.ctx, "prev", false)
    put(p?.ctx, "next", false)
    if (p?.injure != true) {
      remove(p, "onEnterFrame")
    }
  }

  function coAct(p) {
    if (!r.coCtx?.(p)) {
      return
    }
    p.controlTicks += 1
    if ((p?.choose >= 1) && (p?.choose <= 6) && (p?.gun_point != (p?.choose - 1))) {
      r.change_weapon?.(p, (9 + p?.choose))
    }
    if ((p?.press & 4) != 0) {
      r.Wcode_pressed = false
    }
    r.gameControl?.(p)
    if (p?.live == true) {
      if (((p?.keys & 16) != 0) && r.control_able) {
        if ((p?.firing != true) || (p?.shooting != true)) {
          r.start_shoot?.(p)
          p.firing = true
        }
      } else {
        if (p?.firing == true) {
          p.firing = false
          r.stop_shoot?.(p)
          if (p?.gun_array?.[p?.gun_point] == 59) {
            r.doing_attack59_release?.(p, true)
          }
        }
      }
    }
    r.coDone?.()
  }

  Object.assign(r, {
    coCtx, coStore, coLoad, coDone, coAimX, coAimY,
    coSilent, coSetup, coGear, coSpawn, coKeys, coInput,
    coWrapFrame, coStartShoot, coEndShoot, coScopeAttack, coAmmo, coDropInput,
    coCancel, coAct,
  })
}
