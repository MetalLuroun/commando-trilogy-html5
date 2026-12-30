import {splashSide} from './interactions.js'

export default function install({r, Math, int, kind, remove, names, put}) {

  // On the owner, live enemies are non-simulating mirrors with the same stock
  // hit shapes. Their only death callback is an event, never local world damage.
  function daEmit(kind, uid, part, how, amount, shot, gun) {
    let born
    if (r.daEvents?.length >= 96) {
      r.daLost += 1
      return
    }
    r.daEventSeq += 1
    born = r.main?.coopPlayer?.deaths
    if (((kind == 1) || (kind == 7)) && (r.daShot?.daBorn != null)) {
      born = r.daShot?.daBorn
    }
    r.daEvents?.push?.([r.daEventSeq, kind, r.daN?.(uid), r.daN?.(part), r.daReason?.(how), Math.max(0, Math.round((amount * 100))), born, r.daNow, r.daN?.(shot), r.daN?.(gun)]?.join?.(","))
  }

  // Keep the stock hitTest math. Supply only the shapes the host still has
  // attached as damageable pieces. A wreck continues to render behind these.
  function daCheckParts(enemy, which, px, py) {
    if ((enemy?.daLiveShape != null) && (enemy?.enemy_parts > 0)) {
      return r.daOriginalParts?.(enemy?.daLiveShape, which, px, py)
    }
    return r.daOriginalParts?.(enemy, which, px, py)
  }

  function daSelectParts(c, id, f) {
    let shape, j, depth, part
    if ((c == null) || (c?.coUid != id) || (c?.enemy_parts != (f?.length - 2)) || ((c?.linkId != 7971) && (c?.linkId != 8021) && (c?.linkId != 8069))) {
      return
    }
    shape = {"enemy_parts": c?.enemy_parts}
    j = 1
    while (j <= c?.enemy_parts) {
      depth = int(f?.[(j + 1)])
      if (depth >= 0) {
        part = c?.getInstanceAtDepth?.((-16384 + depth))
        if ((kind(part) == "movieclip") && (part?._parent == c)) {
          part.to_die = r.daStrike
          part.daUid = id
          part.daPart = j
          shape[("g" + j)] = part
        }
      }
      j += 1
    }
    c.daLiveShape = shape
  }

  // Native grenade, rocket and tracer frame actions can explode long after
  // their movement callback is gone. Multiple subframes can hit distinct
  // targets. Scope each invocation, passing through the original arguments.
  function daExplode() {
    let origin, oldShot, oldOwner, value
    origin = this.daOrigin
    if ((origin == null) || (origin?.epoch != r.epoch) || (origin?.instanceId != this.instanceId) || (this._parent != r.main?.effects)) {
      return
    }
    oldShot = r.daShot
    oldOwner = r.projectileOwner
    r.daShot = origin
    r.projectileOwner = this.coOwner
    value = this.daExplosion?.apply?.(this, arguments)
    r.projectileOwner = oldOwner
    r.daShot = oldShot
    return value
  }

  function daStrike(how, power) {
    let p, shot, gun
    p = r.main?.coopPlayer
    if ((this.daUid <= 0) || isNaN(power) || (power <= 0)) {
      return
    }
    shot = r.daShot
    gun = p?.gun_array?.[p?.gun_point]
    if (shot?.daGun > 0) {
      gun = shot?.daGun
    }
    r.daEmit?.(1, this.daUid, this.daPart, how, power, shot?.instanceId, gun)
  }

  // A splash touches a native collision shape on the local snapshot. Only
  // the host owns drift, walls and the platform's current position.
  function daSplash(where, power) {
    let key, e, side
    if ((r.stages != 2) || (r.stages_section != 6) || (power != 3)) {
      return
    }
    for (key of names(r.main?.enemies)) {
      e = r.main?.enemies?.[key]
      if ((e?.linkId == 6043) && (e?.coUid > 0) && (e?.g != null) && e?.g?.hitTest?.(where)) {
        side = splashSide(e,where,r.main?.coopPlayer)
        r.daEmit?.(7, e?.coUid, side, "hit", 3, where?.instanceId, r.daShot?.daGun)
      }
    }
  }

  function daSelfDamage(p, how, power) {
    // jump_Action deletes its callback even when the existing protection
    // absorbs a fall. Remember the exact stopped foot for drawing only.
    // A live jump must keep the original camera or its fall test moves.
    if ((p == r.main?.coopPlayer) && p?.live && (p?.guard > 0) && (how == "fall") && (power >= 999) && (r.stages == 3) && (r.stages_section == 8)) {
      p.daStoppedFoot = p?._y
    }
    if ((p == r.main?.coopPlayer) && p?.live && (p?.guard <= 0) && !r.game_god) {
      // A hazard can fire on several consecutive frames before the host
      // confirms death. Keep a single pending event for this life.
      if (p?.daHazard > r.daDoneEvent) {
        return false
      }
      if ((power < 999) && (p?.injure || p?.unbreak || (p?.daWarn > r.daDoneEvent))) {
        return false
      }
      r.daEmit?.(3, 0, 0, how, power, 0, 0)
      if (power >= 999) {
        p.daHazard = r.daEventSeq
        if (Math.round((power * (0.5 + (r.c2Tier * 0.25)))) >= p?.ctx?.hp) {
          p.daFatal = r.daEventSeq
          r.coCancel?.(p)
        }
      }
      if ((power >= 10) && (power < 999)) {
        p.daWarn = r.daEventSeq
        r.daStun?.(p, 1)
      }
      return true
    }
    return false
  }

  function daWaterLife(amount) {
    let p
    // The original water timer and two weapon callbacks use this same
    // refundable cost. Other damage and food pickups do not belong to it.
    p = r.main?.coopPlayer
    if ((amount < 0) && p?.live) {
      if (!(p?.inwater_lostHP > 0) || !(p?.daWetSerial > 0)) {
        p.daWetSerial = (r.daEventSeq + 1)
      }
      p.daWaterDebit = true
      r.daLife?.(amount, undefined)
      p.daWaterDebit = false
    } else {
      r.daLife?.(amount, undefined)
    }
  }

  function daLife(amount, instant) {
    let p, group
    p = r.main?.coopPlayer
    if ((amount != 0) && !isNaN(amount) && p?.live) {
      // The first debit's event id is unique inside this section. A
      // missing debit must never turn a refund into an ordinary heal.
      group = 0
      if ((amount < 0) && p?.daWaterDebit) {
        group = p?.daWetSerial
      } else {
        if ((amount > 0) && (amount == p?.inwater_lostHP)) {
          group = ((p?.daWetSerial > 0) ? p?.daWetSerial : (r.daEventSeq + 1))
          p.daWetSerial = 0
        }
      }
      r.daEmit?.(((amount < 0) ? 4 : 5), group, 0, "hit", Math.abs(amount), 0, 0)
    }
  }

  // A terminal record is the path up to the first intersection with 1P.
  // It is sent even if the native projectile has already left the display.
  function daTouch(p, c, id, px, py, stop, x0, y0, at) {
    let m, path, x, y, dx, dy, expired, n, j, last, ox, oy
    m = r.main
    path = r.daPath?.[id]
    put(r.daPath, id, [px, py, r.daNow, p?.daVehicle, p?.daTravelX, p?.daTravelY, p?.deaths, p?.daCarriedX, p?.daCarriedY, p?.daCreated])
    if (r.daUsed?.[id]) {
      return
    }
    x = (stop ? x0 : px)
    y = (stop ? y0 : py)
    if ((path != null) && ((r.daNow - path?.[2]) <= 14) && (path?.[6] == p?.deaths) && (path?.[9] == p?.daCreated)) {
      x = path?.[0]
      y = path?.[1]
      if ((path?.[3] != null) && (p?.daVehicle != null)) {
        // The body and the bullet share the scripted lift. Sweep
        // only their relative motion through the current body.
        x += (p?.daTravelX - path?.[4])
        y += (p?.daTravelY - path?.[5])
      } else {
        if ((path?.[7] != null) && (p?.daCarriedX != null)) {
          // Compare in the body's current frame. Only include actual
          // platform motion, never the rider's own jump or walking.
          x += (p?.daCarriedX - path?.[7])
          y += (p?.daCarriedY - path?.[8])
        }
      }
    }
    dx = (px - x)
    dy = (py - y)
    // A first terminal seen after a rescue cannot hit the new body
    // retroactively. A local hit already in flight took the daUsed
    // branch above. A fresh stop in the very same batch is still valid.
    expired = (stop && (p?.daSavedAt != null) && (at < p?.daSavedAt))
    if (!expired && p?.live && (p?.g != null) && (Math.abs((p?._x - px)) <= (Math.abs(dx) + 46)) && (Math.abs((p?._y - py)) <= (Math.abs(dy) + 94))) {
      n = Math.max(1, Math.min(120, Math.ceil((Math.max(Math.abs(dx), Math.abs(dy)) / 2))))
      j = 0
      last = (stop ? (n - 1) : n)
      while (j <= last) {
        if ((!stop && (j == n) && (c?.g != null) && p?.g?.hitTest?.(c?.g)) || ((!stop || (dx != 0) || (dy != 0)) && p?.g?.hitTest?.(((x + ((dx * j) / n)) + m?._x), ((y + ((dy * j) / n)) + m?._y), true))) {
          put(r.daUsed, id, true)
          if (c != null) {
            c._visible = false
          }
          // Contact in the local body's coordinates. The unused shot
          // slot of a type 2 event carries only a bounded visual offset.
          ox = Math.max(-31, Math.min(31, Math.round(((x + ((dx * j) / n)) - p?._x))))
          oy = Math.max(-107, Math.min(20, Math.round(((y + ((dy * j) / n)) - p?._y))))
          r.daEmit?.(2, id, 0, "shoot", 0, (((1 + ((ox + 31) * 128)) + oy) + 107), 0)
          return
        }
        j += 1
      }
    }
    if (stop) {
      put(r.daUsed, id, true)
      r.daEmit?.(6, id, 0, "shoot", 0, 0, 0)
    }
  }

  function daSettleContacts(p, contacts) {
    let beforeX, beforeY, i, a
    if (contacts == null) {
      return
    }
    beforeX = p?._x
    beforeY = p?._y
    r.daCarryLocal?.(p)
    p.daCarriedX += (p?._x - beforeX)
    p.daCarriedY += (p?._y - beforeY)
    i = 0
    while (i < contacts?.length) {
      a = contacts?.[i]
      r.daTouch?.(p, a?.[0], a?.[1], a?.[2], a?.[3], a?.[4], a?.[5], a?.[6], a?.[7])
      i += 1
    }
  }

  // 5720 can push a grounded player with its side as well as its roof.
  // Reuse consecutive, already displayed transforms. The roof is covered by
  // the normal relative deck path. Never replay displacement after a reset,
  // a long pause, a missing instance, or a jump from the vehicle.
  function daArmorEdge(c, p) {
    let elapsed, impulse
    elapsed = (r.daNow - c?.daSideAt)
    if (c?.daSideReady && (c?.daSideLife == p?.deaths) && (c?.daSideReset == r.daLocalReset) && (elapsed > 0) && (elapsed <= 12)) {
      if (c?.live && c?.daCarrier && p?.live && !(p?.daDeck > 0) && (p?.states != "jump") && !p?.caught && !p?.in_water) {
        impulse = (c?._x - c?.daSideX)
        if ((Math.abs(impulse) > 0.05) && (Math.abs(impulse) <= ((2 * elapsed) + 0.1))) {
          c.can_move_targeter = 1
          r.baseCarrier?.(c, p, impulse, false)
        }
      }
    }
    c.daSideReady = (p?.live && c?.daCarrier && c?.live)
    c.daSideX = c?._x
    c.daSideAt = r.daNow
    c.daSideLife = p?.deaths
    c.daSideReset = r.daLocalReset
  }

  function daTargetsLocal(list, p) {
    let contacts, k, all, i, f, id, c, flags, direction, current, delta, elapsed, amount, impulse, j, part
    // Deck masks and switches may follow the missiles in this snapshot.
    // Delay contact tests only for a rider until the masks have arrived.
    if (p?.daCarriedX == null) {
      p.daCarriedX = 0
      p.daCarriedY = 0
    }
    contacts = ((p?.daDeck > 0) ? [] : null)
    r.walls = []
    r.daHatch = 0
    r.daStairTop = 0
    r.daCars = []
    if ((r.clock % 70) == 0) {
      for (k of names(r.daPath)) {
        if ((r.daNow - r.daPath?.[k]?.[2]) > 120) {
          remove(r.daPath, k)
          remove(r.daUsed, k)
        }
      }
    }
    if ((list == null) || (list == "")) {
      return contacts
    }
    all = list?.split?.(";")
    i = 0
    while (i < all?.length) {
      f = all?.[i]?.split?.(",")
      id = int(f?.[0])
      c = r.views?.[("v" + id)]
      flags = int(f?.[1])
      if (flags == 64) {
        if (contacts != null) {
          contacts?.push?.([null, id, (Number(f?.[4]) / 10), (Number(f?.[5]) / 10), true, (Number(f?.[2]) / 10), (Number(f?.[3]) / 10), int(f?.[6])])
        } else {
          r.daTouch?.(p, null, id, (Number(f?.[4]) / 10), (Number(f?.[5]) / 10), true, (Number(f?.[2]) / 10), (Number(f?.[3]) / 10), int(f?.[6]))
        }
      } else {
        if (flags == 65) {
          r.coRestrict?.({}, int(f?.[2]), int(f?.[3]), int(f?.[4]), int(f?.[5]))
        } else {
          if (flags == 66) {
            r.daHatch = int(f?.[2])
          } else {
            if (flags == 71) {
              r.daSelectParts?.(c, id, f)
            } else {
              if (flags == 72) {
                r.daStairTop = int(f?.[2])
              } else {
                if (flags == 70) {
                  r.daTravelLocal?.(p, f)
                } else {
                  if (flags == 68) {
                    direction = int(f?.[2])
                    r[((("stg_direct_" + r.stages) + "_") + r.stages_section)] = direction
                    current = (Number(f?.[4]) / 10)
                    delta = (current - r.daScrollLast)
                    // A stalled route can hide more than 190 px of travel. Bound
                    // the accumulated shift by the elapsed host frames and the
                    // per-frame protocol limit (80 px), not by a fixed distance.
                    elapsed = (r.daNow - r.daScrollSeen)
                    if ((r.daScrollEpoch != r.epoch) || (r.daScrollDir != direction) || (elapsed < 0) || (Math.abs(delta) > ((elapsed * 80) + 0.1))) {
                      delta = (Number(f?.[3]) / 10)
                    }
                    r.daScrollSeen = r.daNow
                    r.daScrollEpoch = r.epoch
                    r.daScrollDir = direction
                    r.daScrollLast = current
                    r.active_object_speed = delta
                    r.daBeforeMove = (((elapsed > 1) && (delta != 0)) ? (delta - (Number(f?.[3]) / 10)) : 0)
                  } else {
                    if (flags == 69) {
                      r.daRemoteSwitch?.(c, id, f)
                    } else {
                      if (flags == 67) {
                        if ((c != null) && (c?.coUid == id) && (c?.linkId == 6042)) {
                          amount = Number(f?.[2])
                          if ((c?.daRoll != null) && p?.live && (p?.deaths == c?.daRollLife)) {
                            impulse = ((amount - c?.daRoll) / 10)
                            if ((impulse != 0) && (Math.abs(impulse) <= 120)) {
                              // Native foot/head and edge rules. The host already
                              // applied the rock's x2 or x0.5 speed multiplier.
                              c.can_move_targeter = 1
                              r.baseCarrier?.(c, p, impulse, false)
                            }
                          }
                          c.daRoll = amount
                          c.daRollLife = p?.deaths
                        }
                      } else {
                        if ((c != null) && (c?.coUid == id)) {
                          c.daCarrier = ((flags & 128) != 0)
                          if (c?.daCarrier) {
                            r.daCars?.push?.(c)
                          }
                          c.always_on = ((flags & 256) != 0)
                          c.enemy_type = ((flags >> 9) & 3)
                          c.no_damage = ((flags & 2) != 0)
                          c.no_absorb = ((flags & 4) != 0)
                          c.no_score = ((flags & 8) != 0)
                          c.isEnemy = ((flags & 16) != 0)
                          c.live = ((flags & 32) != 0)
                          if ((c?.linkId == 5720) && r.daArmorCar?.(c)) {
                            r.daArmorEdge?.(c, p)
                          }
                          c.blood = int(f?.[2])
                          c.to_die = r.daStrike
                          c.daUid = id
                          c.daPart = 0
                          c.enemy_parts = int(f?.[3])
                          c.daLiveShape = null
                          j = 1
                          while (j <= c?.enemy_parts) {
                            part = c?.[("g" + j)]
                            if (part != null) {
                              part.to_die = r.daStrike
                              part.daUid = id
                              part.daPart = j
                            }
                            j += 1
                          }
                          if ((flags & 1) != 0) {
                            if (r.daUsed?.[id]) {
                              c._visible = false
                            } else {
                              if (contacts != null) {
                                contacts?.push?.([c, id, c?._x, c?._y, false, 0, 0, r.daNow])
                              } else {
                                r.daTouch?.(p, c, id, c?._x, c?._y, false, 0, 0, r.daNow)
                              }
                            }
                          }
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
      i += 1
    }
    return contacts
  }

  Object.assign(r, {
    daEmit, daCheckParts, daSelectParts, daExplode, daStrike, daSplash,
    daSelfDamage, daWaterLife, daLife, daTouch, daSettleContacts, daArmorEdge,
    daTargetsLocal,
  })
}
