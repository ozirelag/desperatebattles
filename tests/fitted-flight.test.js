import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Vector3 } from 'three'
import { presets, stock, performanceOf } from '../src/configuration/Design.js'
import { travel } from '../src/configuration/balance.js'
import { faceIndex, TRANSFER_FEE } from '../src/simulation/Shields.js'
import { fly, hurt, systems } from '../src/simulation/Flight.js'
import { enter, distance } from '../src/simulation/Galaxy.js'
import { adjustment } from '../src/simulation/Navigation.js'
import { Simulation } from '../src/simulation/Simulation.js'

function close(value, expected) {
  assert.ok(Math.abs(value - expected) < 1e-8, value + ' differs from ' + expected)
}

const fore = new Vector3(0, 0, -1)
const axes = [
  fore,
  new Vector3(0, 0, 1),
  new Vector3(-1, 0, 0),
  new Vector3(1, 0, 0),
  new Vector3(0, 1, 0),
  new Vector3(0, -1, 0),
]

test('all six faces track the hull, including roll, with stable edge ties', () => {
  const s = new Simulation()
  const p = s.player
  assert.deepEqual(p.faces, [18, 8, 8, 8, 8, 8, 42])
  assert.equal(faceIndex(p, new Vector3(1, 1, 1)), 1)
  assert.equal(faceIndex(p, new Vector3(-1, 1, 0)), 2)
  assert.equal(faceIndex(p, new Vector3()), 0)
  p.q.setFromAxisAngle(axes[1], Math.PI / 2)
  assert.equal(faceIndex(p, axes[3]), 5)
  p.q.setFromAxisAngle(new Vector3(1, 2, -3).normalize(), 2.42)
  axes.forEach((basis, i) => {
    const incoming = basis.clone().applyQuaternion(p.q)
    assert.equal(faceIndex(p, incoming), i)
    hurt(s, 2, incoming)
    assert.equal(p.lastFace, i)
    assert.equal(p.faces[i], p.fit.faces[i] - 2)
  })
  assert.equal(p.shield, 88)
  assert.deepEqual(s.stats.absorbed, Array(6).fill(2))
  assert.deepEqual(s.stats.leaks, Array(6).fill(0))
})

test('swept shots use bearing of origin even at the edge of the canopy', () => {
  const s = new Simulation()
  s.shots.push({
    pos: new Vector3(8, 0, -1),
    vel: new Vector3(0, 0, 430),
    friendly: false,
    damage: 7,
    life: 1,
  })
  s.step(1 / 60)
  assert.equal(s.player.lastFace, 0)
  assert.equal(s.player.faces[0], 11)
  assert.equal(s.player.faces[3], 8)
})

test('direct hits consume one bank, then reserve, then hull with proportional subsystem loss', () => {
  const s = new Simulation()
  const p = s.player
  hurt(s, 58, fore)
  assert.deepEqual(p.faces, [0, 8, 8, 8, 8, 8, 2])
  assert.equal(p.hull, 100)
  assert.equal(p.lastBreach, false)
  hurt(s, 4.2, fore)
  assert.equal(p.shield, 40)
  assert.equal(p.lastBreach, true)
  close(p.hull, 97.8)
  close(Math.min(...Object.values(p.systems)), 90.1)
  assert.equal(s.stats.absorbed[0], 60)
  assert.equal(s.stats.reserveSpent, 42)
  close(s.stats.leaks[0], 2.2)
  hurt(s, 3, axes[1])
  assert.equal(p.lastBreach, false)
  assert.equal(p.faces[1], 5)
})

test('shields off bypasses absorption, standby, recharge and transfers, but armor protects hull', () => {
  const s = new Simulation({ design: presets[1] })
  const p = s.player
  p.shield = 50
  assert.ok(s.action('shield'))
  hurt(s, 12, axes[4])
  close(p.hull, 100 - 12 * (1 - p.fit.armor))
  close(s.stats.leaks[4], 100 - p.hull)
  assert.equal(s.stats.absorbed[4], 0)
  assert.equal(p.lastFace, 4)
  assert.equal(p.lastBreach, true)
  s.time = 15
  systems(s, 1, {})
  assert.equal(s.action('reinforce', 0), false)
  assert.equal(p.shield, 50)
  assert.equal(s.stats.energy, 0)
})

test('one recharge budget across seven banks, with priority routing and spillover', () => {
  const s = new Simulation()
  const p = s.player
  p.shield = 0
  assert.equal(s.action('priority', 'sideways'), false)
  assert.equal(s.action('priority', 'approach'), true)
  systems(s, 1, {})
  close(p.faces[0], p.fit.shieldRegen)
  close(p.shield, p.fit.shieldRegen)
  assert.equal(s.action('priority', 'escape'), true)
  systems(s, 1, {})
  close(p.faces[1], p.fit.shieldRegen)
  systems(s, 1, {})
  close(p.faces[1], p.fit.faces[1])
  assert.ok(p.faces[6] > 0)
  close(p.shield, 3 * p.fit.shieldRegen)
  close(s.stats.energy, 3 * p.fit.shieldCost + 0.52 * p.shield)
  p.shield = 0
  p.systems.shield = 50
  s.action('power', 'shields')
  s.action('priority', 'balanced')
  systems(s, 1, {})
  close(p.shield, p.fit.shieldRegen * 1.45 * 0.5)
  p.faces.forEach((v, i) => close(v, (p.fit.faces[i] * p.shield) / 100))
  systems(s, 100, {})
  assert.deepEqual(p.faces, p.fit.faces)
})

test('manual routing conserves charge and only charges a fee for a valid transfer', () => {
  const s = new Simulation()
  const p = s.player
  hurt(s, 18, fore)
  for (const invalid of [6, -1, 1.5, '0', 1]) assert.equal(s.action('reinforce', invalid), false)
  assert.equal(s.action('reinforce', 0), true)
  assert.deepEqual(p.faces, [10, 6, 6, 6, 6, 6, 42])
  assert.equal(s.action('reinforce', 0), true)
  close(p.faces[0], 18)
  close(p.shield, 82)
  assert.equal(s.action('reinforce', 0), false)
  p.faces = [0, 0, 0, 0, 0, 0, 42]
  assert.equal(s.action('reinforce', 0), false)
  p.faces[2] = 2
  p.energy = TRANSFER_FEE - 1
  assert.equal(s.action('reinforce', 0), false)
  assert.equal(s.stats.energy, 2 * TRANSFER_FEE)
})

test('fitted propulsion, lateral motion, boost, turn and roll affect real controls and consumption', () => {
  const s = new Simulation({ design: presets[2] })
  const p = s.player
  const fit = p.fit
  const dt = 1 / 60
  s.action('setThrottle', 1)
  fly(s, dt, { strafe: 1, lift: -1 })
  close(p.vel.x, (fit.lateralAccel * dt) / Math.SQRT2)
  close(p.vel.y, (-fit.lateralAccel * dt) / Math.SQRT2)
  close(p.vel.z, -fit.acceleration * dt)
  close(s.stats.energy, Math.SQRT2 * fit.thrustCost * dt)
  p.vel.setScalar(0)
  fly(s, dt, { boost: true })
  close(p.vel.z, -fit.boostAccel * dt)
  close(s.stats.energy, dt * ((Math.SQRT2 + 1) * fit.thrustCost + fit.boostCost))
  fly(s, dt, { yaw: 1 })
  close(p.spin.y, -fit.angularAccel * dt)
  close(fore.clone().applyQuaternion(p.q).angleTo(fore), 0.5 * fit.angularAccel * dt ** 2)
  p.q.identity()
  p.spin.setScalar(0)
  fly(s, dt, { roll: 1 })
  close(axes[4].clone().applyQuaternion(p.q).angleTo(axes[4]), 0.5 * fit.rollAccel * dt ** 2)
  for (let step = 0; step < 180; step++) fly(s, dt, { roll: 1 })
  close(p.spin.z, -fit.roll)
})

test('fitted damage, capacitor cost, heat and cooling apply to pulses', () => {
  const design = structuredClone(presets[2])
  design.modules.drive = 0
  design.modules.cooling = 2
  const s = new Simulation({ design })
  const p = s.player
  s.step(1 / 60, { fire: true })
  assert.equal(s.shots[0].damage, p.fit.damage)
  assert.equal(p.heat, p.fit.heat)
  assert.equal(p.cooldown, p.fit.delay)
  close(s.stats.energy, p.fit.shotCost + p.fit.shieldCost / 60)
  s.step(1 / 60)
  close(p.heat, p.fit.heat - p.fit.cooling / 60)
})

test('fitted stores cap salvage and caches, and jump quote matches actual debit', () => {
  const design = structuredClone(stock)
  Object.assign(design.modules, { engines: 0, beam: 0, reactor: 2, drive: 2, kits: 2, torpedoes: 2 })
  const s = new Simulation({ design })
  const p = s.player
  p.energy -= 30
  p.special--
  p.repairs--
  s.galaxy.sectors[0].type = 'Cache'
  s.galaxy.sectors[1].type = 'Salvage'
  enter(s, 0)
  assert.equal(p.special, 6)
  assert.equal(p.energy, 1150)
  enter(s, 1)
  assert.equal(p.repairs, 4)
  const id = 57
  const cost = Math.ceil(
    (travel.base + travel.perSector * distance(s.sector, id)) * (1 + adjustment(s, id)) * p.fit.jumpFactor
  )
  assert.equal(s.cost(id), cost)
  s.action('destination', id)
  assert.ok(s.action('jump'))
  assert.equal(p.energy, p.fit.energy - cost)
  assert.equal(s.stats.energy, cost)
})

test('refit requires an uncontested berth, validates before servicing and preserves service history', () => {
  const s = new Simulation()
  const p = s.player
  assert.equal(s.action('refit', presets[2]), false)
  s.action('priority', 'escape')
  p.pos.copy(s.station.pos)
  p.pos.z += 175
  s.step(1 / 60)
  assert.ok(s.canRefit)
  p.energy = 213
  assert.equal(s.action('refit', { ...presets[2], faces: [1] }), false)
  assert.equal(p.energy, 213)
  s.station.siege = true
  assert.equal(s.action('refit', presets[2]), false)
  s.station.siege = false
  s.station.hp = 0
  assert.equal(s.action('refit', presets[2]), false)
  s.current.station.hp = 100
  const fleet = s.galaxy.fleets[0]
  const sector = fleet.sector
  fleet.sector = s.sector
  assert.equal(s.action('refit', presets[2]), false)
  fleet.sector = sector
  assert.equal(s.action('refit', presets[2]), true)
  assert.deepEqual(s.design, presets[2])
  assert.deepEqual(p.fit, performanceOf(presets[2]))
  assert.equal(p.energy, p.fit.energy)
  assert.equal(p.special, p.fit.special)
  assert.equal(p.repairs, p.fit.repairs)
  assert.equal(p.priority, 'escape')
  assert.deepEqual(p.faces, p.fit.faces)
  assert.equal(s.stats.docks, 1)
})

test('legacy saves convert scalar charge to stock banks without repairing the ship', () => {
  const raw = JSON.parse(new Simulation().save())
  raw.version = 1
  delete raw.design
  for (const key of ['faces', 'priority', 'lastFace', 'lastBreach']) delete raw.player[key]
  for (const key of ['leaks', 'absorbed', 'reserveSpent']) delete raw.stats[key]
  Object.assign(raw.player, { shield: 37, hull: 74, energy: 331 })
  const s = Simulation.load(JSON.stringify(raw))
  assert.deepEqual(s.design, stock)
  close(s.player.shield, 37)
  s.player.faces.forEach((v, i) => close(v, stock.faces[i] * 0.37))
  assert.equal(s.player.hull, 74)
  assert.equal(s.player.energy, 331)
  assert.equal(s.player.lastFace, -1)
  assert.equal(s.player.lastBreach, false)
  assert.equal(s.stats.reserveSpent, 0)
  assert.equal(JSON.parse(s.save()).version, 2)
  assert.equal(Simulation.load(s.save()).save(), s.save())
})

test('saved blueprints and live shields round-trip independently, ignoring injected performance', () => {
  const design = structuredClone(presets[2])
  const s = new Simulation({ design })
  design.modules.beam = 0
  design.faces[0] = 0
  assert.deepEqual(s.design, presets[2])
  hurt(s, 52, axes[2])
  s.action('priority', 'escape')
  const raw = JSON.parse(s.save())
  assert.equal(raw.player.fit, undefined)
  assert.equal(raw.player.shield, undefined)
  Object.assign(raw.player, {
    fit: { armor: 1, damage: 999 },
    shield: 100,
    energy: 9999,
    special: 999,
    repairs: 999,
  })
  const clone = Simulation.load(JSON.stringify(raw))
  assert.equal(clone.save(), s.save())
  assert.equal(clone.player.lastBreach, true)
  assert.equal(clone.player.priority, 'escape')
  assert.equal(clone.player.lastFace, 2)
  raw.player.special = 0.5
  assert.throws(() => Simulation.load(JSON.stringify(raw)), /supply record/)
  raw.player.special = 2
  raw.stats.leaks[3] = -1
  assert.throws(() => Simulation.load(JSON.stringify(raw)), /shield record/)
  raw.stats.leaks[3] = 0
  raw.player.faces[1] = 999
  assert.throws(() => Simulation.load(JSON.stringify(raw)), /shield record/)
})
