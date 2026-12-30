export default function install({r, int, kind, names}) {

  // Schema shared by the two local overlays. Nothing received as a string is
  // ever evaluated. Actor data and callbacks are scoped to the current section.
  function daEnabled() {
    let covered
    covered = (((r.stages == 1) && (r.stages_section >= 1) && (r.stages_section <= 3)) || ((r.stages == 2) && (r.stages_section >= 1) && (r.stages_section <= 7)))
    if (r.stages == 3) {
      covered = ((r.stages_section >= 1) && (r.stages_section <= 16))
    }
    if (r.stages == 4) {
      covered = ((r.stages_section >= 1) && (r.stages_section <= 24))
    }
    return (covered && ((r.streaming == true) || (r.daLocal == true)))
  }

  function daN(x) {
    if ((x == null) || isNaN(x)) {
      return 0
    }
    return int(x)
  }

  function daMode(p) {
    if (p?.states == "jump") {
      return 1
    }
    if (p?.states == "crouch") {
      return 2
    }
    if (p?.states == "walk") {
      return 3
    }
    if (p?.states == "run") {
      return 4
    }
    return 0
  }

  function daReason(how) {
    let words, n
    words = ["shoot", "fly", "blow", "push", "elec", "kill", "burn", "cut", "fire", "bomb", "knife", "ice", "hit", "boom", "h2so4"]
    n = 0
    while (n < words?.length) {
      if (how == words?.[n]) {
        return n
      }
      n += 1
    }
    return 0
  }

  function daReasonName(n) {
    let words
    words = ["shoot", "fly", "blow", "push", "elec", "kill", "burn", "cut", "fire", "bomb", "knife", "ice", "hit", "boom", "h2so4"]
    return (((n >= 0) && (n < words?.length)) ? words?.[n] : "shoot")
  }

  function daBag(p) {
    let v, j
    v = []
    j = 0
    while (j < 6) {
      v?.push?.(r.daN?.(p?.gun_array?.[j]))
      v?.push?.(r.daN?.(p?.gun_amr?.[j]?.[0]))
      v?.push?.(r.daN?.(p?.gun_amr?.[j]?.[1]))
      j += 1
    }
    return v
  }

  function daClean(rows) {
    let k, o
    if (rows != null) {
      for (k of names(rows)) {
        o = rows?.[k]
        if ((kind(o) == "movieclip") && (o?._parent == rows) && (o?._name == k)) {
          o?.removeMovieClip?.()
        }
      }
    }
  }

  Object.assign(r, {
    daEnabled, daN, daMode, daReason, daReasonName, daBag,
    daClean,
  })
}
