export default function install({r, Math, int, remove, Color, names, put, port}) {

  // A local 2P actor lives inside the inert world display list. Its own
  // timelines and effects are isolated from all mirrored clips by linkage.
  function daBoot() {
    r.coBoot?.()
    r.daLocal = true
    r.coScopeShot?.("throwAction")
    r.daNextShots = []
    r.daFreshShots = []
    r.daOriginalParts = r.check_enemy_parts
    r.check_enemy_parts = r.daCheckParts
    r.gameMode = 1
    r.game_player_name = "COOP"
    r.game_player_sex = 2
    r.game_show_hints = false
    r.game_music_volume = 0
    r.game_sounds_volume = 60
    r.game_diff_level = 0
    r.initial_data?.(true)
    r.game_paused = false
    r.daLocalSection = 0
    r.daPan = 0
    r.daEventSeq = 0
    r.daEvents = []
    r.daFxSounds = []
    r.adjust_score = r.coSilent
    r.adjust_current_amr = r.coSilent
    r.refreash_damage = r.coSilent
    r.refreash_cheat = r.coSilent
    r.play_soundAction = r.daSound
    r.stop_soundAction = r.coSilent
    r.enemy_shake = r.coSilent
    // Host camera already includes the authored screen shock. Do not add
    // another independent shake from guest weapon callbacks.
    r.shake_screen = r.coSilent
    r.coLife = r.daLife
    r.adjust_life = r.daLife
    r.adjust_life1 = r.daLife
    r.adjust_life2 = r.daLife
    r.adjust_life2_inwater = r.daWaterLife
    r.player_die = r.daSelfDamage
    r.h2so4_move_things = r.daSplash
  }

  function daSound(name, repeat) {
    let sym
    sym = r.links?.[name]
    if ((sym > 0) && (r.daFxSounds?.length < 12)) {
      r.daFxSounds?.push?.((sym * 2))
      r.viewSound?.((sym * 2))
    }
  }

  function daAbandon() {
    let m
    if (r.daTreeTop != null) {
      r.daTreeTop?.removeMovieClip?.()
      r.daTreeTop = null
    }
    r.daNextShots = []
    r.daFreshShots = []
    r.daScrollEpoch = -1
    r.daPan = 0
    r._x = 0
    r._y = 0
    m = r.main
    if (m?.coopPlayer != null) {
      r.coCancel?.(m?.coopPlayer)
      m?.coopPlayer?.removeMovieClip?.()
    }
    r.daClean?.(m?.effects)
    r.daLocalSection = 0
    r.daEvents = []
    r.daFxSounds = []
  }

  function daReequip(p, h, all) {
    let old, i, k, credit, amount, limit
    if (all) {
      r.daLocalCredits = []
    }
    old = p?.gun_array?.[p?.gun_point]
    i = 0
    while (i < 6) {
      k = (28 + (i * 3))
      credit = int(h?.[(69 + i)])
      if (all || ((int(h?.[27]) & (1 << i)) != 0)) {
        amount = int(h?.[(k + 1)])
        limit = int(h?.[(k + 2)])
        if (!all && (int(h?.[k]) == p?.gun_array?.[i]) && (p?.gun_amr?.[i]?.[1] == limit)) {
          amount = Math.min(limit, (p?.gun_amr?.[i]?.[0] + Math.max(0, (credit - r.daLocalCredits?.[i]))))
        }
        put(p?.gun_array, i, int(h?.[k]))
        put(p?.gun_amr, i, [amount, limit])
      }
      put(r.daLocalCredits, i, credit)
      i += 1
    }
    if (all) {
      p.gun_point = int(h?.[17])
    }
    if (all || (old != p?.gun_array?.[p?.gun_point])) {
      p?.up?.r_arm?.gotoAndStop?.(p?.gun_array?.[p?.gun_point])
    }
    r.daLocalBag = int(h?.[5])
  }

  function daSpawn(h) {
    let m, i, p
    m = r.main
    if (m?.coopPlayer != null) {
      r.coCancel?.(m?.coopPlayer)
      m?.coopPlayer?.removeMovieClip?.()
    }
    m?.addProperty?.("_xmouse", r.coAimX, null)
    m?.addProperty?.("_ymouse", r.coAimY, null)
    r.game_player_sex = 2
    r.game_player_weapons = []
    i = 0
    while (i < 6) {
      r.game_player_weapons?.push?.(int(h?.[(28 + (i * 3))]))
      i += 1
    }
    p = r.baseSpawn?.((Number(h?.[13]) / 10), (Number(h?.[14]) / 10))
    p._name = "coopPlayer"
    // Depth 5 is reserved above the player lane and below netEffects.
    // Otherwise a local body covers the very impacts delivered for it.
    p?.swapDepths?.(5)
    r.coSetup?.(p, 2)
    p.daCreated = int(h?.[1])
    p.daSavedAt = (int((int(h?.[23]) / 4)) - 1)
    p.speed = (Number(h?.[8]) / 10)
    put(p?.ctx, "max", int(h?.[10]))
    put(p?.ctx, "hp", int(h?.[9]))
    p.shots = int(h?.[18])
    p.deaths = int(h?.[3])
    p.pseq = int(h?.[19])
    r.daLocalReset = int(h?.[4])
    r.daReequip?.(p, h, true)
    r.coLoad?.(p)
    return p
  }

  // The local hurt pose is visual. Only the host changes HP or ends the stun.
  // Keep a wound pending while its own report is still crossing the network.
  function daStun(p, frame) {
    if (!p?.injure) {
      r.coDropInput?.(p)
      p.injure = true
      put(p?.ctx, "can", false)
      p?.gotoAndStop?.("die1")
      if (p?.yspeed < 0) {
        p.yspeed = 1
      }
      p.xspeed = 0
      p.recoilX = 0
      p.recoilY = 0
      r.addJumperWhenFlyStop?.(p)
    }
    if (frame > 0) {
      p?.mc?.gotoAndStop?.(frame)
    }
  }

  function daReseat(p, h) {
    let savedAt
    p.daStoppedFoot = null
    // A rescue is a new foothold in the same life. Recreating the avatar
    // from an older inventory would refund shots still crossing the wire,
    // cancel a charge and orphan its already airborne projectiles.
    r.coResetFeet?.(p)
    // Keep the low control and capture bits. The high bits preserve
    // the host time of the protected save across skipped frames, even
    // when an ordinary position correction follows in the same step.
    savedAt = (int((int(h?.[23]) / 4)) - 1)
    if ((int(h?.[9]) > 0) && (savedAt > p?.daSavedAt)) {
      // A confirmed save overrides the pending fall, never its event ID.
      // Position corrections and the frozen camera carry no rescue bit.
      p.daFatal = 0
      p.daHazard = 0
      p.daWarn = 0
    }
    p.daSavedAt = savedAt
    p._x = (Number(h?.[13]) / 10)
    p._y = (Number(h?.[14]) / 10)
    p.xspeed = 0
    p.yspeed = 0
    p.in_water = false
    p.inwater_count = undefined
    p.inwater_lostHP = undefined
    p.daWetSerial = 0
    p.daDeck = 0
    p.daMounted = false
    p.daVehicle = null
    p.daCreated = int(h?.[1])
    // Ease the old view back after a rescue if both heads remain in view.
    p.daPanY = Math.max(-72, Math.min(72, r.daN?.(p?.daPanY)))
    p.daFallWait = 0
    r.daPan = 0
    p.daLastCamera = null
    p.daLook = 0
    r.daLocalReset = int(h?.[4])
  }

  function daSync(h, reset) {
    let m, carry, old, p, i, j, gift, hurt
    m = r.main
    carry = null
    if ((r.daLocalSection != int(h?.[0])) || (reset == 2)) {
      old = m?.coopPlayer
      if ((old != null) && (r.daLocalSection > 0) && ((r.daLocalSection + 1) == int(h?.[0]))) {
        // Discard every old projectile, keep only the already-paid cost.
        carry = {"bag": r.daBag?.(old), "credits": r.daLocalCredits, "shots": old?.shots, "slot": old?.gun_point}
      }
      r.daAbandon?.()
      r.daLocalSection = int(h?.[0])
      r.epoch = int(h?.[0])
      r.daEventSeq = int(h?.[22])
      r.stages = int(h?.[64])
      r.stages_section = int(h?.[2])
      r.walls = []
      r.daUsed = {}
      r.daPath = {}
      r.daLost = 0
    }
    r.coSetRules?.(int(h?.[6]))
    r.game_diff_level = int(h?.[7])
    r.c2SetTier?.()
    r.player_min_x = int(h?.[20])
    r.player_max_x = int(h?.[21])
    r.daNow = int(h?.[1])
    r.daDoneEvent = int(h?.[22])
    p = m?.coopPlayer
    // Keep the shooter alive as a reference for in-flight projectiles until
    // respawn. Losing the last trigger packet cannot refund ammunition.
    if ((p != null) && p?.live && (int(h?.[9]) == 0)) {
      p.deaths = int(h?.[3])
      p?.jumper?.removeMovieClip?.()
      p?.driver?.removeMovieClip?.()
      p?.unbreaker?.removeMovieClip?.()
      remove(p, "onEnterFrame")
    }
    if ((p == null) || (p?.deaths != int(h?.[3])) || (!p?.live && (int(h?.[9]) > 0))) {
      p = r.daSpawn?.(h)
    } else {
      if (p?.live && (int(h?.[4]) != r.daLocalReset)) {
        r.daReseat?.(p, h)
      }
    }
    if (carry != null) {
      i = 0
      while (i < 6) {
        j = (3 * i)
        if ((p?.gun_array?.[i] == carry?.bag?.[j]) && (p?.gun_amr?.[i]?.[1] == carry?.bag?.[(j + 2)])) {
          gift = Math.max(0, (r.daLocalCredits?.[i] - carry?.credits?.[i]))
          put(p?.gun_amr?.[i], 0, Math.min(p?.gun_amr?.[i]?.[1], (carry?.bag?.[(j + 1)] + gift)))
        }
        i += 1
      }
      p.shots = Math.max(p?.shots, carry?.shots)
      if (p?.gun_array?.[carry?.slot] > 0) {
        p.gun_point = carry?.slot
        p?.up?.r_arm?.gotoAndStop?.(p?.gun_array?.[p?.gun_point])
      }
    }
    if (reset > 0) {
      r.coDropInput?.(p)
    }
    if (r.daLocalBag != int(h?.[5])) {
      r.daReequip?.(p, h, false)
    }
    put(p?.ctx, "hp", int(h?.[9]))
    p.live = (p?.ctx?.hp > 0)
    p.respawn = int(h?.[11])
    put(p?.ctx, "can", (p?.live && ((int(h?.[23]) & 1) != 0)))
    p.caught = (p?.live && ((int(h?.[23]) & 2) != 0))
    if (p?.caught) {
      p._x = (Number(h?.[13]) / 10)
      p._y = (Number(h?.[14]) / 10)
      p.xspeed = 0
      p.yspeed = 0
    }
    p._visible = p?.live
    p.guard = int(h?.[12])
    hurt = int(h?.[50])
    p.unbreak = ((p?.guard > 0) || ((hurt & 1) != 0))
    if (p?.live) {
      if (((hurt & 2) != 0) || (p?.daWarn > int(h?.[22]))) {
        r.daStun?.(p, Math.max(1, int((hurt / 4))))
        put(p?.ctx, "can", false)
      } else {
        if (p?.injure) {
          p?.gotoAndStop?.("man")
          p?.up?.r_arm?.gotoAndStop?.(p?.gun_array?.[p?.gun_point])
          p.injure = false
        }
      }
    }
    p.flash = int(h?.[24])
    p.hits = int(h?.[25])
    p.pickups = int(h?.[26])
    if (!p?.live) {
      r.coCancel?.(p)
    }
    r.coLoad?.(p)
    return p
  }

  // A water bob can change stand into a falling jump between two
  // consecutive guest steps. Accept a real jump edge during that short
  // descent on the first available standing step. No synthetic motion,
  // timer repeats, or changes to the keys reported back to the host.
  function daWaterTap(p) {
    if (!p?.in_water || p?.injure || p?.caught || !p?.ctx?.can || (r.stages != 1) || (r.stages_section != 1)) {
      p.daWetPress = -1
      return false
    }
    if ((p?.press & 4) != 0) {
      p.daWetPress = (((p?.states == "jump") && (p?.yspeed >= 0)) ? (p?.pseq + 3) : -1)
      return false
    }
    if ((p?.daWetPress != null) && (p?.pseq <= p?.daWetPress)) {
      if (p?.states == "stand") {
        p.daWetPress = -1
        put(p?.ctx, "jump", false)
        return true
      }
      if ((p?.states != "jump") || (p?.yspeed < 0)) {
        p.daWetPress = -1
      }
    }
    return false
  }

  function daStatus(p, h) {
    let output, i
    output = [int(h?.[0]), int(h?.[1]), int(h?.[2]), int(h?.[3]), int(h?.[4]), int(h?.[5]), p?.pseq, Math.round((p?._x * 10)), Math.round((p?._y * 10)), p?.gun_point, p?.shots, p?.keys, r.daMode?.(p), r.daN?.(Math.round((p?.up?.r_arm?._rotation * 10))), r.daN?.(p?.up?._xscale), int(p?.ax), int(p?.ay), ((p?.ctx?.can ? 1 : 0) + (p?.in_water ? 2 : 0) + (p?.jumper!=null ? 4 : 0)), r.daN?.((p?.xspeed * 10)), r.daN?.((p?.yspeed * 10))]
    i = 0
    while (i < 6) {
      output?.push?.(r.daN?.(p?.gun_amr?.[i]?.[0]))
      i += 1
    }
    output?.push?.(r.daN?.(p?.g?._yscale))
    r.daAttachFeet?.(p, output)
    return output?.join?.(",")
  }

  // Ease the guest's visible horizontal scroll only. No buffered input
  // or extra frame of physics. A hit, projectile or collision always sees
  // the latest host snapshot. Carry and wall pushes do not count as a pan.
  function daMapRoom(side, camera) {
    let m, column, room, key, tile, overlap, k
    m = r.main
    if ((r.stages == 4) && (r.stages_section == 1)) {
      // In the multi-axis valley the original unloads a whole column
      // at the grid crossing. Use only the current two columns.
      column = Math.floor((-camera / 590))
      if (side == 1) {
        return Math.floor(((-590 * column) - camera))
      }
      return Math.floor((camera + Math.min(1180, (590 * (column + 1)))))
    }
    room = 0
    // Check both the column touching the exposed edge and, if needed,
    // its neighbour. Never stretch or invent a previously unloaded tile.
    for (key of names(m?.bg)) {
      tile = m?.bg?.[key]
      if ((tile?.frameSeen == r.renderId) && tile?._visible) {
        overlap = (-side * (tile?._x + camera))
        if ((overlap >= 0) && (overlap <= 590)) {
          room = Math.max(room, overlap)
        }
      }
    }
    if (room < 120) {
      for (k of names(m?.bg)) {
        tile = m?.bg?.[k]
        if ((tile?.frameSeen == r.renderId) && tile?._visible) {
          overlap = (-side * (tile?._x + camera))
          if ((overlap > room) && (Math.abs(((overlap - room) - 590)) < 0.1)) {
            room = overlap
            break
          }
        }
      }
    }
    return Math.floor(Math.max(0, Math.min(120, room)))
  }

  function daScrollEase(p, camera) {
    let side, valley, gap, a, carried, want, edge, room
    side = r.daScrollDir
    if ((p?.daLastCamera == null) || (side != p?.daLastDirection)) {
      return 0
    }
    valley = ((r.stages == 4) && (r.stages_section == 1) && (camera <= 0) && (camera >= -1180))
    if (valley) {
      side = (((p?.daLastCamera + p?.daLook) > camera) ? 1 : -1)
    } else {
      if ((Math.abs(side) != 1) || ((side * camera) > 0)) {
        return 0
      }
    }
    gap = (side * (p?.daLastCamera - camera))
    if (((gap < 0) && !valley) || ((gap + (side * p?.daLook)) <= 32) || !p?.live || p?.caught || (p?.daDeck > 0) || p?.daMounted || (r.daPan != 0)) {
      return 0
    }
    a = r.daLeader
    if ((a == null) || (a?.frameSeen != r.renderId) || !a?._visible || (a?._alpha <= 0)) {
      return 0
    }
    if ((r.stages == 2) && (r.stages_section == 7) && ((r.player_max_x - r.player_min_x) == 30)) {
      return 0
    }
    if ((r.stages == 4) && (r.stages_section == 24)) {
      return 0
    }
    // A camera and rider advancing together are already steady on screen.
    carried = Math.min(Math.max(0, gap), Math.max(0, (side * (p?._x - p?.daLastFoot))))
    want = Math.floor((((gap + (side * p?.daLook)) - carried) - 32))
    if (want <= 0) {
      return 0
    }
    edge = ((side == 1) ? ((575 - camera) - Math.max(p?._x, a?._x)) : ((Math.min(p?._x, a?._x) + camera) - 21))
    if (edge <= 0) {
      return 0
    }
    // The stock AVM1 Math.min implementation accepts only two values.
    room = Math.max(0, Math.min(120, r.daMapRoom?.(side, camera)))
    return (side * Math.floor(Math.min(want, Math.min(edge, room))))
  }

  // The 3-8 switch is at y=74 and there is another genuine platform at
  // y=18. Do not shorten an early jump. At the mouth of the shaft only,
  // reveal up to 128 px of the adjacent, passive artwork behind the scene.
  // It lives outside main, with no collision, entity id or switch callback.
  // As soon as the actual upper tile arrives it is the only one drawn.
  // Use only its available height while unwinding a high jump.
  function daTreeView(p, worldY) {
    let m, entering, cap, want, base, key, tile, art
    m = r.main
    // While the shaft is entering from the right a fast jumper can
    // already reach this tile. Keep the real 52/53 seam in world space.
    // Require the lower tile and the foot inside it before previewing.
    entering = ((worldY == 0) && (m?._x > -1180) && (m?._x <= -1152) && (p?._x >= 1208))
    if (((m?._x != -1180) && !entering) || (worldY < 0) || (worldY >= 400) || (r.daLeader?.frameSeen != r.renderId)) {
      return 0
    }
    cap = Math.min(128, ((374 - r.daLeader?._y) - worldY))
    want = Math.min(cap, Math.max(((64 - p?._y) - worldY), (r.daN?.(p?.daPanY) - 9)))
    if (want <= 0) {
      return 0
    }
    base = false
    for (key of names(m?.bg)) {
      tile = m?.bg?.[key]
      if ((tile?.frameSeen == r.renderId) && (tile?.linkId == 7201) && tile?._visible && (tile?._x == 1180)) {
        if ((tile?._currentframe == 53) && (tile?._y == -400)) {
          return Math.min(want, (400 - worldY))
        }
        if ((tile?._currentframe == 52) && (tile?._y == 0)) {
          base = true
        }
      }
    }
    if (!base || (worldY != 0)) {
      return 0
    }
    if (r.daTreeTop == null) {
      art = r.daBehind?.attachMovie?.(r.assets?.[7201], "top", 1)
      r.daTreeTop = art
      art?.gotoAndStop?.(53)
      put(art?.g, "_visible", false)
      art._visible = false
    }
    art = r.daTreeTop
    if ((art == null) || (art?._currentframe != 53)) {
      return 0
    }
    art._x = (1180 + m?._x)
    art._y = (want - 400)
    art._visible = true
    return want
  }

  // The jump timeline has already advanced when the player takes aim.
  // Read this step's vertical offset before stock gameControl03 samples
  // the cursor. The camera commits it only after movement and collision.
  function daClimbOffset(p, worldY, leader) {
    let previous, eased, shift
    if (worldY <= 0) {
      return 0
    }
    previous = r.daN?.(p?.daPanY)
    eased = (previous + Math.max(-9, Math.min(9, (0 - previous))))
    shift = r.coClimbShift?.((p?._y + worldY), worldY, leader, r.daScrollDir, eased, r.daStairTop)
    if ((p?.daStoppedFoot != null) && (leader == null) && (worldY == 1600) && (r.stages == 3) && (r.stages_section == 8) && (r.daScrollDir == 1)) {
      if ((p?.states == "jump") && (p?.yspeed > 0) && (Math.abs((p?.daStoppedFoot - p?._y)) <= 0.1)) {
        return Math.max(-208, Math.min(shift, ((378 - p?._y) - worldY)))
      }
    }
    return shift
  }

  // Valley 4-1. A local uphill step can arrive before the next camera
  // packet. Show only the already loaded top row across all visible columns.
  // This changes the view and pointer together, never the world coordinates.
  function daValleyView(p, worldY) {
    let a, want, m, col, row, cap, left, right, key, tile
    a = r.daLeader
    if (!p?.live || p?.caught || (r.daScrollDir != -2) || (worldY >= 0) || (a == null) || (a?.frameSeen != r.renderId) || !a?._visible) {
      return 0
    }
    want = Math.max(((62 - p?._y) - worldY), (r.daN?.(p?.daPanY) - 9))
    // The local presenter allows a 100 px offset, using integer camera
    // coordinates. Keep the measured offset inside that range even at
    // opposite rounding edges. Preserve the existing packet contract.
    want = Math.min(want, Math.min(98, ((374 - a?._y) - worldY)))
    want = Math.min(want, ((378 - p?._y) - worldY))
    if (want <= 0) {
      return 0
    }
    m = r.main
    col = (Math.floor((-m?._x / 590)) * 590)
    row = (Math.floor((-worldY / 400)) * 400)
    cap = Math.min(want, (-row - worldY))
    if (cap <= 0) {
      return 0
    }
    left = false
    right = ((col + m?._x) == 0)
    for (key of names(m?.bg)) {
      tile = m?.bg?.[key]
      if ((tile?.frameSeen == r.renderId) && tile?._visible && (tile?._y == row)) {
        if (tile?._x == col) {
          left = true
        }
        if (tile?._x == (col + 590)) {
          right = true
        }
      }
    }
    return ((left && right) ? cap : 0)
  }

  function daPointerOffset(p, worldY) {
    let tree, leader, lift
    if ((r.stages == 4) && (r.stages_section == 1)) {
      return r.daValleyView?.(p, worldY)
    }
    tree = ((r.stages == 3) && (r.stages_section == 8))
    if (tree || ((r.stages == 3) && (r.stages_section == 15)) || r.coStairRoom?.()) {
      leader = ((r.daLeader?.frameSeen == r.renderId) ? r.daLeader?._y : null)
      lift = r.daClimbOffset?.(p, worldY, leader)
      if (tree && (lift >= 0)) {
        return r.daTreeView?.(p, worldY)
      }
      return lift
    }
    return r.daN?.(p?.daPanY)
  }

  // If a newer landing is behind a solid wall but the host still sees the
  // previous jump, a safe sweep can fail. For the brief discrepancy let the
  // local view lag the shared pan, never slide the actor through a wall.
  function daFrameLocal(p, worldX, worldY, sampled, aimLift) {
    let m, shift, screen, shiftY, n, stair, tower, sy, leader, moved
    m = r.main
    shift = r.daN?.(r.daPan)
    if (!p?.live) {
      shift = 0
    } else {
      if (shift != 0) {
        shift += Math.max(-9, Math.min(9, (0 - shift)))
      }
      screen = (p?._x + worldX)
      shift = Math.min((575 - screen), Math.max((21 - screen), shift))
      shift = Math.max(-168, Math.min(168, Math.min(Math.max(0, (0 - worldX)), shift)))
    }
    r.daPan = shift
    p.daLook = r.daN?.(p?.daLook)
    p.daLastCamera = worldX
    p.daLastFoot = p?._x
    p.daLastDirection = r.daScrollDir
    if ((shift != 0) || !p?.live || p?.caught) {
      p.daLook = 0
    } else {
      if (p?.daLook != 0) {
        p.daLook = Math.min((575 - screen), Math.max((21 - screen), p?.daLook))
      }
    }
    m._x = ((worldX + shift) + p?.daLook)
    // Offset only the displayed view for a few frames at a climbing edge.
    // Do not move the foot, collision mask or authoritative camera.
    shiftY = 0
    n = r.stages_section
    stair = r.coStairRoom?.()
    tower = (((r.stages == 3) && ((n == 8) || (n == 15))) || stair)
    if (p?.live && tower && (worldY > 0)) {
      sy = (p?._y + worldY)
      leader = ((r.daLeader?.frameSeen == r.renderId) ? r.daLeader?._y : null)
      shiftY = r.daClimbOffset?.(p, worldY, leader)
      if (stair && (r.daScrollDir == -2) && (leader != null)) {
        r.coStairStop?.(p, p?.daStepX, p?.daStepY, ((52 - worldY) - shiftY))
      }
      // Once a real fall has crossed the host's recovery boundary, keep
      // the last part visible during the return trip. Never invent a ledge,
      // cancel gravity, let the player jump or conceal the crossing from
      // the host. A stalled connection may delay this for at most 24 ticks.
      if (!stair && (leader != null) && (sy > 405) && (p?.states == "jump") && (p?.yspeed > 0)) {
        p.daFallWait = (r.daN?.(p?.daFallWait) + 1)
        if ((p?.daFallWait <= 24) && ((sy + shiftY) > 382)) {
          moved = r.coSweep?.(p, Math.min(64, Math.min((sy - 405), ((sy + shiftY) - 382))), -1, true)
          p.ay -= moved
        }
      } else {
        p.daFallWait = 0
      }
    }
    // Stock controls may move the foot by a stair after aiming. Use
    // the post-walk position for physics above. For this display commit
    // the camera already used by the weapon, even on a change of floor.
    if (p?.live && tower && sampled) {
      shiftY = aimLift
    } else {
      if (p?.live && (r.stages == 4) && (n == 1)) {
        shiftY = (sampled ? aimLift : r.daValleyView?.(p, worldY))
      } else {
        if (p?.live && (r.stages == 3) && (n == 8) && (shiftY >= 0)) {
          shiftY = r.daTreeView?.(p, worldY)
        } else {
          if (r.daTreeTop != null) {
            put(r.daTreeTop, "_visible", false)
          }
        }
      }
    }
    if ((r.daTreeTop != null) && r.daTreeTop?._visible) {
      put(r.daTreeTop, "_x", (1180 + m?._x))
    }
    p.daPanY = shiftY
    m._y = (worldY + shiftY)
  }

  function daSend(p, h) {
    let pose, fx, msg
    pose = []
    fx = []
    r.coLayer?.(pose, r.main, 4)
    r.coLayer?.(fx, r.main?.effects, 5)
    msg = ((((((((r.daStatus?.(p, h) + ":") + pose?.join?.("#")) + ":") + fx?.join?.("#")) + ":") + r.daEvents?.join?.(";")) + ":") + r.daFxSounds?.join?.(","))
    r.daEvents = []
    r.daFxSounds = []
    port.c2view(r.last, r.missing, msg, ((((r.coDescribe?.(p) + "|") + int(r.main?._x)) + "|") + int(r.main?._y)), r.ctxErrors, r.daLost)
  }

  function daAdvanceShots() {
    let fresh, axis, j, newborn, speed, before, pending, i, bullet
    // Birth frame has no onEnterFrame callback yet. Translate the muzzle
    // once, without adding a free step of flight or a second hit test.
    fresh = r.daFreshShots
    r.daFreshShots = []
    if (r.active_object_speed != 0) {
      axis = Math.abs(r.daScrollDir)
      j = 0
      while (j < fresh?.length) {
        newborn = fresh?.[j]
        if ((newborn?._parent != null) && (newborn?.daScheduled != true)) {
          if (axis == 1) {
            newborn._x += r.active_object_speed
          }
          if (axis == 2) {
            newborn._y += r.active_object_speed
          }
        }
        j += 1
      }
    }
    // shootAction culls by screen position BEFORE applying its normal
    // speed. Carry live rounds through any skipped scroll frames first.
    // Leave a single authored step to the original collision callback.
    speed = r.active_object_speed
    before = r.daBeforeMove
    r.active_object_speed = (speed - before)
    pending = r.daNextShots
    r.daNextShots = []
    i = 0
    while (i < pending?.length) {
      bullet = pending?.[i]
      if ((bullet?._parent != null) && (bullet?.onEnterFrame == r.coShootStep) && (bullet?.daScheduled == true)) {
        bullet.daScheduled = false
        if (before != 0) {
          if (axis == 1) {
            bullet._x += before
          }
          if (axis == 2) {
            bullet._y += before
          }
        }
        r.coApplyShot?.apply?.(bullet, [])
      }
      i += 1
    }
    r.active_object_speed = speed
  }

  // On the first moving-train packet the unforced deck sweep stores the
  // FULL delivered displacement in enemy_xspeed. The next forced sweep has
  // already moved the actor and mask together. Retaining that earlier step
  // makes moveX_action probe the forward wall even while walking backwards.
  // Consume only this carry on the same visible train. The original walk
  // still decides wall, foot, jump, aim and shot behavior.
  function daTrainStep(p) {
    let d
    if (!p?.live || p?.caught || p?.injure || p?.in_water || !p?.daMounted || !(p?.daDeck > 0) || !(p?.enemy_xspeed > 0)) {
      return
    }
    d = r.views?.[("v" + p?.daDeck)]
    if ((d != null) && (d?.coUid == p?.daDeck) && (d?.linkId == 6343) && d?.daForced && d?.daCarrier && (d?.frameSeen == r.renderId)) {
      p.enemy_xspeed = 0
    }
  }

  // The local simulation owns control and pose. Only apply the visual part of
  // the host's discarded body. An empty field is a tick with no new sample.
  function daHurtPaint(p, row) {
    let v, cf
    if (!p?.live || (row == null) || (row == "")) {
      return
    }
    v = row?.split?.(";")
    if (v?.length == 2) {
      r.viewBone?.(p, v?.[1]?.split?.(","))
    } else {
      if (p?.hasColor) {
        cf = new Color(p)
        cf?.setTransform?.({"ra": 100, "rb": 0, "ga": 100, "gb": 0, "ba": 100, "bb": 0, "aa": 100, "ab": 0})
        p.hasColor = false
      }
    }
    p._alpha = int(v?.[0])
  }

  function daAdvance(args) {
    let lines, h, m, p, cx, cy, contacts, k, d, rim, edge, sampled, aimLift, mouse, left, right, tap, rawKeys, coords
    r.daInsideStep = true
    lines = args?.[1]?.split?.(":")
    h = lines?.[0]?.split?.(",")
    m = r.main
    r.clock += 1
    p = r.daSync?.(h, int(args?.[3]))
    cx = (Number(h?.[15]) / 10)
    cy = (Number(h?.[16]) / 10)
    // No new scenery means no additional transport for a local projectile.
    // The projectile's own flight continues on every local tick.
    r.active_object_speed = 0
    r.daBeforeMove = 0
    if (args?.[2] != "") {
      // Preserve the host's actual camera for motion and aim. Only the
      // final display should include the small independent shock offset.
      r._x = (m?._x - cx)
      r._y = (m?._y - cy)
      m._x = cx
      m._y = cy
      contacts = r.daTargetsLocal?.(lines?.[1], p)
      r.daSettleContacts?.(p, contacts)
    } else {
      m._x = cx
      m._y = cy
    }
    // The elephant alternates whole and half-pixel positions. The header
    // rounds both ends out, so a 100 px fence can be reported as 101 px.
    // Recover the exact edges from the same visible, active mount. Keep
    // both limits intact elsewhere, including approach and dismount.
    if ((r.stages == 3) && (r.stages_section == 7) && ((r.player_max_x - r.player_min_x) == 101)) {
      k = 0
      while (k < r.daCars?.length) {
        d = r.daCars?.[k]
        if ((d?.linkId == 6379) && d?.daForced && (d?.frameSeen == r.renderId) && ((d?._x * 2) == (r.player_max_x + r.player_min_x))) {
          r.player_min_x = (d?._x - 50)
          r.player_max_x = (d?._x + 50)
          break
        }
        k += 1
      }
    }
    r.daAdvanceShots?.()
    // A native jump advances on the clip timeline, before input. Restrict
    // only the new upward travel. Leave enough room to land on the 18 px
    // shelf and reserve the top of the common screen higher in the shaft.
    if (p?.live && (r.stages == 3) && (r.stages_section == 8) && (cx == -1180) && (cy >= 0) && (p?.states == "jump") && (p?.yspeed < 0) && !p?.injure && !p?.caught) {
      rim = Math.max(3, Math.min(48, (cy - 352)))
      edge = (rim - cy)
      if (r.daLeader?.frameSeen == r.renderId) {
        edge = Math.max(edge, (r.daLeader?._y - 310))
      }
      if (p?._y < edge) {
        r.coStairStop?.(p, p?._x, p?._y, Math.min(edge, (p?._y + Math.min(18, (1 - p?.yspeed)))))
      }
    }
    sampled = false
    aimLift = 0
    if (r.daTreeTop != null) {
      put(r.daTreeTop, "_visible", false)
    }
    r.coInput?.(p, args?.[0])
    mouse = (int(args?.[0]?.split?.(",")?.[7]) == 1)
    if (p?.live && (p?.daFatal > r.daDoneEvent)) {
      r.coCancel?.(p)
    } else {
      if (p?.live) {
        // The owner moves through the authoritative camera's world, never
        // changes the camera or triggers the transition by moving past 1P.
        left = Math.max((21 - m?._x), r.player_min_x)
        right = Math.min((575 - m?._x), r.player_max_x)
        if (p?._x < left) {
          r.daWallPush?.(p, left)
        }
        if (p?._x > right) {
          r.daWallPush?.(p, right)
        }
        p.daStepX = p?._x
        p.daStepY = p?._y
        p.daLook = r.daScrollEase?.(p, cx)
        if (mouse) {
          // Convert the actual local cursor once, after moving the
          // platform and before the original weapon reads the aim.
          p.ax -= (r.daPan + p?.daLook)
          sampled = true
          aimLift = r.daPointerOffset?.(p, cy)
          p.ay -= aimLift
        }
        tap = r.daWaterTap?.(p)
        rawKeys = p?.keys
        if (tap) {
          p.keys = (rawKeys | 4)
        }
        if ((r.stages == 3) && (r.stages_section == 16)) {
          r.daTrainStep?.(p)
        }
        r.coStep?.(p)
        if (tap && p?.live) {
          p.keys = rawKeys
        }
        if (r.stages >= 3) {
          r.daDropBounds?.(p)
        }
        if ((r.stages == 1) && (r.stages_section == 3) && (p?._x > right)) {
          r.daWallPush?.(p, right)
        }
      }
    }
    r.daFrameLocal?.(p, cx, cy, sampled, aimLift)
    if (mouse && p?.live) {
      coords = args?.[0]?.split?.(",")
      p.ax = (int(coords?.[3]) - m?._x)
      p.ay = (int(coords?.[4]) - m?._y)
    }
    r.daHurtPaint?.(p, args?.[4])
    r.daSend?.(p, h)
    r.daInsideStep = false
  }

  Object.assign(r, {
    daBoot, daSound, daAbandon, daReequip, daSpawn, daStun,
    daReseat, daSync, daWaterTap, daStatus, daMapRoom, daScrollEase,
    daTreeView, daClimbOffset, daValleyView, daPointerOffset, daFrameLocal, daSend,
    daAdvanceShots, daTrainStep, daHurtPaint, daAdvance,
  })
}
