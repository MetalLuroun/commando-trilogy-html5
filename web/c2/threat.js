export default function install({r, Math, int}) {

  // Campaign progress, medals and unlocks keep their authored indices.
  // Spawn branches have only three cases, so use the hardest one. Combat
  // formulas can extrapolate, except for bounded animation timers.
  function c2SetTier() {
    r.c2Tier = (2 + Math.min(2, Math.max(0, int(r.game_diff_level))))
    r.c2SafeRate = Math.min(3, r.c2Tier)
  }

  function c2Play(s, n) {
    r.c2SetTier?.()
    return r.c2NativePlay?.apply?.(r, arguments)
  }

  function c2Health(base) {
    // Round once, after scaling the health, to keep the middle step at 2.5x.
    if (r.gameMode == 1) {
      return Math.round((base * (1 + (r.c2Tier * 0.5))))
    }
    return r.c2NativeBlood?.(base)
  }

  // 4960 invokes turn() on every airborne tick, which also changes the sign
  // of its travel velocity. Commit at take-off and unlock on landing.
  function c2RifleFace() {
    if (this._currentframe != 76) {
      this.c2Look?.()
    }
  }

  function c2RifleJump() {
    this.c2Look?.()
    if ((this.move_speed == null) || isNaN(this.move_speed)) {
      this.move_speed = this.speed
    }
    return this.c2Throw?.()
  }

  function c2RifleSpawn() {
    let p
    p = r.c2NativeRifle?.apply?.(r, arguments)
    if ((p != null) && (p?.c2Look == null)) {
      p.c2Look = p?.turn
      p.turn = r.c2RifleFace
      p.c2Throw = p?.move_me2
      p.move_me2 = r.c2RifleJump
    }
    return p
  }

  Object.assign(r, {
    c2SetTier, c2Play, c2Health, c2RifleFace, c2RifleJump, c2RifleSpawn,
  })
  r.c2_spawn_hard__ = 2
  r.c2Tier = 2
  r.c2SafeRate = 2
  r.c2NativePlay = r.play_game
  r.play_game = r.c2Play
  r.c2NativeBlood = r.get_enemy_blood
  r.get_enemy_blood = r.c2Health
  r.c2NativeRifle = r.enemysAction12_2
  r.enemysAction12_2 = r.c2RifleSpawn
}
