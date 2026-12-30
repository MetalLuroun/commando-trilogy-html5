import {registerCrate,dropRules} from './supplies.js'

export default function install({r}) {

  // The stock enemy projectile tests targeter.g.hitTest after movement and terrain.
  // Supply a short-lived target with a two-body hit resolver only during that call.
  // A hit rebinds targeter to the intercepted actor before stock damage/FX continue.
  function coJump(p, speed) {
    if ((p?._slot == 2) && r.streaming && !r.daLocal && r.daEnabled?.()) {
      // A mirrored leg keyframe also calls jump_Action. Keep its pose
      // but never allocate a second gravity/terrain callback on the host.
      return
    }
    return r.stockJump?.apply?.(r, arguments)
  }

  function coIntercept(x, y, shape) {
    let bullet, body
    bullet = this.shot
    body = r.coFindBody?.(bullet, bullet?.beforeX, bullet?.beforeY)
    if (body != null) {
      if (bullet?.intended != body) {
        r.intercepts += 1
      }
      r.impacts += 1
      if (r.daEnabled?.() && (body == r.main?.player) && r.daStopAtOne?.(bullet, body)) {
        // The original frame still handles blocking and impact graphics.
        // A non-live target leaves damage to the one-shot resolver.
        bullet.targeter = {"live": false, "_x": body?._x, "_y": body?._y, "up": body?.up}
      } else {
        bullet.targeter = body
      }
      return true
    }
    return false
  }

  function coEnemyFrame() {
    let aim, pos, self, bridge
    aim = this.targeter
    if (aim==null || (!aim.live && (aim===r.main?.player||aim===r.main?.coopPlayer))) {
      aim=r.main?.player?.live?r.main.player:r.main?.coopPlayer
    }
    pos = r.get_map_point?.(this)
    this.beforeX = pos?.[0]
    this.beforeY = pos?.[1]
    this.intended = aim
    self = this
    bridge = self?.coBridge
    bridge._x = aim?._x
    bridge._y = aim?._y
    bridge.up = aim?.up
    self.targeter = bridge
    if (r.daEnabled?.() && (self?.instanceId > 0)) {
      r.daGuard?.(self)
    }
    self?.realFrame?.apply?.(self, [])
    if (self?.targeter == bridge) {
      self.targeter = aim
    }
  }

  function coScopeEnemy(name) {
    let base
    base = r?.[name]
    function wrap() {
      let shot
      const source=arguments[0],m=r.main
      // New enemies can shoot between the spawn frame and the next AI
      // decision point. A cached corpse must not direct a new projectile.
      if(source?.targeter && !source.targeter.live && m &&
          (source.targeter===m.player||source.targeter===m.coopPlayer) &&
          (m.player?.live||m.coopPlayer?.live))source.targeter=m.player.live?m.player:m.coopPlayer
      shot = base?.apply?.(r, arguments)
      if ((shot != null) && (shot?.onEnterFrame != null)) {
        // Keep the native impact sound even after this projectile expires.
        shot.coImpactSound = ((name == "enemy_shootAction") ? arguments?.[3] : arguments?.[7])
        shot.coBridge = {"g": {"shot": shot, "hitTest": r.coIntercept}}
        shot.realFrame = shot?.onEnterFrame
        shot.onEnterFrame = r.coEnemyFrame
      }
      return shot
    }
    r[name] = wrap
  }

  function coAwardFood() {
    r.coEat?.(this)
  }

  function coGround(item) {
    let value
    value = r.baseGround?.apply?.(r, arguments)
    if ((item?.items != null) && ((item?.linkLabel == "各种奖励") || (item?.linkLabel == "各种奖励_武器"))) {
      registerCrate(r,item)
      r.coPick?.(item)
      if (item?.targeter == null) {
        item.targeter = r.noPicker
      }
      if (item?.add_life != null) {
        item.add_life = r.coAwardFood
      }
    }
    return value
  }

  function coShootStep() {
    // AVM1 invokes newer clips before the root. Wait for this tick's
    // scenery and collision targets. A paused viewer must not queue the
    // same projectile more than once, even if its timeline keeps ticking.
    if (r.daLocal) {
      if (this.daScheduled != true) {
        this.daScheduled = true
        r.daNextShots?.push?.(this)
      }
      return
    }
    r.coApplyShot?.apply?.(this, [])
  }

  function coApplyShot() {
    let prev, oldShot
    prev = r.projectileOwner
    r.projectileOwner = this.coOwner
    oldShot = r.daShot
    r.daShot = this
    this.stockStep?.apply?.(this, [])
    r.daShot = oldShot
    r.projectileOwner = prev
  }

  function coScopeShot(name) {
    let base
    base = r?.[name]
    function wrap() {
      let owner, effects, depth, result, shot
      owner = r.active
      if (name == "throwAction") {
        // This stock function creates bomb<depth> but returns void.
        // Scope precisely the object attached by this invocation.
        effects = r.main?.effects
        depth = effects?.getNextHighestDepth?.()
        owner = arguments?.[0]
      }
      result = base?.apply?.(r, arguments)
      shot = result
      if (name == "throwAction") {
        shot = effects?.[("bomb" + depth)]
        if ((shot?._parent != effects) || (shot?.getDepth?.() != depth) || ((shot?.linkLabel != "主角_手雷1") && (shot?.linkLabel != "主角_手雷2"))) {
          return result
        }
      }
      if ((owner != null) && (shot != null) && (shot?.onEnterFrame != null)) {
        shot.coOwner = owner
        shot.daBorn = owner?.deaths
        shot.daGun = owner?.gun_array?.[owner?.gun_point]
        if (r.daLocal && (shot?.exploding != null)) {
          shot.daOrigin = {"instanceId": shot?.instanceId, "daBorn": shot?.daBorn, "daGun": shot?.daGun, "epoch": r.epoch}
          shot.daExplosion = shot?.exploding
          shot.exploding = r.daExplode
        }
        shot.stockStep = shot?.onEnterFrame
        shot.onEnterFrame = r.coShootStep
        // A muzzle frame may run just before the new background. At
        // this point the projectile is still on the old local map.
        if (r.daLocal && !r.daInsideStep) {
          r.daFreshShots?.push?.(shot)
        }
      }
      return result
    }
    r[name] = wrap
  }

  function coParts(enemy, which, px, py) {
    let hits, p
    if (enemy?.isBullet && r.streaming && !r.daLocal && r.daSpentTarget?.(enemy)) {
      // A native shot can follow a guest hit in the very same tick.
      return []
    }
    hits = r.baseParts?.(enemy, which, px, py)
    if ((hits?.length > 0) && enemy?.live && enemy?.isEnemy) {
      p = ((r.active != null) ? r.active : r.projectileOwner)
      if ((p != null) && p?.live) {
        if ((enemy?.prevShot == p?._slot) && ((r.clock - enemy?.prevTick) <= 48)) {
          enemy.agroSlot = p?._slot
          enemy.agroUntil = (r.clock + 42)
        }
        r.threats.damage(enemy,p._slot,1,r.clock)
        enemy.prevShot = p?._slot
        enemy.prevTick = r.clock
      }
    }
    return hits
  }

  function coOverlay() {
    dropRules(r)
    r.noPicker = {"g": null}
    r.projectileOwner = null
    r.stockJump = r.jump_Action
    r.jump_Action = r.coJump
    r.baseGround = r.enemy_check_ground
    r.enemy_check_ground = r.coGround
    r.baseParts = r.check_enemy_parts
    r.check_enemy_parts = r.coParts
    r.coScopeEnemy?.("enemy_shootAction")
    r.coScopeEnemy?.("enemy_tracerAction")
    r.coScopeShot?.("shootAction")
    r.coScopeShot?.("tracerAction")
    r.coScopeShot?.("smasherAction")
  }

  function coBoss(enemy, label) {
    r.bossRef = enemy
    return r.baseHealth?.apply?.(r, arguments)
  }

  // Native poison timelines call this.hitTest(targeter.g) once every 55 frames.
  // Only intercept that test. Retain their movement, timing and disposal.
  function coFront(label, x, y) {
    let mc
    mc = r.baseFront?.apply?.(r, arguments)
    if ((label == "前景_毒气") && (mc != null)) {
      mc.gasTest = mc?.hitTest
      mc.hitTest = r.coGas
      mc.targeter = {"g": {"gas": true}}
    }
    return mc
  }

  function coPoison(mc, p) {
    if (p?.live && !p?.unbreak && mc?.gasTest?.apply?.(mc, [p?.g])) {
      r.coHp?.(p, (0 - (3 + (r.game_diff_level * 2))))
      return true
    }
    return false
  }

  function coGas(point) {
    let h1, h2
    if ((point?.gas != true) || (arguments.length != 1)) {
      return this.gasTest?.apply?.(this, arguments)
    }
    h1 = r.coPoison?.(this, r.main?.player)
    h2 = r.coPoison?.(this, r.main?.coopPlayer)
    if (h1 || h2) {
      r.play_soundAction?.("中毒", false)
    }
    return false
  }

  function coArrow(dir) {
    let arrow
    arrow = r.baseArrow?.(dir)
    if ((r.arrowStep == r.clock) && (r.arrowRef?.coDir != dir)) {
      r.arrowPair = r.arrowRef
    } else {
      r.arrowPair = null
    }
    r.arrowStep = r.clock
    r.arrowRef = arrow
    arrow.coDir = dir
    return arrow
  }

  Object.assign(r, {
    coJump, coIntercept, coEnemyFrame, coScopeEnemy, coAwardFood, coGround,
    coShootStep, coApplyShot, coScopeShot, coParts, coOverlay, coBoss,
    coFront, coPoison, coGas, coArrow,
  })
}
