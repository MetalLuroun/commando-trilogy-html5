export default function install({r, Math, int, remove, Sound, Color, ColorMatrixFilter, names, put, port}) {

  // This runs in a separate, passive AVM1 movie. Only local asset identifiers
  // and bounded numeric transforms are accepted by the web bridge.
  function viewMusic(track) {
    if (track == r.track) {
      return
    }
    if (r.track > 0) {
      r.bgm?.stop?.(r.assets?.[r.track])
    }
    r.track = track
    if (track > 0) {
      r.bgm?.attachSound?.(r.assets?.[track])
      r.bgm?.setVolume?.(36)
      r.bgm?.start?.(0, 999)
    }
  }

  function viewSound(value) {
    let i, name, s
    i = Math.floor((Math.abs(value) / 2))
    name = r.assets?.[i]
    if (name != null) {
      if (r.sounds?.[i] == null) {
        put(r.sounds, i, new Sound(r.mixer))
        r.sounds?.[i]?.attachSound?.(name)
      }
      s = r.sounds?.[i]
      s?.stop?.(name)
      if (value > 0) {
        s?.setVolume?.(60)
        s?.start?.(0, (((value % 2) == 1) ? 999 : 1))
      }
    }
  }

  function viewTransform(c, v, start) {
    let f
    if (c == null) {
      return
    }
    f = int(v?.[start])
    if ((f > 0) && (f <= c?._totalframes)) {
      if (c?._currentframe != f) {
        c?.gotoAndStop?.(f)
      } else {
        c?.stop?.()
      }
    }
    c._x = (Number(v?.[(start + 1)]) / 10)
    c._y = (Number(v?.[(start + 2)]) / 10)
    c._xscale = int(v?.[(start + 4)])
    c._yscale = int(v?.[(start + 5)])
    c._rotation = (Number(v?.[(start + 3)]) / 10)
    c._alpha = int(v?.[(start + 6)])
  }

  function viewBone(parent, v) {
    let code, child, engine, part, step, phase, burst, f, group, d, jet, i, active, idx, tread, unit, cf, lamp
    code = int(v?.[0])
    child = null
    if (code == 1) {
      child = parent?.up
    }
    if (code == 2) {
      child = parent?.up?.r_arm
    }
    if (code == 3) {
      child = parent?.up?.l_arm
    }
    if (code == 4) {
      child = parent?.up?.r_arm?.mc
    }
    if (code == 5) {
      child = parent?.down
    }
    if (code == 6) {
      child = parent?.down?.mc
    }
    if (code == 7) {
      child = parent?.mc
    }
    if (code == 8) {
      child = parent?.gun
    }
    if (code == 9) {
      child = parent?.arm
    }
    if (code == 10) {
      child = parent?.g
    }
    if (code == 11) {
      child = parent?.items
    }
    if ((code == 100) && (parent?.linkId == 2852)) {
      child = parent?.items?.mc
    }
    if (code == 12) {
      child = parent?.mine
    }
    if (code == 13) {
      child = parent?.b
    }
    if ((code >= 14) && (code <= 18)) {
      child = parent?.b?.[("num" + (code - 13))]
    }
    if ((code >= 20) && (code < (20 + r.namedChild?.length))) {
      child = parent?.[r.namedChild?.[(code - 20)]]
    }
    if (code == 56) {
      child = parent?.g1?.canon
    }
    if ((code >= 57) && (code <= 62)) {
      child = parent?.[("g" + (code - 56))]?.mc
    }
    if (code == 63) {
      child = parent?.getInstanceAtDepth?.(-16383)
    }
    if (code == 96) {
      child = parent?.getInstanceAtDepth?.(-16382)
    }
    if (code == 64) {
      child = parent?.point
    }
    if ((code >= 65) && (code <= 68)) {
      engine = parent?.getInstanceAtDepth?.(-16383)
      child = ((code == 65) ? engine?.mc : engine?.[("mc" + (code - 64))])
    }
    if ((code >= 69) && (code <= 72)) {
      child = parent?.getInstanceAtDepth?.((-16383 + (2 * (code - 69))))
    }
    if (code == 84) {
      child = parent?.getInstanceAtDepth?.(-16383)?.getInstanceAtDepth?.(-16377)
    }
    if ((code >= 85) && (code <= 95)) {
      part = parent?.[r.namedChild?.[(code - 61)]]
      if ((parent?.linkId == 7971) && (code == 90)) {
        part = part?.canon
      }
      step = 2
      phase = int(v?.[1])
      while ((step <= 6) && (phase > 0) && (phase <= 25)) {
        burst = part?.getInstanceAtDepth?.((-16384 + step))
        if (burst?._totalframes == 25) {
          burst?.gotoAndStop?.(phase)
        }
        step += 2
      }
      return
    }
    if ((code == 97) && (parent?.linkId == 7521)) {
      f = parent?._currentframe
      group = parent?.getInstanceAtDepth?.((((f >= 9) && (f <= 61)) ? -16377 : -16380))
      phase = int(v?.[1])
      d = 1
      while ((d <= 9) && (phase > 0) && (phase <= 2)) {
        jet = group?.getInstanceAtDepth?.((-16384 + d))
        if (jet?._totalframes == 2) {
          jet?.gotoAndStop?.(phase)
        }
        d += 4
      }
      return
    }
    if (code == 103) {
      phase = int(v?.[1])
      d = int(v?.[2])
      if (parent?.linkId == 7879) {
        part = parent?.getInstanceAtDepth?.((d - 16384))?.getInstanceAtDepth?.(-16383)
        if (part?._totalframes == 2) {
          part?.gotoAndStop?.(phase)
        }
      } else {
        if ((parent?.linkId == 8400) && (parent?._currentframe == 142)) {
          group = parent?.rocket?.getInstanceAtDepth?.(-16382)
          i = 1
          while (i <= 7) {
            jet = group?.getInstanceAtDepth?.((i - 16384))
            if (jet?._totalframes == 8) {
              jet?.gotoAndStop?.(phase)
            }
            i += 2
          }
          group?.getInstanceAtDepth?.(-16373)?.gotoAndStop?.(d)
          group?.getInstanceAtDepth?.(-16356)?.gotoAndStop?.(d)
          group?.getInstanceAtDepth?.(-16354)?.gotoAndStop?.(d)
        } else {
          if ((parent?.linkId == 7971) || (parent?.linkId == 8021) || (parent?.linkId == 8069)) {
            part = parent?.getInstanceAtDepth?.((d - 16384))
            if ((part?._parent == parent) && ((part?._totalframes == 25) || (part?._totalframes == 35))) {
              part._visible = (phase > 0)
              if ((phase > 0) && (phase <= part?._totalframes)) {
                part?.gotoAndStop?.(phase)
              }
            }
          }
        }
      }
      return
    }
    if (code == 102) {
      active = r.extraDepths?.[parent?.linkId]?.[parent?._currentframe]
      idx = int(v?.[2])
      phase = int(v?.[1])
      if ((active != null) && (idx >= 0) && (idx < active?.length)) {
        part = parent?.getInstanceAtDepth?.((-16384 + active?.[idx]))
        if ((part?._totalframes > 1) && (phase > 0) && (phase <= part?._totalframes)) {
          part?.gotoAndStop?.(phase)
        }
      }
      return
    }
    if ((code == 101) && (parent?.linkId == 5806)) {
      d = int(v?.[2])
      phase = int(v?.[1])
      if ((d >= 3) && (d <= 33)) {
        part = parent?.getInstanceAtDepth?.((-16384 + d))
        if (((part?._totalframes == 9) || (part?._totalframes == 25)) && (phase > 0) && (phase <= part?._totalframes)) {
          part?.gotoAndStop?.(phase)
        }
      }
      return
    }
    if ((code == 99) && (parent?.linkId == 7032)) {
      tread = parent?.getInstanceAtDepth?.(-16378)
      phase = int(v?.[1])
      if ((tread?._totalframes == 9) && (phase > 0) && (phase <= 9)) {
        tread?.gotoAndStop?.(phase)
      }
      return
    }
    if ((code == 19) || (code == 98) || ((code >= 73) && (code <= 83))) {
      unit = ((code == 19) ? parent : ((code == 98) ? parent?.shine : parent?.[r.namedChild?.[(code - 49)]]))
      if (unit == null) {
        return
      }
      cf = new Color(unit)
      cf?.setTransform?.({"ra": int(v?.[1]), "rb": int(v?.[2]), "ga": int(v?.[3]), "gb": int(v?.[4]), "ba": int(v?.[5]), "bb": int(v?.[6]), "aa": int(v?.[7]), "ab": int(v?.[8])})
      unit.hasColor = true
    }
    if (child != null) {
      if (child?.hasColor) {
        cf = new Color(child)
        cf?.setTransform?.({"ra": 100, "rb": 0, "ga": 100, "gb": 0, "ba": 100, "bb": 0, "aa": 100, "ab": 0})
        child.hasColor = false
      }
      r.viewTransform?.(child, v, 1)
      child._visible = ((int(v?.[8]) & 1) > 0)
      if ((code >= 44) && (code <= 47) && (parent?.linkId == 8069)) {
        lamp = int((int(v?.[8]) / 4))
        if ((lamp >= 1) && (lamp <= 20) && (child?.point?._totalframes == 20)) {
          child?.point?.gotoAndStop?.(lamp)
        }
      }
    }
  }

  function viewRow(row) {
    let sub, v, uid, link, layer, d, key, c, name, cf, flags, palette, k
    sub = row?.split?.(";")
    v = sub?.[0]?.split?.(",")
    uid = int(v?.[0])
    link = int(v?.[1])
    layer = r.groups?.[int(v?.[2])]
    d = int(v?.[3])
    key = ("v" + uid)
    c = r.views?.[key]
    if ((c == null) || (c?._parent != layer) || (c?.linkId != link) || (c?.coUid != uid)) {
      if ((c != null) && (c?.coUid == uid)) {
        c?.removeMovieClip?.()
      }
      name = r.assets?.[link]
      c = layer?.attachMovie?.(name, key, d)
      if (c == null) {
        r.missing += 1
        return
      }
      c.coUid = uid
      c.linkId = link
      put(r.views, key, c)
    }
    if (c?.getDepth?.() != d) {
      c?.swapDepths?.(d)
    }
    c.frameSeen = r.renderId
    if (c?.hasColor) {
      cf = new Color(c)
      cf?.setTransform?.({"ra": 100, "rb": 0, "ga": 100, "gb": 0, "ba": 100, "bb": 0, "aa": 100, "ab": 0})
      c.hasColor = false
    }
    r.viewTransform?.(c, v, 4)
    flags = int(v?.[11])
    palette = (flags & 48)
    if (palette != (c?.coPalette & 48)) {
      if (palette == 16) {
        c.filters = [r.armored]
      } else {
        if (palette == 32) {
          c.filters = [r.mono]
        } else {
          c.filters = []
        }
      }
      c.coPalette = palette
    }
    if (c?.g != null) {
      put(c?.g, "_visible", ((flags & 4) > 0))
    }
    k = 1
    while (k < sub?.length) {
      r.viewBone?.(c, sub?.[k]?.split?.(","))
      k += 1
    }
    if ((flags & 3) == 2) {
      r.me = c
    }
    if ((flags & 3) == 1) {
      r.daLeader = c
    }
  }

  function viewApply(line) {
    let packet, head, n, i, k, v
    if ((line == null) || (line == "")) {
      return
    }
    // A local press can precede the next network snapshot by several frames.
    // Redraw only this guest actor. Leave the authoritative tick, sounds and
    // lifetime of the rest of the scene untouched.
    if (line?.charAt?.(0) == "@") {
      r.viewRow?.(line?.substr?.(1))
      return
    }
    packet = line?.split?.("|")
    head = packet?.[0]?.split?.(",")
    r.last = int(head?.[0])
    r.renderId += 1
    put(r.scene, "_x", (Number(head?.[1]) / 10))
    put(r.scene, "_y", (Number(head?.[2]) / 10))
    r.viewMusic?.(int(head?.[3]))
    n = 4
    while (n < head?.length) {
      r.viewSound?.(int(head?.[n]))
      n += 1
    }
    i = 1
    while (i < packet?.length) {
      r.viewRow?.(packet?.[i])
      i += 1
    }
    for (k of names(r.views)) {
      v = r.views?.[k]
      if ((v == null) || (v?.frameSeen != r.renderId)) {
        if (v != null) {
          v?.removeMovieClip?.()
        }
        remove(r.views, k)
      }
    }
  }

  function viewTick() {
    let line, args
    line = port.c2view(r.last, r.missing)
    if ((line == null) || (line == "")) {
      return
    }
    if (line?.charAt?.(0) == "!") {
      args = line?.substr?.(1)?.split?.("~")
      r.viewApply?.(args?.[2])
      r.daAdvance?.(args)
      return
    }
    if (r.daLocalSection > 0) {
      r.daAbandon?.()
    }
    r.viewApply?.(line)
  }

  function viewBoot() {
    let i, names
    r.stop?.()
    r.daBoot?.()
    r.last = -1
    r.renderId = 0
    r.missing = 0
    r.track = 0
    r.armored = new ColorMatrixFilter(r.STR_ColorMatrix)
    r.mono = new ColorMatrixFilter(r.BW_ColorMatrix)
    r.daBehind = r.createEmptyMovieClip?.("panorama", 0)
    r.scene = r.createEmptyMovieClip?.("main", 1)
    r.groups = []
    r.views = {}
    r.sounds = {}
    r.mixer = r.createEmptyMovieClip?.("mixer", 2)
    r.musicBus = r.createEmptyMovieClip?.("musicBus", 3)
    r.bgm = new Sound(r.musicBus)
    i = 0
    names = ["bg", "objects", "enemies", "others", "players", "netEffects", "front"]
    while (i < 7) {
      r.groups?.push?.(r.scene?.createEmptyMovieClip?.(names?.[i], ((i < 5) ? i : (i + 1))))
      i += 1
    }
    r.main?.createEmptyMovieClip?.("effects", r.main?.getNextHighestDepth?.())
    r.onEnterFrame = r.viewTick
  }

  Object.assign(r, {
    viewMusic, viewSound, viewTransform, viewBone, viewRow, viewApply,
    viewTick, viewBoot,
  })
}
