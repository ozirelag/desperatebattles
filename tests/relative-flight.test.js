import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { weapons } from '../src/configuration/balance.js'
import { Simulation } from '../src/simulation/Simulation.js'
import { canAssist, intercept } from '../src/simulation/Combat.js'
import { Effects } from '../src/rendering/Effects.js'

const dt = 1 / 60
const nose = new Vector3(0, 0, -1)
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, a + ' differs from ' + b)

function encounter() {
  const s = new Simulation({ mode: 'skirmish', seed: 'relative-flight' })
  s.enemies.length = 1
  s.rocks.length = 0
  const enemy = s.enemies[0]
  s.targetId = enemy.id
  enemy.pos.set(0, 0, -900)
  enemy.cooldown = 10
  return s
}

test('intercept selects the first approach and is invariant under a shared velocity change', () => {
  const origin = new Vector3()
  const target = { pos: new Vector3(0, 0, -600), vel: new Vector3(90, 0, 730) }
  const aim = intercept(origin, target, 430, new Vector3())
  const time = 600 / (730 + Math.sqrt(430 ** 2 - 90 ** 2))
  near(aim.x, 90 * time)
  near(aim.length(), 430 * time)
  const frame = new Vector3(-500, 357, 8200)
  target.vel.add(frame)
  const shifted = intercept(origin, target, 430, new Vector3(), frame)
  near(shifted.distanceTo(aim), 0)
  assert.equal(intercept(origin, target, 430, new Vector3(), frame, time / 2), null)
  target.vel.set(0, 0, 430)
  near(intercept(origin, target, 430, new Vector3()).z, -300)
  target.vel.set(0, 0, -430)
  assert.equal(intercept(origin, target, 430, new Vector3()), null)
  target.vel.set(540, 0, 730)
  assert.equal(intercept(origin, target, 430, new Vector3()), null)
})

test('tracking respects pulse lifetime and cannot snap sideways during a fast crossing', () => {
  const s = encounter()
  const threshold = Math.cos((s.tier.assist * Math.PI) / 180)
  s.target.pos.z = -3000
  assert.equal(s.lead(), null)
  s.player.vel.z = -1200
  assert.ok(s.lead())
  s.target.pos.z = -600
  s.player.vel.set(800, 0, 0)
  const lead = s.lead()
  assert.ok(lead.x < 0)
  assert.equal(canAssist(nose, s.target.pos, lead, threshold), false)
  assert.equal(canAssist(lead.clone().normalize(), s.target.pos, lead, threshold), true)
  s.player.vel.x = 1100
  assert.equal(s.lead(), null)
  assert.equal(canAssist(nose, s.target.pos, s.lead(), threshold), false)
})

test('pulses and guided torpedoes retain launch velocity through course changes and saved games', () => {
  const s = encounter()
  const launch = new Vector3(0, 0, -1200)
  s.player.vel.copy(launch)
  s.step(dt, { fire: true, special: true, advanced: true })
  assert.equal(s.shots.length, 2)
  const pulse = s.shots.find((shot) => !shot.special)
  near(pulse.pos.z - s.player.pos.z, -weapons.speed * dt)
  near(pulse.vel.z, launch.z - weapons.speed)
  const copy = Simulation.load(s.save())
  for (const sim of [s, copy]) {
    sim.player.vel.set(500, 0, 0)
    for (let i = 0; i < 6; i++) sim.step(dt, { advanced: true })
    assert.equal(sim.shots.length, 2)
    for (const shot of sim.shots) {
      assert.deepEqual(shot.launchVelocity, launch)
      near(shot.vel.clone().sub(launch).length(), shot.special ? weapons.seekerSpeed : weapons.speed)
    }
  }
  assert.equal(copy.save(), s.save())
})

test('enemy emitters also inherit the firing ship velocity', () => {
  const s = encounter()
  s.target.cooldown = 0
  s.target.vel.set(50, 20, 0)
  s.step(dt)
  const shot = s.shots.find((item) => !item.friendly)
  assert.deepEqual(shot.launchVelocity, s.target.vel)
  near(shot.vel.clone().sub(s.target.vel).length(), weapons.enemySpeed)
})

test('overtaking a bolt strikes the fore shield even when both swept endpoints miss', () => {
  const s = encounter()
  s.player.vel.z = -7200
  s.shots.push({
    pos: new Vector3(0, 0, -60),
    vel: new Vector3(0, 0, -430),
    friendly: false,
    damage: 5,
    life: 1,
  })
  s.step(dt, { advanced: true })
  assert.equal(s.shots.length, 0)
  assert.equal(s.player.lastFace, 0)
  assert.equal(s.stats.absorbed[0], 5)
})

test('a fast pulse contacts the closest obstruction instead of the first object in the list', () => {
  for (const [rockZ, hits] of [
    [-350, 1],
    [-135, 0],
  ]) {
    const s = encounter()
    s.target.pos.z = -220
    s.rocks.push({ pos: new Vector3(0, 0, rockZ), radius: 15 })
    s.shots.push({
      pos: new Vector3(0, 0, -100),
      vel: new Vector3(0, 0, -30000),
      friendly: true,
      damage: 5,
      life: 1,
    })
    s.step(dt)
    assert.equal(s.shots.length, 0)
    assert.equal(s.stats.hits, hits)
  }
})

test('detached trails follow the launch direction independently of later sideways drift', () => {
  const s = encounter()
  const segments = []
  const recorder = {
    trails: { segment: (a, b) => segments.push(b.clone().sub(a)) },
    flare: { flare() {} },
  }
  for (const special of [false, true]) {
    const speed = special ? weapons.seekerSpeed : weapons.speed
    const shot = {
      special,
      life: (special ? 4 : weapons.range / weapons.speed) - 0.3,
      launchVelocity: new Vector3(7000, 0, 0),
      vel: new Vector3(7000, 0, -speed),
      pos: new Vector3(2100, 0, -0.3 * speed),
    }
    Effects.prototype.playerShot.call(recorder, shot, s.player, {})
  }
  near(segments[0].length(), 135)
  near(segments[1].length(), 0.17 * weapons.seekerSpeed)
  for (const wake of segments) near(wake.x, 0)
})
