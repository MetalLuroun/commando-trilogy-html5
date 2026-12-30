export default function install({r, Math, MovieClip, int, kind, Color, names}) {

  // Tap the runtime's original display creation call. All game functions, including
  // late frame scripts, keep the same argument order and return value.
  function coAttach(id, name, depth, init) {
    let original, clip
    original = id
    if (r.daLocal && ((this == r.main?.effects) || ((this == r.main) && (id == "player2"))) && (r.ownedLabel?.[r.links?.[id]] == 1)) {
      arguments[0] = ("own" + r.links?.[id])
    }
    clip = r.realAttach?.apply?.(this, arguments)
    id = original
    if (clip != null) {
      clip.linkId = r.links?.[id]
      clip.linkLabel = id
      if (id == "NPC_直升飞机") {
        r.helicopter = clip
      }
      if ((id == "日军_巨型武士") || (id == "德军_巨型机器人") || (id == "德军_巨型坦克") || (id == "敌人_BOSS1") || (id == "敌人_BOSS2") || (id == "敌人_BOSS3") || (id?.indexOf?.("敌人_BOSS4_") == 0)) {
        r.bossRef = clip
      }
      r.instances += 1
      clip.instanceId = r.instances
    }
    return clip
  }

  function coDuplicate(name, depth, init) {
    let clip
    clip = r.realDuplicate?.apply?.(this, arguments)
    if (clip != null) {
      clip.linkId = this.linkId
      clip.linkLabel = this.linkLabel
      clip.coPalette = this.coPalette
      r.instances += 1
      clip.instanceId = r.instances
    }
    return clip
  }

  // Fourth-chapter guards can be assigned stronger weapon and armor
  // palettes at spawn. Flash filters are distinct from Color transforms.
  function coChangeColor(target_mc, color) {
    if ((target_mc != null) && (color != null)) {
      target_mc.coPalette = ((color == r.STR_ColorMatrix) ? 16 : ((color == r.BW_ColorMatrix) ? 32 : 0))
    }
    return r.originalChangeColor?.apply?.(this, arguments)
  }

  function coAudio(name, repeat) {
    if (r.streaming && (r.links?.[name] != undefined) && (r.audio?.length < 24)) {
      r.audio?.push?.(((r.links?.[name] * 2) + (repeat ? 1 : 0)))
    }
    r.realSound?.apply?.(r, arguments)
  }

  function coStopAudio(name) {
    if (r.streaming && (r.links?.[name] != undefined) && (r.audio?.length < 24)) {
      r.audio?.push?.((0 - (r.links?.[name] * 2)))
    }
    r.realStopAudio?.apply?.(r, arguments)
  }

  function coCaptureInit() {
    r.instances = 0
    // In 8069, r1..4 are renamed to g1..4 after g1..6 have already
    // become g*_broken1. Look up the authored parts by depth until their
    // detached panels leave the stage. Index is the child code minus 42.
    r.rocketDepth = [28, 30, 12, 16, 24, 20, 0, 89, 100, 111, 32, 51, 70]
    r.streaming = false
    r.audio = []
    r.realAttach = MovieClip.prototype?.attachMovie
    r.realDuplicate = MovieClip.prototype?.duplicateMovieClip
    MovieClip.prototype.attachMovie = r.coAttach
    MovieClip.prototype.duplicateMovieClip = r.coDuplicate
    r.originalChangeColor = r.change_color
    r.change_color = r.coChangeColor
    r.realSound = r.play_soundAction
    r.play_soundAction = r.coAudio
    r.realStopAudio = r.stop_soundAction
    r.stop_soundAction = r.coStopAudio
  }

  // Groups are in draw order and are deliberately bounded. Native timeline
  // children follow their parent symbol. Only independently animated children
  // need overrides. No artwork, scripts or object names cross the network.
  function coBone(out, c, code) {
    let flags
    if (kind(c) == "movieclip") {
      flags = ((c?._visible ? 1 : 0) + (((code >= 20) && c?.live) ? 2 : 0))
      // Each rocket weak spot has its own 20-frame lamp. The low
      // bits remain visibility and life, even during a detachment.
      if ((code >= 44) && (code <= 47) && (c?.point?._totalframes == 20)) {
        flags += (4 * c?.point?._currentframe)
      }
      out?.push?.([code, c?._currentframe, Math.round((c?._x * 10)), Math.round((c?._y * 10)), Math.round((c?._rotation * 10)), Math.round(c?._xscale), Math.round(c?._yscale), int(c?._alpha), flags]?.join?.(","))
    }
  }

  function coSendTint(out, c, code) {
    let cf, mat
    cf = new Color(c)
    mat = cf?.getTransform?.()
    if ((mat?.ra != 100) || (mat?.rb != 0) || (mat?.ga != 100) || (mat?.gb != 0) || (mat?.ba != 100) || (mat?.bb != 0)) {
      out?.push?.([code, int(mat?.ra), int(mat?.rb), int(mat?.ga), int(mat?.gb), int(mat?.ba), int(mat?.bb), int(mat?.aa), int(mat?.ab)]?.join?.(","))
    }
  }

  // Extra timelines used only by three symbols. The three nozzles on
  // the flying robot share a two-frame flicker. The armored vehicle has
  // a second track animation at depth 6 during its gunner sequence.
  function coVehiclePhase(parts, c) {
    let f, group, jet, tread, d, last, part
    if (c?.linkId == 7521) {
      f = c?._currentframe
      group = c?.getInstanceAtDepth?.((((f >= 9) && (f <= 61)) ? -16377 : -16380))
      jet = group?.getInstanceAtDepth?.(-16383)
      if (jet?._totalframes == 2) {
        parts?.push?.([97, jet?._currentframe, 0, 0, 0, 100, 100, 100, 1]?.join?.(","))
      }
    } else {
      if (c?.linkId == 7032) {
        tread = c?.getInstanceAtDepth?.(-16378)
        if (tread?._totalframes == 9) {
          parts?.push?.([99, tread?._currentframe, 0, 0, 0, 100, 100, 100, 1]?.join?.(","))
        }
      } else {
        if (c?.linkId == 5806) {
          if (c?.shine?.shine_mc != null) {
            r.coSendTint?.(parts, c?.shine, 98)
          }
          // The trapdoor's dust and debris stop on their last frame.
          // The first two authored depths are covered by the generic masks.
          // Starting on frame 29 the odd depths carry the explosion instead.
          if (c?._currentframe >= 18) {
            d = ((c?._currentframe >= 29) ? 3 : 4)
            last = ((c?._currentframe >= 29) ? 33 : 14)
            while (d <= last) {
              part = c?.getInstanceAtDepth?.((-16384 + d))
              if ((part?._totalframes == 9) || (part?._totalframes == 25)) {
                parts?.push?.([101, part?._currentframe, d, 0, 0, 0, 0, 0, 1]?.join?.(","))
              }
              d += 2
            }
          }
        }
      }
    }
  }

  // The barrel blast is on authored depth 3. Other symbols use up to ten
  // independent child timelines. Send a compact, local table index instead
  // of a scene path, and suppress duplicate per-frame lookups.
  function coExtraPhases(parts, c, frames) {
    let active, n, child
    active = frames?.[c?._currentframe]
    if (active == null) {
      return
    }
    n = 0
    while (n < active?.length) {
      child = c?.getInstanceAtDepth?.((-16384 + active?.[n]))
      if (child?._totalframes > 1) {
        parts?.push?.([102, child?._currentframe, n, 0, 0, 0, 0, 0, 1]?.join?.(","))
      }
      n += 1
    }
  }

  // Only a few late-game sprites have animated grandchildren which
  // must exactly follow the parent even if the viewer skips a frame.
  function coLatePhases(out, c) {
    let frame, d, part, group, jet, light, first, last, child, phase
    frame = c?._currentframe
    if (c?.linkId == 7879) {
      // A rocket still on the rack has its own hit animation. A
      // passive viewer must not advance from the idle frame to a blast.
      if ((frame >= 84) && (frame <= 119)) {
        if (c?.point?._parent == c) {
          r.coBone?.(out, c?.point, 64)
        } else {
          out?.push?.([64, 0, 0, 0, 0, 100, 100, 0, 0]?.join?.(","))
        }
      }
      // The flickering armored shell is nested inside a one-frame
      // group. Its depth changes twice during the tank's attack.
      d = ((frame <= 8) ? 4 : (((frame >= 10) && (frame <= 16)) ? 5 : (((frame >= 144) && (frame <= 158)) ? 1 : 0)))
      if (d > 0) {
        part = c?.getInstanceAtDepth?.((d - 16384))?.getInstanceAtDepth?.(-16383)
        if (part?._totalframes == 2) {
          out?.push?.([103, part?._currentframe, d, 0, 0, 0, 0, 0, 1]?.join?.(","))
        }
      }
    } else {
      if (c?.linkId == 8400) {
        if ((frame == 142) && (c?.rocket?._currentframe < 258)) {
          // The four launch flames blink in unison for 8 frames.
          // The three small moving lights share a 16-frame phase.
          group = c?.rocket?.getInstanceAtDepth?.(-16382)
          jet = group?.getInstanceAtDepth?.(-16383)
          light = group?.getInstanceAtDepth?.(-16373)
          if ((jet?._totalframes == 8) && (light?._totalframes == 16)) {
            out?.push?.([103, jet?._currentframe, light?._currentframe, 0, 0, 0, 0, 0, 1]?.join?.(","))
          }
        }
      } else {
        // Each detached stage carries three kinds of explosion, all
        // placed on one keyframe. 0 means the effect has disappeared.
        first = ((c?.linkId == 7971) ? 10 : 9)
        last = ((c?.linkId == 7971) ? 17 : ((c?.linkId == 8021) ? 16 : 15))
        if ((frame >= first) && (frame <= last)) {
          d = 2
          while (d <= 18) {
            child = c?.getInstanceAtDepth?.((d - 16384))
            phase = (((child?._parent == c) && child?._visible) ? child?._currentframe : 0)
            out?.push?.([103, phase, d, 0, 0, 0, 0, 0, 1]?.join?.(","))
            d += 2
          }
        }
      }
    }
  }

  function coLayer(arr, group, layer) {
    let key, c, screen, slot, flags, parts, digit, engine, animated, nozzle, escape, picks, shell, j, idx, keyName, child, part, burst
    for (key of names(group)) {
      c = group?.[key]
      if ((kind(c) == "movieclip") && (c?._parent == group) && (c?._name == key) && (c?.linkId > 0) && c?._visible && (c?._alpha > 0)) {
        // Leave a guard band for large bosses, smoke, and moving scenery.
        screen = (c?._x + r.main?._x)
        if ((layer == 0) || (layer == 6) || ((screen >= -500) && (screen <= 1090))) {
          slot = 0
          if (layer == 4) {
            if (c == r.main?.player) {
              slot = 1
            }
            if (c == r.main?.coopPlayer) {
              slot = 2
            }
          }
          flags = (((slot + (c?.coPalette & 48)) + (c?.g?._visible ? 4 : 0)) + (((layer == 2) && c?.live) ? 8 : 0))
          parts = [[c?.instanceId, c?.linkId, layer, c?.getDepth?.(), c?._currentframe, Math.round((c?._x * 10)), Math.round((c?._y * 10)), Math.round((c?._rotation * 10)), Math.round(c?._xscale), Math.round(c?._yscale), ((slot == 2) ? Math.round(c?._alpha) : int(c?._alpha)), flags]?.join?.(",")]
          if (layer != 0) {
            if (c?.up != null) {
              r.coBone?.(parts, c?.up, 1)
              r.coBone?.(parts, c?.up?.r_arm, 2)
              r.coBone?.(parts, c?.up?.l_arm, 3)
              r.coBone?.(parts, c?.up?.r_arm?.mc, 4)
            }
            if (c?.down != null) {
              r.coBone?.(parts, c?.down, 5)
              r.coBone?.(parts, c?.down?.mc, 6)
            }
            if (c?.mc != null) {
              r.coBone?.(parts, c?.mc, 7)
            }
            if (c?.gun != null) {
              r.coBone?.(parts, c?.gun, 8)
            }
            if (c?.arm != null) {
              r.coBone?.(parts, c?.arm, 9)
            }
            if (c?.items != null) {
              r.coBone?.(parts, c?.items, 11)
              // Draw the independent inner shine at the host phase.
              // A pickup can be on screen for longer than its loop.
              if ((c?.linkId == 2852) && (c?.items?.mc?._totalframes > 1)) {
                r.coBone?.(parts, c?.items?.mc, 100)
              }
            }
            if (c?.mine != null) {
              r.coBone?.(parts, c?.mine, 12)
            }
            if (c?.b?.num1 != null) {
              r.coBone?.(parts, c?.b, 13)
              digit = 1
              while (digit <= 5) {
                r.coBone?.(parts, c?.b?.[("num" + digit)], (13 + digit))
                digit += 1
              }
            }
            if ((c?.shine_mc != null) || c?.in_water || (c?.linkId == 2894) || c?.coTint) {
              r.coSendTint?.(parts, c, 19)
            }
            // On the blue retracting shelf both step and g move
            // inside a stationary parent. The one-frame invisible
            // contact mask has its own offset, independent of art.
            if ((c?.g?._visible && (c?.g?._totalframes > 1)) || ((c?.linkId == 7196) && (c?.step != null) && (c?.g != null))) {
              r.coBone?.(parts, c?.g, 10)
            }
          }
          // The rocket has an unnamed child at authored depth 1. Its
          // 32-frame ignition stops at thrust. During the final collapse
          // the same depth carries the destruction movie instead.
          if ((c?.linkId == 7971) || (c?.linkId == 8021) || (c?.linkId == 8069) || (c?.linkId == 8158)) {
            engine = c?.getInstanceAtDepth?.(-16383)
            if (engine?._parent == c) {
              r.coBone?.(parts, engine, 63)
            }
            if ((engine?._totalframes == 32) && (engine?._currentframe == 32)) {
              r.coBone?.(parts, engine?.mc, 65)
              r.coBone?.(parts, engine?.mc2, 66)
              r.coBone?.(parts, engine?.mc3, 67)
              r.coBone?.(parts, engine?.mc4, 68)
            }
            if (c?.linkId == 8158) {
              r.coBone?.(parts, c?.point, 64)
            }
          } else {
            // Precomputed frame masks cover parachutes, projectile
            // trails and explosions. No recursive display-list walk.
            if (r.animatedDepths?.[c?.linkId] != null) {
              animated = int(r.animatedDepths?.[c?.linkId]?.charAt?.((c?._currentframe - 1)))
              if ((animated & 1) != 0) {
                r.coBone?.(parts, c?.getInstanceAtDepth?.(-16383), 63)
              }
              if ((animated & 2) != 0) {
                r.coBone?.(parts, c?.getInstanceAtDepth?.(-16382), 96)
              }
            }
          }
          if ((c?.linkId == 8174) && (c?._currentframe == 19)) {
            nozzle = 0
            while (nozzle < 4) {
              r.coBone?.(parts, c?.getInstanceAtDepth?.((-16383 + (2 * nozzle))), (69 + nozzle))
              nozzle += 1
            }
          }
          if ((c?.linkId == 8174) && (c?._currentframe >= 22)) {
            escape = c?.getInstanceAtDepth?.(-16383)
            r.coBone?.(parts, escape, 63)
            r.coBone?.(parts, escape?.getInstanceAtDepth?.(-16377), 84)
          }
          picks = r.childMap?.[c?.linkId]
          if (picks != null) {
            shell = ((c?.linkId == 8069) && (c?._currentframe < 8))
            j = 0
            while (j < picks?.length) {
              idx = picks?.[j]
              keyName = r.namedChild?.[idx]
              child = c?.[keyName]
              if (shell) {
                child = c?.getInstanceAtDepth?.((-16384 + r.rocketDepth?.[(idx - 22)]))
              } else {
                if ((c == r.bossRef) && (child == null)) {
                  child = c?.[(keyName + "_broken")]
                }
              }
              if ((kind(child) == "movieclip") && (child?._parent == c)) {
                r.coBone?.(parts, child, (idx + 20))
                // Preserve the hit indicator on destructible rocket
                // parts independently of the outer body.
                if ((idx >= 24) && (idx <= 34) && (child?.shine_mc != null)) {
                  r.coSendTint?.(parts, child, (idx + 49))
                }
                // All explosions in a broken weapon start on
                // the same frame. Relay their common phase once.
                if ((c == r.bossRef) && (idx >= 24) && (idx <= 34) && ((c?.linkId == 7971) || (c?.linkId == 8021) || (c?.linkId == 8069))) {
                  part = (((c?.linkId == 7971) && (idx == 29)) ? child?.canon : child)
                  if (part?._currentframe >= 9) {
                    burst = part?.getInstanceAtDepth?.(-16382)
                    if (burst?._totalframes == 25) {
                      parts?.push?.([(idx + 61), burst?._currentframe, 0, 0, 0, 100, 100, 100, 1]?.join?.(","))
                    }
                  }
                }
                if ((c == r.bossRef) && (keyName?.charAt?.(0) == "g")) {
                  r.coBone?.(parts, child?.mc, (56 + int(keyName?.charAt?.(1))))
                  if (child?.canon != null) {
                    r.coBone?.(parts, child?.canon, 56)
                  }
                }
              } else {
                // Removed parts must not remain frozen on the viewer
                // at the last frame when they were still alive.
                if (shell || ((c?.linkId == 8400) && (keyName == "rocket") && (c?._currentframe == 142))) {
                  parts?.push?.([(idx + 20), 0, 0, 0, 0, 100, 100, 0, 0]?.join?.(","))
                }
              }
              j += 1
            }
          }
          if ((c?.linkId == 7521) || (c?.linkId == 7032) || (c?.linkId == 5806)) {
            r.coVehiclePhase?.(parts, c)
          }
          if ((c?.linkId == 7879) || (c?.linkId == 7971) || (c?.linkId == 8021) || (c?.linkId == 8069) || ((c?.linkId == 8400) && (c?._currentframe == 142))) {
            r.coLatePhases?.(parts, c)
          }
          if (r.extraDepths?.[c?.linkId] != null) {
            r.coExtraPhases?.(parts, c, r.extraDepths?.[c?.linkId])
          }
          arr?.push?.(parts?.join?.(";"))
        }
      }
    }
  }

  function coScene() {
    let m, track, h, arr
    if (!r.streaming) {
      return ""
    }
    m = r.main
    track = r.links?.[r.now_music]
    // Screen recoil is applied to the root timeline for eight frames. Keep
    // it in the display origin only, never in the world or input coordinates.
    h = [Math.round(((m?._x + r._x) * 10)), Math.round(((m?._y + r._y) * 10)), ((track == null) ? 0 : track)]
    arr = [h?.concat?.(r.audio)?.join?.(",")]
    r.audio = []
    r.coLayer?.(arr, m?.bg, 0)
    r.coLayer?.(arr, m?.objects, 1)
    r.coLayer?.(arr, m?.enemies, 2)
    r.coLayer?.(arr, m?.others, 3)
    r.coLayer?.(arr, m, 4)
    r.coLayer?.(arr, m?.effects, 5)
    r.coLayer?.(arr, r.front, 6)
    return arr?.join?.("|")
  }

  Object.assign(r, {
    coAttach, coDuplicate, coChangeColor, coAudio, coStopAudio, coCaptureInit,
    coBone, coSendTint, coVehiclePhase, coExtraPhases, coLatePhases, coLayer,
    coScene,
  })
}
