import {travelHint} from './interactions.js'

export default function install({r, Math, int, kind, remove, put, port}) {

  function coFinish(result) {
    if (r.ending != 0) {
      return
    }
    r.ending = result
    r.game_paused = true
    r.finishes += 1
    r.coCancel?.(r.main?.player)
    r.coCancel?.(r.main?.coopPlayer)
  }

  function coDescribe(p) {
    let n, gun, ammo
    n = p?.gun_point
    gun = p?.gun_array?.[n]
    ammo = p?.gun_amr?.[n]
    return [int(p?._x), int(p?._y), p?.ctx?.hp, p?.respawn, n, gun, ammo?.[0], ammo?.[1], int(p?.ax), int(p?.ay), p?.shots, p?.hits, p?.guard, p?.pseq, p?.states, p?.pickups, int(p?.up?.r_arm?._rotation), int(p?.up?._xscale), p?.ctx?.can, p?.deaths, p?.stuck, p?.heals, p?.keys, p?.flash, p?.ctx?.max]?.join?.(",")
  }

  // The first three rocket sections have independently destructible pieces.
  // The parent blood field remains at 100% until the last piece breaks.
  function coBossFraction(c, phase) {
    let left, i, piece, share
    if ((phase <= 0) || (phase == 4) || !c?.enemy_parts) {
      return (c?.blood / c?.org_blood)
    }
    left = 0
    i = 1
    while (i <= c?.enemy_parts) {
      piece = c?.[("g" + i)]
      if ((piece != null) && piece?.live && (piece?.blood > 0)) {
        left += piece?.blood
      }
      i += 1
    }
    if (phase == 3) {
      share = (left / ((c?.org_blood * 0.2) * c?.enemy_parts))
      return (((c?.enemy_parts == 6) ? 0.5 : 0) + (share * 0.5))
    }
    share = (left / (c?.org_blood * 0.933))
    return ((phase == 1) ? (0.5 + (share * 0.5)) : share)
  }

  function coState() {
    let m, boss, ratio, phase, arrow, sign, ax, ay, pair, sign2, ax2, ay2, group
    m = r.main
    boss = r.bossRef
    ratio = 0
    phase = 0
    if ((boss != null) && boss?.live && (boss?.org_blood > 0) && (boss?.blood > 0)) {
      if (boss?.linkLabel?.indexOf?.("敌人_BOSS4_") == 0) {
        phase = int(boss?.linkLabel?.substr?.(9, 1))
      }
      ratio = Math.max(1, Math.min(1000, Math.ceil((1000 * r.coBossFraction?.(boss, phase)))))
    }
    arrow = r.arrowRef
    sign = 0
    ax = 0
    ay = 0
    if ((arrow != null) && (arrow?._parent != null) && (arrow?.coDir != undefined) && arrow?._visible) {
      sign = arrow?.coDir
      ax = int(arrow?._x)
      ay = int(arrow?._y)
    }
    pair = r.arrowPair
    sign2 = 0
    ax2 = 0
    ay2 = 0
    if ((pair != null) && (pair?._parent != null) && (pair?.coDir != undefined) && pair?._visible) {
      sign2 = pair?.coDir
      ax2 = int(pair?._x)
      ay2 = int(pair?._y)
    }
    const hint=sign2?null:travelHint(r)
    const guard=r.guardGuide?.(!sign&&!sign2&&!hint&&!ratio)
    const cue=hint||guard
    if(cue){sign2=cue[0];ax2=int(cue[1]);ay2=int(cue[2])}
    group = [r.clock, r.stages_section, int(m?._x), int(m?._y), r.epoch, r.ending, r.game_score, r.stack?.length, r.ctxErrors, r.unknownHp, r.intercepts, r.impacts, r.pins, int(r.pushed), r.clamps, r.rescues, r.crossings, r.finishes, r.stages_part, r?.[((("allow_area_array_" + r.stages) + "_") + r.stages_section)], r.mapTicks, r.game_paused, r.stages, r?.[((("stg_direct_" + r.stages) + "_") + r.stages_section)], ratio, sign, ax, ay, sign2, ax2, ay2, phase, r.game_diff_level, ((r.exiting && (m?.player?.live || m?.coopPlayer?.live)) ? 1 : 0)]
    return ((((group?.join?.(",") + "|") + r.coDescribe?.(m?.player)) + "|") + r.coDescribe?.(m?.coopPlayer))
  }

  function coOutput() {
    if (r.daEnabled?.() && r.streaming) {
      return ((r.coState?.() + "|") + r.daHeader?.())
    }
    return r.coState?.()
  }

  function coRender() {
    return ""
  }

  function coExtra(c) {
    return
  }

  // The 4-23 boss ends its attacks on 50, 82 and 142. Crossing
  // the next separator without its native callback can remove the
  // original damage sensors. Keep a playing attack at the exact frame
  // when an idle input arrives. Never play an idle or destroyed tank.
  function coHoldAttack() {
    let tank, f
    tank = r.bossRef
    if ((tank?.linkId == 7879) && tank?.live) {
      f = tank?._currentframe
      if (((f >= 18) && (f < 50)) || ((f >= 52) && (f < 82)) || ((f >= 84) && (f < 142))) {
        tank?.stop?.()
        r.heldTank = tank
      }
    }
  }

  // Single-player C2 already routes weapon damage, projectiles and ammo
  // consumption through these switches. The authoritative client sets one
  // validated mask for both characters. Remote input never selects options.
  function coSetRules(raw) {
    let bits
    bits = int(raw)
    if (isNaN(bits) || (bits < 0) || (bits > 7)) {
      bits = 0
    }
    r.coRuleMask = bits
    r.game_god = ((bits & 1) != 0)
    r.game_powerup = ((bits & 2) != 0)
    r.game_infiammo = ((bits & 4) != 0)
  }

  // In 3-16 the train can leave while an older 2P jump is still in
  // transit. Rebase only its drawing on the same scroll as the guest's
  // shots. This never grants a landing or deflects a collision.
  function coUnshiftPassenger(p) {
    let dx
    dx = p?.daDrawingX
    if ((dx == null) || (dx == 0)) {
      return 0
    }
    if ((p?.up == p?.daUpper) && (Math.abs((p?.up?._x - p?.daUpperAfter)) < 0.1)) {
      put(p?.up, "_x", p?.daUpperX)
    }
    if ((p?.down == p?.daLower) && (Math.abs((p?.down?._x - p?.daLowerAfter)) < 0.1)) {
      put(p?.down, "_x", p?.daLowerX)
    }
    p.daUpper = null
    p.daLower = null
    p.daDrawingX = 0
    return dx
  }

  function coTrainFirstFoot(p, ride) {
    let start, observed
    if ((r.stages != 3) || (r.stages_section != 16) || !p?.daSeenRoof || p?.injure || p?.caught || p?.in_water) {
      return false
    }
    if ((p?.daSeenSeq != r.daSeq) || (p?.daSeenSeq != p?.pseq) || (p?.daSeenEpoch != r.epoch) || (p?.daSeenLife != p?.deaths) || (p?.daSeenReset != r.daReset)) {
      return false
    }
    // 1P can start the train on its timeline before the first forced
    // daRemember. Require the unforced contact from this same train.
    if (!ride?.can_move_targeter || (r.daTargets?.[p?.daDeck] != ride) || ((r.clock - p?.daSeenTick) > 64)) {
      return false
    }
    start = ((ride?.daStartTick == null) ? r.clock : ride?.daStartTick)
    if (p?.daSeenTick >= start) {
      return false
    }
    observed = r.daHistoryAt?.(ride, p?.daSeenTick)
    return ((observed != null) && !observed?.[4])
  }

  function coPassengerX(p) {
    let m, d, tick, old, frame, target
    m = r.main
    d = r.active_map_drawer
    if ((d?.linkId != 6343) || !d?.just_move_targeter || !(d?.instanceId > 0)) {
      return
    }
    if ((p?.daSeenSeq != r.daSeq) || (p?.daSeenEpoch != r.epoch) || (p?.daSeenLife != p?.deaths) || (p?.daSeenReset != r.daReset)) {
      return
    }
    tick = p?.daSeenTick
    if ((tick == null) || (tick >= d?.daStartTick) || ((r.clock - tick) > 64)) {
      return
    }
    old = r.daHistoryAt?.(d, tick)
    frame = r.daScrollFrame?.[(tick % 70)]
    if ((old == null) || old?.[4] || (frame == null) || (frame?.[0] != tick)) {
      return
    }
    // The host may already have re-anchored a historical foothold or
    // pushed the actor at a wall. Reconstruct from the original pose.
    target = (p?.daSeenX + ((r.daScrollX - frame?.[1]) / 10))
    target = Math.max((21 - m?._x), Math.min((575 - m?._x), target))
    if (Math.abs((target - p?._x)) <= 360) {
      return target
    }
  }

  function coShowPassenger(p) {
    let target, dx
    if (!p?.live || p?.injure || p?.caught || (p?.up == null) || (p?.down == null) || (p?._xscale != 100) || (p?._rotation != 0)) {
      return
    }
    target = r.coPassengerX?.(p)
    if (target == null) {
      return
    }
    dx = (Math.round(((target - p?._x) * 20)) / 20)
    if (dx == 0) {
      return
    }
    p.daUpper = p?.up
    p.daUpperX = p?.up?._x
    put(p?.up, "_x", p?.up?._x + dx)
    p.daUpperAfter = p?.up?._x
    p.daLower = p?.down
    p.daLowerX = p?.down?._x
    put(p?.down, "_x", p?.down?._x + dx)
    p.daLowerAfter = p?.down?._x
    p.daDrawingX = dx
  }

  function coTick() {
    let m, a, b, ride, rx, board, shift, message, cmd, saved, owned, old, previousY, focus, sy, need
    m = r.main
    a = m?.player
    b = m?.coopPlayer
    if ((r.stack?.length != 0) || (r.active != null)) {
      r.ctxErrors += 1
    }
    // The river scroll runs between the map callback and this capture.
    // Check before both render passes, while input still uses this camera.
    if (r.streaming && (r.stages == 1) && (r.stages_section == 1) && (b?.daRiver != null) && (r.ending == 0) && !r.game_paused) {
      r.coRiverView?.(a, b)
    }
    if (r.streaming && (r.stages == 1) && (r.stages_section == 2) && r.daEnabled?.()) {
      r.daHillView?.(a, b)
    }
    // A stock jumper can advance another 15 px on its own timeline
    // between ticks. Apply the drop bound before both display samples.
    if ((r.stages == 3) && (r.ending == 0)) {
      r.coShaftPair?.(a, b)
    }
    // The first boss advances on an independent timeline between the last
    // owner update and this capture. Resolve its current fence before either
    // the native pose or its metadata is published, even on a lost packet.
    if (r.streaming && (r.stages == 1) && (r.stages_section == 3) && (r.ending == 0) && !r.game_paused && b?.live) {
      if ((r.player_max_x != undefined) && (b?._x > r.player_max_x)) {
        r.daWallPush?.(b, r.player_max_x)
      }
    }
    // A scripted carrier may move on its own timeline after coCarrier.
    // Publish its latest position with the confirmed relative seat once.
    if (r.streaming && (r.stages >= 2) && r.daEnabled?.() && b?.live && (r.ending == 0) && !r.game_paused) {
      ride = r.active_map_drawer
      if (ride?.just_move_targeter && (ride?.instanceId > 0)) {
        // Switch only a validated, grounded contact to relative
        // travel. A free jumper or a reported gap has no deck id.
        if ((ride?.linkId == 6343) && (b?.daDeck == ride?.instanceId) && ((b?.states != "jump") || r.coTrainFirstFoot?.(b, ride))) {
          b.daMounted = true
        }
        if (b?.daMounted && (b?.daDeck == ride?.instanceId)) {
          rx = (ride?._x + b?.daOffX)
          if (ride?.linkId == 6343) {
            rx = Math.max((21 - m?._x), Math.min((575 - m?._x), rx))
          }
          if ((Math.abs((rx - b?._x)) <= 25) && ((rx + m?._x) >= 21) && ((rx + m?._x) <= 575)) {
            b.ax += (rx - b?._x)
            b._x = rx
          }
        }
        if ((r.player_max_x != undefined) && (b?._x > r.player_max_x)) {
          r.daWallPush?.(b, r.player_max_x)
        }
        if ((r.player_min_x != undefined) && (b?._x < r.player_min_x)) {
          r.daWallPush?.(b, r.player_min_x)
        }
      }
    }
    board = (r.streaming && (r.stages == 3) && (r.stages_section == 16))
    if (board) {
      shift = r.coUnshiftPassenger?.(b)
      message = port.c2frame(r.coOutput?.(), r.coRender?.(), shift)
    } else {
      message = port.c2frame(r.coOutput?.(), r.coRender?.())
    }
    if ((message == null) || (message == "")) {
      r.coCancel?.(a)
      r.coCancel?.(b)
      return
    }
    cmd = message?.split?.("|")
    r.streaming = (cmd?.[4] == "1")
    if ((cmd?.length > 5) && (cmd?.[5] != r.coRuleMask)) {
      r.coSetRules?.(cmd?.[5])
    }
    if (r.ending != 0) {
      return
    }
    if (cmd?.[2] == "pause") {
      if (!r.game_paused) {
        r.coHoldAttack?.()
        r.coDropInput?.(a)
        r.coDropInput?.(b)
        r.game_paused = true
      }
      return
    }
    if (r.game_paused) {
      r.game_paused = false
      if (r.heldTank != null) {
        saved = r.heldTank
        r.heldTank = null
        if ((saved == r.bossRef) && (saved?.linkId == 7879) && saved?.live) {
          saved?.play?.()
        }
      }
    }
    r.clock += 1
    // Send the old section with a departure flag for seven display steps.
    // Both peers keep receiving frames. Do not let enemies act during the fade.
    if (r.exiting && (a?.live || b?.live)) {
      if (r.coFade > 0) {
        r.coFade -= 1
        r.game_paused = true
        return
      }
      r.coDropInput?.(a)
      r.coDropInput?.(b)
      r.coTransition?.()
      return
    }
    if (cmd?.[3] != undefined) {
      r.coExtra?.(cmd?.[3])
    }
    if (r.ending != 0) {
      return
    }
    if ((r.stages == 4) && (r.stages_section == 8)) {
      r.coFlyTogether?.(a, b)
    }
    if ((r.stages == 4) && (r.stages_section == 24)) {
      r.coFlightStage?.(a, b)
    }
    r.coRecover?.(a, b)
    r.coRecover?.(b, a)
    if (cmd?.[2] == "resume") {
      r.coDropInput?.(a)
      r.coDropInput?.(b)
    } else {
      if (cmd?.[2] == "timeout2") {
        r.coDropInput?.(b)
      }
    }
    r.coInput?.(a, cmd?.[0])
    owned = (r.daEnabled?.() && r.streaming)
    if (owned) {
      r.daReceive?.(cmd?.[3])
      // The end flag can change during a hit callback, including on
      // an otherwise duplicate packet. Do not start another action.
      if (r.ending != 0) {
        return
      }
      r.daPending?.()
      if (r.ending != 0) {
        return
      }
      if (cmd?.[2] == "timeout2") {
        r.daExpire?.()
      }
      if ((r.daFxGrace > 0) && (r.clock >= r.daFxGrace)) {
        r.daFxGrace = 0
        r.daGhosts?.("", "")
      }
    } else {
      r.coInput?.(b, cmd?.[1])
    }
    old = a?._x
    previousY = a?._y
    if (a?.live) {
      r.coStep?.(a)
    }
    if (b?.live && !owned) {
      r.coStep?.(b)
    }
    if (r.coBridgeFall?.()) {
      r.coBridgeEdge?.(b)
    }
    if (r.stages == 3) {
      r.coShaftPair?.(a, b)
    }
    r.pinned = false
    if (a?.live || b?.live) {
      r.freezeY = m?._y
      r.freezeX = m?._x
      focus = r.active_map_drawer
      if ((kind(focus) != "movieclip") || (focus?._parent == null)) {
        focus = a?.live ? a : b
        r.active_map_drawer = "main.player"
      }
      // For the mountain camera, stock logic only pans at rest. A string
      // of jumps must not allow the actors to leave the top or bottom edge.
      if ((r.stages == 4) && (r.stages_section == 1)) {
        sy = (a?._y + m?._y)
        if ((sy < 72) || (sy > 362)) {
          r.coMoveY?.(Math.max(-14, Math.min(14, (200 - sy))))
        } else {
          if (owned && (r.stg_direct_4_1 == -2) && b?.live && !b?.caught && (sy < 344)) {
            // A runner can reach the upper edge of the mountain
            // before the leader has landed. Spend a single stock pan
            // step before drawing tiles, with 1P still fully visible.
            need = ((62 - b?._y) - m?._y)
            if (need > 0) {
              r.coMoveY?.(Math.min(14, Math.min(need, (344 - sy))))
            }
          }
        }
      }
      if (r.stages == 3) {
        r.coShaftPan?.(a)
      }
      if ((r.stages == 4) && owned) {
        r.coStairView?.(a, b, old, previousY)
      }
      r.sharedPan(focus,a,b)
      r.mapTicks += 1
      r.freezeY = m?._y
      r.freezeX = m?._x
      r.coClamp?.(a, b, old)
    } else {
      if (r.freezeX != undefined) {
        m._x = r.freezeX
        m._y = r.freezeY
      }
      r.coFrozenFloor?.(b)
    }
    if ((r.clock % 5) == 0) {
      r.coRetarget?.()
    }
    if ((r.clock % 4) == 0) {
      r.coMark?.(a)
      r.coMark?.(b)
    }
    if (board && owned && b?.live && (r.ending == 0) && (r.main?.coopPlayer == b)) {
      r.coShowPassenger?.(b)
    }
  }

  function coStartup() {
    let opts, st, sec, difficulty
    if (r._framesloaded < 100) {
      return
    }
    r.gotoAndStop?.("gaming")
    r.game_player_name = "COOP"
    r.game_player_sex = 1
    r.game_show_hints = false
    r.game_diff_level = 0
    r.gameMode = 1
    r.game_music_volume = 36
    r.game_sounds_volume = 60
    opts = port.c2config()
    r.playerSettings = null
    r.coSetRules?.(0)
    st = 1
    sec = 1
    if ((opts != null) && (opts != "")) {
      r.playerSettings = opts?.split?.(",")
      // C2 stores Easy / Normal / Hard as 0 / 1 / 2. Select it before
      // play_game so the authored background frames spawn the correct set.
      if (r.playerSettings?.length > 18) {
        difficulty = int(r.playerSettings?.[18])
        if ((difficulty == 1) || (difficulty == 2)) {
          r.game_diff_level = difficulty
        }
      }
      if (r.playerSettings?.length > 19) {
        r.coSetRules?.(r.playerSettings?.[19])
      }
      st = Math.max(1, Math.min(4, int(r.playerSettings?.[0])))
      sec = Math.max(1, Math.min(r.ends?.[st], int(r.playerSettings?.[1])))
    }
    if(r.openingSeat&&sec===1){
      // This isolated timeline has its own objects and random source. Only
      // level_start ends the opening. It never spawns a second battle.
      r.game_player_sex=r.openingSeat
      r.play_music=r.coSilent
      r.level_start=()=>{r.openingFinished=true}
      r.onEnterFrame=undefined
      r.play_game(st,1)
      r.game_player_sex=r.openingSeat
      if(r.game_UI)r.game_UI._visible=false
      return
    }
    r.play_game?.(st, sec)
    if (sec == 1) {
      r.main?.mission_start?.removeMovieClip?.()
      r.level_start?.()
    }
    put(r.game_UI?.dmgcheat, "_visible", false)
    put(r.game_UI?.life, "_visible", false)
    put(r.game_UI, "_visible", false)
    put(r.game_UI?.pasueBtns, "_visible", false)
    r.coRetarget?.()
    r.onEnterFrame = r.coTick
  }

  function coHooks() {
    let n, idx
    r.sbSendMessage = r.coSilent
    r.game_save_files = r.coSilent
    r.game_save_level_file = r.coSilent
    r.game_load_files = r.coSilent
    r.save_multiplier = r.coSilent
    r.save_survivor = r.coSilent
    r.upload_score = r.coSilent
    r.game_pause = r.coSilent
    r.baseSpawn = r.add_player
    r.add_player = r.coSpawn
    r.keys_areDown = r.coKeys
    r.shootControl = r.coSilent
    r.baseFire = r.start_shoot
    r.start_shoot = r.coStartShoot
    r.baseStop = r.stop_shoot
    r.stop_shoot = r.coEndShoot
    r.baseAmmo = r.adjust_current_amr
    r.adjust_current_amr = r.coAmmo
    r.adjust_life = r.coLife
    r.adjust_life1 = r.coLife
    r.adjust_life2 = r.coLife
    r.adjust_life2_inwater = r.coLife
    r.baseDie = r.player_die
    r.player_die = r.coDamage
    r.mission_failed = r.coSilent
    r.baseContact = r.enemy_killAction
    r.enemy_killAction = r.coContact
    r.kill_boss = r.coMission
    r.baseVehicle = r.enemy_move
    r.enemy_move = r.coVehicle
    r.baseCarrier = r.enemy_move_things
    r.enemy_move_things = r.coCarrier
    r.baseMove = r.move_maps
    r.move_maps = r.coMove
    r.baseMoveX = r.move_maps_x
    r.move_maps_x = r.coMoveX
    r.baseMoveY = r.move_maps_y
    r.move_maps_y = r.coMoveY
    r.baseFront = r.add_frontpic
    r.add_frontpic = r.coFront
    r.baseArrow = r.add_stage_arrow
    r.add_stage_arrow = r.coArrow
    r.baseHealth = r.add_enemy_boss_healthbar
    r.add_enemy_boss_healthbar = r.coBoss
    r.stage_move_restricter = r.coRestrict
    r.remove_move_restricter = r.coClearRestrict
    r.change_sceneAction = r.coAdvance
    n = 1
    while (n <= 61) {
      idx = (((n == 1) || (n == 2) || (n == 59)) ? 1 : 0)
      r.coScopeAttack?.(("doing_attack" + n), idx)
      n += 1
    }
    r.coScopeAttack?.("doing_attack1_shoot", 1)
    r.coScopeAttack?.("doing_attack2_shoot", 1)
    r.coScopeAttack?.("doing_attack59_check", 1)
    r.coScopeAttack?.("doing_attack59_release", 0)
  }

  function coFreezeKeys() {
    // Leave active projectiles and non-weapon timelines alone. On the
    // owner client, the native shooter can tick even before a fresh F.
    if (r.main != null) {
      if (r.daLocal) {
        r.coDropInput?.(r.main?.coopPlayer)
      } else {
        r.coDropInput?.(r.main?.player)
      }
    }
    return true
  }

  function coBoot() {
    port.on("coFreezeKeys", r, r.coFreezeKeys)
    r.ends = [0, 3, 7, 16, 24]
    r.stack = []
    r.walls = []
    r.active = null
    r.clock = 0
    r.epoch = 1
    r.ending = 0
    r.finishes = 0
    r.ctxErrors = 0
    r.unknownHp = 0
    r.impacts = 0
    r.intercepts = 0
    r.pushed = 0
    r.pins = 0
    r.clamps = 0
    r.rescues = 0
    r.crossings = 0
    r.mapTicks = 0
    r.daLocal = false
    r.coHooks?.()
    r.coCaptureInit?.()
    r.coOverlay?.()
    r.coRender = r.coScene
    r.onEnterFrame = r.coStartup
  }

  Object.assign(r, {
    coFinish, coDescribe, coBossFraction, coState, coOutput, coRender,
    coExtra, coHoldAttack, coSetRules, coUnshiftPassenger, coTrainFirstFoot, coPassengerX,
    coShowPassenger, coTick, coStartup, coHooks, coFreezeKeys, coBoot,
  })
}
