import {bounds,moveDeck} from './flight.js'
export default function install({r, Math, int, put}) {

  // Host owns the shared world. 2P's avatar is a kinematic proxy in these
  // sections. Never run a second weapon/physics step from a forwarded input.
  function daStart() {
    if (r.daSection != r.epoch) {
      r.daSection = r.epoch
      r.daAck = 0
      r.daSeq = 0
      r.daReplyLife = -1
      r.daReplyTick = -1
      r.daReplyWhen = -1
      r.daReplySeq = 0
      r.daReset = 0
      r.daRescueAt = -1
      r.daBagRev = 0
      if (r.daCredits == null) {
        r.daCredits = [0, 0, 0, 0, 0, 0]
      }
      r.daGrantMask = 0
      r.daCreditBook = {}
      r.daChangedSlot = [0, 0, 0, 0, 0, 0]
      r.daOldBag = r.daBag?.(r.main?.coopPlayer)
      r.daGuards = {}
      r.daTargets = {}
      r.daReceived = 0
      r.daRejected = 0
      r.daDeals = 0
      r.daHurts = 0
      r.daWorldBoot?.()
    }
  }

  function daWatchBag(p) {
    let values, idx, flags, j, credit, gain
    values = r.daBag?.(p)
    idx = 0
    flags = 0
    while (idx < 6) {
      j = (idx * 3)
      if ((values?.[j] != r.daOldBag?.[j]) || (values?.[(j + 1)] != r.daOldBag?.[(j + 1)]) || (values?.[(j + 2)] != r.daOldBag?.[(j + 2)])) {
        if (flags == 0) {
          // Keep only revisions between this pickup and its receipt.
          // These are cumulative actual credits, never full capacities.
          credit = r.daCredits
          put(r.daCreditBook, r.daBagRev, [credit?.[0], credit?.[1], credit?.[2], credit?.[3], credit?.[4], credit?.[5]])
        }
        flags = (flags | (1 << idx))
        // Credits describe only the actual inventory change. Keep a
        // monotone counter across section boundaries and retransmits.
        gain = (values?.[(j + 1)] - r.daOldBag?.[(j + 1)])
        if ((values?.[j] == r.daOldBag?.[j]) && (values?.[(j + 2)] == r.daOldBag?.[(j + 2)]) && (gain > 0)) {
          put(r.daCredits, idx, r.daCredits?.[idx] + gain)
        } else {
          // Do not charge an old weapon's shots to its replacement.
          put(r.daChangedSlot, idx, (r.daBagRev + 1))
        }
      }
      idx += 1
    }
    if (flags != 0) {
      r.daGrantMask = (r.daGrantMask | flags)
      r.daBagRev += 1
      r.daOldBag = values
    }
  }

  function daHeader() {
    let m, p, offset, low, high, u, hurt
    r.daStart?.()
    m = r.main
    p = m?.coopPlayer
    if (p?.caught) {
      p.daHeldThrough = r.clock
    }
    r.daWatchBag?.(p)
    if ((r.stages == 3) || ((r.stages == 4) && ((r.stages_section == 1) || (r.stages_section == 3))) || r.coStairRoom?.() || ((r.stages == 1) && (r.stages_section == 2))) {
      r.daStairTop = (r.coStairRoom?.() ? r.coStairLimit?.(m?.player) : 0)
      put(r.daCameras, (r.clock % 70), [r.clock, m?._y, m?.player?._y, r?.[((("stg_direct_" + r.stages) + "_") + r.stages_section)], r.daStairTop])
    }
    offset = r.daRideShift?.()
    low = ((r.player_min_x == undefined) ? -99999 : Math.floor((r.player_min_x + offset)))
    high = ((r.player_max_x == undefined) ? 99999 : Math.ceil((r.player_max_x + offset)))
    const limits=bounds(r,2)
    if(limits){low=Math.ceil(limits[0]);high=Math.floor(limits[1])}
    // A discarded pre-rescue pose still consumed its input sequence.
    // A replacement owner must start after that number. The displayed
    // body sequence remains the last applied pose, independently.
    u = [r.epoch, r.clock, r.stages_section, p?.deaths, r.daReset, r.daBagRev, r.daN?.(r.coRuleMask), r.game_diff_level, Math.round((p?.speed * 10)), p?.ctx?.hp, p?.ctx?.max, p?.respawn, p?.guard, Math.round((p?._x * 10)), Math.round((p?._y * 10)), Math.round((m?._x * 10)), Math.round((m?._y * 10)), p?.gun_point, p?.shots, Math.max(p?.pseq, r.daSeq), low, high, r.daAck, (((p?.ctx?.can ? 1 : 0) + (p?.caught ? 2 : 0)) + (4 * (r.daRescueAt + 1))), p?.flash, p?.hits, p?.pickups, r.daGrantMask]
    u = u?.concat?.(r.daOldBag)
    hurt = ((p?.unbreak ? 1 : 0) + (p?.injure ? (2 + (4 * r.daN?.(p?.mc?._currentframe))) : 0))
    u?.push?.(r.daDeals, r.daHurts, r.daRejected, r.daReceived, hurt)
    u = u?.concat?.([r.daWaitCount, r.daP1, r.daP2, r.daTimeouts, r.daSurvived])
    u = u?.concat?.(r.daRejections)
    u?.push?.(r.stages, r.daSeats, r.daRides, r.daEdges, r.daBlocked)
    u = u?.concat?.(r.daCredits)
    return ((u?.join?.(",") + ":") + r.daWorld?.())
  }

  // Only the camera has advanced past this recent, in-frame foothold.
  // An actual descent, water, injury or a different life is not eligible.
  function daHillPose(p, u, y) {
    let stamp, before
    p.daHillPose = null
    // The final grounded pose after a stun can still have controls off.
    // A powered jump can be the next packet already in flight.
    if (((int(u?.[17]) & 2) != 0) || (Number(u?.[19]) > 0)) {
      return
    }
    if (((int(u?.[17]) & 1) == 0) && ((int(u?.[12]) != 0) || (Number(u?.[19]) != 0))) {
      return
    }
    stamp = int(u?.[1])
    if ((stamp < 0) || (r.clock < stamp) || ((r.clock - stamp) > 24)) {
      return
    }
    before = r.daCameras?.[(stamp % 70)]
    if ((before == null) || (before?.[0] != stamp) || ((y + before?.[1]) < 0) || ((y + before?.[1]) > 400)) {
      return
    }
    p.daHillPose = {"tick": stamp, "at": r.clock, "seq": int(u?.[6]), "epoch": r.epoch, "life": p?.deaths, "reset": r.daReset, "y": y, "camera": before?.[1]}
  }

  // The stock hillside pan also runs between the movement and capture
  // callbacks. Bound the camera in both places. Never change either foot,
  // the aim, the map lock or the ordinary stuck/rescue countdown.
  function daHillView(a, b) {
    let m, by, pose, win, edge
    if (!a?.live || !b?.live || (r.ending != 0) || r.game_paused) {
      return
    }
    m = r.main
    by = (b?._y + m?._y)
    if (by <= 380) {
      b.daHillWindow = null
      return
    }
    if ((by <= 396) || b?.injure || b?.in_water || b?.caught || (r.stg_direct_1_2 != 1)) {
      return
    }
    pose = b?.daHillPose
    if ((pose == null) || (pose?.epoch != r.epoch) || (pose?.life != b?.deaths) || (pose?.reset != r.daReset)) {
      return
    }
    if ((pose?.seq != b?.pseq) || ((r.clock - pose?.at) > 4) || ((r.clock - pose?.tick) > 24)) {
      return
    }
    if ((Math.abs((pose?.y - b?._y)) > 0.25) || (m?._y <= (pose?.camera + 0.5))) {
      return
    }
    win = b?.daHillWindow
    if ((win == null) || (win?.epoch != r.epoch) || (win?.life != b?.deaths) || (win?.reset != r.daReset)) {
      win = {"epoch": r.epoch, "life": b?.deaths, "reset": r.daReset, "until": ((r.clock + Math.min(16, Math.max(4, r.daFlight))) - 1)}
      b.daHillWindow = win
    }
    if (r.clock > win?.until) {
      return
    }
    edge = Math.max((396 - b?._y), (59 - a?._y))
    if ((edge >= m?._y) || ((edge + b?._y) > 400) || ((m?._y - edge) > 32)) {
      return
    }
    m._y = edge
    put(r.front, "_y", edge)
    r.freezeY = edge
  }

  function daPose(b, rows) {
    let i, values
    i = 0
    while (i < rows?.length) {
      values = rows?.[i]?.split?.(",")
      if ((int(values?.[0]) >= 1) && (int(values?.[0]) <= 6)) {
        r.viewBone?.(b, values)
      }
      i += 1
    }
  }

  function daMirror(p, u, pose) {
    let m, x, y, landed, rising, stamp, before, crossing, camera, bankRise, liftLine, baseY, can, wet, forward, point, modes
    m = r.main
    x = (Number(u?.[7]) / 10)
    y = (Number(u?.[8]) / 10)
    // A vertical camera can advance a full jump while one owner packet
    // is in transit. Match the exact camera the owner used for this step.
    p.daVisibleUntil = 0
    if ((r.stages == 4) && (r.stages_section == 1)) {
      // At the lower edge a late first jump pose can already have a
      // newer airborne pose in transit. Trust only an actual takeoff
      // inside this player's cited view, never a descending foot.
      p.daValleyTakeoff = null
      // Pan bursts can deliver the last descending sample, the
      // landing and the next jump in separate batches. A newly landed
      // stationary foot gets exactly the same short view check. A
      // second stand report or a real descent cancels it immediately.
      landed = ((int(u?.[12]) == 0) && (Number(u?.[19]) == 0) && (p?.states == "jump") && (p?.yspeed > 0) && (y >= p?._y) && ((y - p?._y) <= 72) && (Math.abs((x - p?._x)) <= 48))
      rising = ((int(u?.[12]) == 1) && ((int(u?.[11]) & 4) != 0) && (Number(u?.[19]) <= 0))
      if ((r.stg_direct_4_1 == -2) && (landed || rising) && ((int(u?.[17]) & 3) == 1)) {
        stamp = int(u?.[1])
        before = r.daCameras?.[(stamp % 70)]
        if ((before != null) && (before?.[0] == stamp) && (before?.[3] == -2) && (r.clock >= stamp) && ((r.clock - stamp) <= 24) && ((y + before?.[1]) >= 0) && ((y + before?.[1]) <= 380)) {
          p.daValleyTakeoff = {"epoch": r.epoch, "life": p?.deaths, "reset": r.daReset, "until": (r.clock + 3), "camera": before?.[1], "seq": int(u?.[6]), "y": y, "landed": landed}
        }
      }
    }
    crossing = ((r.stages == 4) && (r.stages_section == 3) && (r.stg_direct_4_3 == 2))
    if (crossing || r.coStairRoom?.() || ((r.stages == 3) && ((r.stages_section == 8) || (r.stages_section == 15)))) {
      stamp = int(u?.[1])
      before = r.daCameras?.[(stamp % 70)]
      if ((before != null) && (before?.[0] == stamp) && ((r.clock - stamp) <= 24)) {
        camera = before?.[1]
        if (r.coStairRoom?.() && (camera > 0)) {
          camera += r.coClimbShift?.((y + camera), camera, before?.[2], before?.[3], 0, before?.[4])
        }
        if (((y + camera) <= 401) && ((y + camera) >= 0)) {
          p.daViewY = camera
          p.daVisibleUntil = (r.clock + 4)
        }
      }
    }
    // A missed push can leave the mirror on the opposite bank. Use the
    // owner's actual water depth for the camera, never the projected pose.
    bankRise = false
    liftLine = y
    baseY = y
    if ((r.stages == 1) && (r.stages_section == 1)) {
      can = ((int(u?.[17]) & 1) != 0)
      wet = p?.daRiver
      // Recovery from a hit can be visible one packet before the jump.
      // Let the jump reach the bank if a rising owner crosses the timer.
      if (r.coRiverFresh?.(p) && can) {
        rising = ((int(u?.[12]) == 1) && (Number(u?.[19]) < 0) && ((y < (wet?.y - 2)) || ((int(u?.[11]) & 4) != 0)))
        forward = (rising && ((int(u?.[11]) & 3) == 2))
        // Only join consecutive powered jumps. A water bob, hit,
        // interrupted lift or expired report starts a fresh baseline.
        if (forward && (Number(u?.[19]) <= -80) && (y <= (wet?.y - 2))) {
          baseY = Math.max(wet?.baseY, wet?.y)
        }
        if (forward && ((int(u?.[17]) & 2) == 0) && (y <= (wet?.y - 7))) {
          liftLine = (wet?.y - 7)
          bankRise = true
        } else {
          if (forward && (y <= (baseY - 18))) {
            liftLine = (baseY - 18)
            bankRise = true
          }
        }
        if (rising || !wet?.can) {
          // A first controllable sample can still precede the
          // jump by an entire packet flight after a water hit.
          wet.until = (r.clock + (rising ? 16 : Math.min(24, Math.max(8, (r.daFlight + 8)))))
          p.daRiverExit = wet
        }
      }
      p.daRiver = null
      if ((int(u?.[17]) & 2) != 0) {
        p.daRiver = {"can": can, "y": y, "baseY": baseY, "life": p?.deaths, "reset": r.daReset, "epoch": r.epoch, "until": (r.clock + 24)}
      }
    }
    p.daOwnerX = x
    point = [x, y]
    r.daAnchor?.(p, u, point)
    r.daRebaseTravel?.(p, int(u?.[1]), point)
    if (!r.daConstrain?.(p, point?.[0], point?.[1], (int(u?.[12]) == 1))) {
      return
    }
    if(bounds(r,2))moveDeck(r,p)
    // A controlled rise to the bank can still be wet before the
    // first horizontal step clears the lip. Only count it if both
    // poses rose, and leave consumption to this tick's camera clamp.
    if (bankRise && (p?.stuck > 0) && (p?._y <= liftLine)) {
      p.daBankLift = {"life": p?.deaths, "reset": r.daReset, "epoch": r.epoch, "until": r.clock}
    }
    // The apex of a jump is not a new foothold. Keep room for the
    // owner to come back down to the step it actually launched from.
    if (r.coStairRoom?.() && (int(u?.[12]) != 1)) {
      r.coStairMark?.(p)
    }
    if ((r.stages == 3) && (r.stages_section == 16)) {
      // The stock lower-body timeline can switch the host's mirror back
      // to "jump" between accepting a foothold and the first train move.
      // Remember only an unforced, standing report verified by daAnchor.
      p.daSeenRoof = ((int(u?.[12]) != 1) && (p?.daDeck > 0) && (p?.daDeck == int(u?.[27])) && !p?.daMounted)
      p.daSeenX = x
      p.daSeenTick = int(u?.[1])
      p.daSeenSeq = int(u?.[6])
      p.daSeenEpoch = r.epoch
      p.daSeenLife = p?.deaths
      p.daSeenReset = r.daReset
    }
    p.xspeed = (Number(u?.[18]) / 10)
    p.yspeed = (Number(u?.[19]) / 10)
    p.keys = int(u?.[11])
    p.daJumper=!!(int(u[17])&4)
    p.hold = p?.keys
    p.ax = ((int(u?.[15]) + p?._x) - x)
    p.ay = ((int(u?.[16]) + p?._y) - y)
    p.vx = (p?.ax - p?._x)
    p.vy = ((p?.ay - p?._y) + 30)
    modes = ["stand", "jump", "crouch", "walk", "run"]
    p.states = modes?.[int(u?.[12])]
    if (!p?.injure) {
      r.daPose?.(p, pose?.split?.(";"))
      // A leg timeline can set _parent.states while drawing a pose.
      // The accepted owner step still defines the movement mode.
      p.states = modes?.[int(u?.[12])]
    }
    if ((p?.g != null) && (int(u?.[26]) != 0)) {
      put(p?.g, "_yscale", int(u?.[26]))
    }
    r.daWallet?.(p, u)
    if ((r.stages == 1) && (r.stages_section == 2)) {
      r.daHillPose?.(p, u, y)
    }
    if ((r.stages == 3) && (r.stages_section == 8)) {
      r.coFrozenSample?.(p, u)
    }
    p.controlTicks += 1
  }

  // Finalize a shot's cost even if its packet arrived between down and revive.
  // Never copy the old body's position, keys, life or revive timer here.
  function daWallet(p, u) {
    let slot, count, claimed, outstanding, i, stock, reported, extra
    slot = int(u?.[9])
    if (p?.gun_array?.[slot] > 0) {
      p.gun_point = slot
    }
    count = int(u?.[10])
    if (count > p?.shots) {
      p.lastFire = r.clock
      p.shots = count
    }
    // A pickup is an explicit transfer from the host. Old reports cannot
    // overwrite the granted slot before the owner has seen the grant.
    claimed = int(u?.[5])
    outstanding = null
    if (claimed == r.daBagRev) {
      if (r.daGrantMask != 0) {
        r.daCreditBook = {}
        r.daGrantMask = 0
      }
    } else {
      if (r.daGrantMask != 0) {
        outstanding = r.daCreditBook?.[claimed]
      }
    }
    i = 0
    while (i < 6) {
      if (p?.gun_amr?.[i] != null) {
        stock = p?.gun_amr?.[i]
        reported = Math.max(0, Math.min(stock?.[1], int(u?.[(20 + i)])))
        if ((r.daGrantMask & (1 << i)) == 0) {
          stock[0] = reported
        } else {
          if ((outstanding != null) && (claimed >= r.daChangedSlot?.[i])) {
            // A shot can arrive before the owner sees its refill.
            // Preserve the refill, bill the shot now. Replaying this
            // balance must not refund it on a fresh seat or section.
            extra = Math.max(0, (r.daCredits?.[i] - outstanding?.[i]))
            stock[0] = Math.min(stock?.[0], (reported + extra))
          }
        }
      }
      i += 1
    }
    r.daOldBag = r.daBag?.(p)
    p.pseq = int(u?.[6])
  }

  function daReceive(packet) {
    let b, pack, u, age
    r.daStart?.()
    b = r.main?.coopPlayer
    if ((packet == null) || (packet == "")) {
      return
    }
    pack = packet?.split?.(":")
    u = pack?.[0]?.split?.(",")
    if ((int(u?.[0]) != r.epoch) || (int(u?.[2]) != r.stages_section)) {
      return
    }
    age = (r.clock - int(u?.[1]))
    r.daFlight = Math.min(16, Math.max(2, age))
    if (age >= r.daRecentFlight?.()) {
      r.daPeakAt = r.clock
      r.daPeak = Math.min(20, age)
    }
    r.daApplyEvents?.(pack?.[3])
    if (int(u?.[6]) <= r.daSeq) {
      return
    }
    r.daSeq = int(u?.[6])
    r.daReceived += 1
    // A downed body has the same death counter as its future revival.
    // Its final packets can arrive after the host has picked a safe floor.
    // Keep processing pre-existing shots above, but do not copy that body.
    if (b?.live && (int(u?.[3]) == b?.deaths) && (int(u?.[4]) == r.daReset) && (int(u?.[1]) >= b?.daRevivalAt)) {
      // A hit can synchronously finish the mission inside daApplyEvents.
      // Charge the accepted step, but never put a held trigger, movement
      // or an animated pose back onto a player coFinish already stopped.
      if (r.ending != 0) {
        r.daWallet?.(b, u)
        return
      }
      // A fresh input may still refer to a world frame from before
      // the first 1P contact. Track both clocks separately. A duplicate
      // or a report from an old life cannot prolong a pending hit.
      if ((age >= 0) && (int(u?.[1]) >= r.daReplyTick)) {
        r.daReplyLife = b?.deaths
        r.daReplyTick = int(u?.[1])
        r.daReplyWhen = r.clock
        r.daReplySeq = r.daSeq
      }
      if (b?.caught || ((b?.daHeldThrough != null) && (int(u?.[1]) <= b?.daHeldThrough))) {
        // A plant can hold the body, not a weapon trigger. Keep ammo
        // and aim in sync without interrupting the stock pull animation.
        b.keys = int(u?.[11])
        b.ax = ((int(u?.[15]) + b?._x) - (Number(u?.[7]) / 10))
        b.ay = ((int(u?.[16]) + b?._y) - (Number(u?.[8]) / 10))
        if (!b?.injure) {
          r.daPose?.(b, pack?.[1]?.split?.(";"))
        }
        r.daWallet?.(b, u)
      } else {
        r.daMirror?.(b, u, pack?.[1])
      }
    } else {
      if (!b?.live && (int(u?.[4]) == r.daReset) && (int(u?.[10]) >= b?.shots) && ((int(u?.[3]) == b?.deaths) || (((int(u?.[3]) + 1) == b?.deaths) && (int(u?.[1]) <= b?.diedAt)))) {
        r.daWallet?.(b, u)
      }
    }
    if (r.ending != 0) {
      return
    }
    r.daFxGrace = 0
    r.daFxWhen = int(u?.[1])
    // A packet can change the reference tick after the host's frame
    // capture. Align its visual layer before showing the new effects.
    r.daAlignEffects?.()
    r.daGhosts?.(pack?.[2], pack?.[4])
  }

  function daExpire() {
    put(r.main?.coopPlayer, "keys", 0)
    put(r.main?.coopPlayer, "xspeed", 0)
    put(r.main?.coopPlayer, "yspeed", 0)
    // Input has expired. A short delayed batch must not make the
    // existing passive shot layer disappear and reappear for one frame.
    // No new action, damage, sound or aim is inferred from the old pose.
    if (!(r.daFxGrace > 0)) {
      r.daFxGrace = (r.clock + 4)
    }
  }

  Object.assign(r, {
    daStart, daWatchBag, daHeader, daHillPose, daHillView, daPose,
    daMirror, daWallet, daReceive, daExpire,
  })
}
