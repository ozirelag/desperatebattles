import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { buildShip, frameShip } from '../src/rendering/ShipPreview.js'
import { presets, modules, paints } from '../src/configuration/Design.js'

test('shipyard paint and equipment never contaminate other instances', () => {
  for (const design of presets) {
    const skin = (paint) => buildShip({ ...design, paint }).getObjectByName('paint').geometry
    const original = skin('ember')
    const colors = original.attributes.color.array.slice()
    for (const paint of Object.keys(paints)) {
      const batch = skin(paint)
      assert.equal(batch, skin(paint))
      assert.deepEqual(batch.attributes.position.array, original.attributes.position.array)
      if (paint !== 'ember') assert.notDeepEqual(batch.attributes.color.array, colors)
    }
    assert.deepEqual(original.attributes.color.array, colors)
    const empty = buildShip({ ...design, modules: {} })
    for (const name of Object.keys(modules)) {
      const part = 'module-' + name
      assert.ok(!empty.getObjectByName(part))
      const kit = (count) => buildShip({ ...design, modules: { [name]: count } }).getObjectByName(part)
      let vertices = 0
      for (let i = 1; i <= 4; i++) {
        const model = kit(i)
        assert.equal(model.children[0].geometry, kit(i).children[0].geometry)
        const count = model.children[0].geometry.attributes.position.count
        assert.ok(count > vertices)
        vertices = count
      }
    }
  }
})

test('every frame fits through the shipyard orbit at narrow and wide screen ratios', () => {
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 100)
  const point = new T.Vector3()
  for (const design of presets) {
    const full = Object.fromEntries(Object.keys(modules).map((name) => [name, 4]))
    const ship = buildShip({ ...design, modules: full })
    const vertices = []
    ship.traverse((node) => {
      if (!node.isMesh || node.name === 'plasma') return
      for (const attr of Object.values(node.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite))
      const attr = node.geometry.attributes.position
      for (let i = 0; i < attr.count; i++) vertices.push(new T.Vector3().fromBufferAttribute(attr, i))
    })
    // Cover all angles by bounding longitudinal+transverse radius per vertex.
    for (const aspect of [0.8, 1.21, 2.55])
      for (const pitch of [0, 0.5, 0.95, 1.48]) {
        frameShip(camera, -2.25, pitch, aspect)
        for (const v of vertices) {
          const radius = Math.hypot(v.x, v.z)
          assert.ok(
            radius < camera.right &&
              radius * Math.abs(Math.sin(pitch)) + Math.abs(v.y * Math.cos(pitch)) < camera.top
          )
          point.copy(v).project(camera)
          assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1 && Math.abs(point.z) < 1)
        }
      }
  }
})
