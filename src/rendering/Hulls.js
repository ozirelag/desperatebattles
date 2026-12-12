// All human craft share the Kestrel's -Z nose, 10-unit display scale and
// materials. Static details are baked once; refits assemble shared mesh batches.
import * as T from 'three'
import { Forge, skin, serial, sideOf, plumes, heroShip } from './Models.js'

const ink = 0x070e18,
  graphite = 0x26313e,
  steel = 0x516172,
  silver = 0x95a7b7
const ceramic = 0xc4cdd3,
  white = 0xe7ece9,
  ice = 0x77eaff,
  blue = 0x008dff
export const livery = { ember: 0xff520b, glacier: 0x0095e8, gold: 0xffbd13, violet: 0x9757fa }
const accent = livery.ember
const signs = [-1, 1]
const template = new Map()
function part(key, make) {
  if (!template.has(key)) template.set(key, make())
  return template.get(key).clone()
}

function mirrored(points, sign) {
  return points.map(([x, z]) => [sign * x, z])
}

// Arched ceramic fairings and exposed dark joints between each bulkhead.
function fairing(f, rows, colors, stripe, orientation) {
  const hull = f.loft(rows, graphite)
  for (let i = 0; i < rows.length - 1; i++) {
    const deck = skin(f, sideOf(hull, i, 0))
    deck.panel(0.015, 0.02, 0.97, 0.96, colors[i])
    if (i === stripe) {
      deck.line(0.05, 0.07, 0.9, 0.1, ink, 0.05)
      deck.line(0.05, 0.21, 0.9, 0.43, accent, 0.05)
      deck.line(0.06, 0.69, 0.88, 0.065, accent, 0.05)
    } else if (i && i % 2 === 0) {
      for (let k = 0; k < 4; k++) deck.line(0.17, 0.25 + k * 0.12, 0.66, 0.052, ink, 0.05)
    }
    for (const k of [1, 7]) {
      const side = skin(f, sideOf(hull, i, k))
      side.panel(0.025, 0.028, 0.95, 0.944, i === stripe ? accent : i % 2 ? ceramic : steel)
      if (i === 1) f.light(() => side.line(0.32, 0.18, 0.19, 0.64, ice, 0.049))
    }
    for (const k of [2, 6]) {
      if (orientation && k !== (orientation === 1 ? 2 : 6)) continue
      const rail = skin(f, sideOf(hull, i, k), [k === 2 ? 1 : -1, 0, 0])
      rail.panel(0.035, 0.04, 0.93, 0.92, i % 2 ? steel : graphite, 0.05)
      rail.line(0.28, 0.11, 0.4, 0.78, ink, 0.06)
      if (i % 2 === 1) f.light(() => rail.line(0.42, 0.16, 0.12, 0.68, ice, 0.067))
    }
    const keel = skin(f, sideOf(hull, i, 4), [0, -1, 0])
    keel.panel(0.02, 0.03, 0.96, 0.94, i % 2 ? steel : graphite)
    keel.line(0.18, 0.23, 0.64, 0.1, i === 1 ? accent : ink, 0.046)
  }
}

// Seat the cockpit into a pressure seal on the center spine.
function bridge(f, start, base, width, length) {
  const row = (u, w, h) => [start + u * length, w * width, base - 0.14, base + h]
  f.loft([row(-0.05, 0.68, 0.04), row(0.43, 1.13, 0.56), row(0.93, 0.88, 0.49), row(1.2, 0.51, 0.17)], ink)
  f.layer = 'glass'
  const glass = f.loft(
    [row(0, 0.52, 0.18), row(0.42, 1, 0.655), row(0.83, 0.86, 0.62), row(1, 0.59, 0.53)],
    ink
  )
  f.layer = 'paint'
  for (const i of [0, 2, 3]) {
    for (const k of [7, 0, 1]) f.tube(glass[i][k], glass[i][(k + 1) % 8], 0.032, graphite, 5)
  }
  for (const k of [2, 7]) for (let i = 0; i < 3; i++) f.tube(glass[i][k], glass[i + 1][k], 0.034, silver, 6)
}

function stabilizer(f, x, y, z, s, w, h) {
  const top = [
    [x, y, z],
    [x + 0.51, y + h, z + 0.64 * w],
    [x + 0.55, y + h, z + w],
    [x, y, z + 0.91 * w],
  ].map(([a, b, c]) => [a * s, b, c])
  const inside = top.map(([a, b, c]) => [a - s * 0.145, b, c])
  for (let i = 0; i < 4; i++) f.quad(top[i], top[(i + 1) % 4], inside[(i + 1) % 4], inside[i], steel)
  for (const [face, dir] of [
    [top, s],
    [inside, -s],
  ]) {
    const shell = skin(f, face, [dir, 0, 0])
    f.quad(...face, graphite)
    shell.panel(0.03, 0.06, 0.58, 0.88, ceramic)
    shell.panel(0.63, 0.06, 0.24, 0.88, accent)
    shell.line(0.27, 0.21, 0.2, 0.47, ink, 0.047)
    f.light(() => shell.line(0.91, 0.14, 0.035, 0.54, ice))
  }
}

function nozzle(f, x, y, z, r) {
  const disk = (a, b, r1, r2, c) => f.tube([x, y, z + a], [x, y, z + b], r1 * r, c, 16, r2 * r)
  disk(-0.72, -0.05, 0.98, 0.85, ink)
  disk(-0.71, -0.53, 1.04, 0.99, steel)
  disk(-0.32, -0.12, 0.99, 0.93, silver)
  f.light(() => {
    disk(-0.46, -0.39, 1, 1, ice)
    disk(-0.05, -0.01, 0.81, 0.8, blue)
    disk(-0.01, 0, 0.65, 0.57, ice)
  })
  for (let j = 0; j < 12; j++) {
    const a = (j * Math.PI) / 6
    const u = x + Math.cos(a) * r * 0.94,
      v = y + Math.sin(a) * r * 0.94
    f.tube([u, v, z - 0.3], [u, v, z + 0.11], 0.068, graphite, 5, 0.036)
  }
}

// Guardian: broad forward-swept shield vanes and low engines inset in a
// manta planform. The outer blade points forward past the cockpit.
function guardian(f) {
  fairing(
    f,
    [
      [-4.57, 0.52, -0.14, 0.1],
      [-3.96, 0.87, -0.46, 0.29],
      [-2.8, 1.36, -0.57, 0.56],
      [-1.33, 1.5, -0.63, 0.74],
      [0.52, 1.21, -0.76, 0.82],
      [2.49, 1.12, -0.61, 0.72],
      [3.65, 0.74, -0.44, 0.54],
    ],
    [steel, white, ceramic, graphite, white, steel],
    1
  )
  bridge(f, -2.75, 0.645, 0.79, 2.7)
  for (const s of signs) {
    // Wing sandwich, recessed leading and trailing edges, separate shoulder.
    const plate = (points, y, h, c) => f.plate(mirrored(points, s), y, h, c)
    plate(
      [
        [0.78, -2.57],
        [4.84, -1.42],
        [4.7, 0.89],
        [2.4, 3.2],
        [0.7, 3.12],
      ],
      -0.35,
      0.47,
      graphite
    )
    plate(
      [
        [1, -2.34],
        [4.58, -1.33],
        [4.29, 0.44],
        [2.02, 2.51],
        [1, 2.37],
      ],
      -0.06,
      0.29,
      silver
    )
    const wing = skin(f, [
      [s * 1.33, 0.25, -2.18],
      [s * 4.58, 0.25, -1.29],
      [s * 4.14, 0.25, 1.1],
      [s * 1.26, 0.25, 2.8],
    ])
    wing.panel(0.01, 0.01, 0.98, 0.17, white, 0.1)
    wing.panel(0.01, 0.2, 0.62, 0.56, ceramic, 0.095)
    wing.panel(0.65, 0.2, 0.31, 0.56, white, 0.065)
    wing.panel(0.66, 0.79, 0.28, 0.17, accent, 0.055)
    wing.line(0.75, 0.23, 0.065, 0.52, accent, 0.074)
    wing.line(0.69, 0.23, 0.022, 0.52, accent, 0.074)
    for (let j = 0; j < 6; j++) wing.line(0.84, 0.31 + j * 0.058, 0.085, 0.032, graphite, 0.072)
    serial(wing, 0.44, 0.23, 0.14, 0.16, steel, 0.11)

    fairing(
      f,
      [
        [-3.56, 0.067, -0.12, 0.03, s * 4.84],
        [-2.48, 0.28, -0.19, 0.34, s * 4.7],
        [-1.31, 0.47, -0.29, 0.47, s * 4.51],
        [0.39, 0.45, -0.4, 0.46, s * 4.37],
        [1.37, 0.32, -0.21, 0.27, s * 4.14],
      ],
      [steel, accent, white, graphite],
      1,
      s
    )
    stabilizer(f, 4.56, 0.1, -0.83, s, 1.81, 1.02)
    // Split, lower trailing plumes give this hull a wider stance.
    fairing(
      f,
      [
        [-1.44, 0.39, -0.32, 0.44, s * 1.8],
        [-0.33, 0.77, -0.51, 0.86, s * 1.96],
        [1.03, 0.84, -0.7, 0.92, s * 2.02],
        [2.64, 0.78, -0.71, 0.77, s * 2.02],
        [3.55, 0.65, -0.6, 0.64, s * 2.02],
      ],
      [steel, white, ceramic, graphite],
      1,
      s
    )
    nozzle(f, s * 2.02, 0.02, 4.18, 0.64)
    f.light(() => f.tube([s * 0.35, 0.015, -4.58], [s * 0.09, 0.015, -4.58], 0.032, ice, 5))
  }
}

// Dreadnought: a high armored deck between two long square bows. Suspended
// engine pods and transverse trusses leave daylight between the outriggers.
function dreadnought(f) {
  fairing(
    f,
    [
      [-4.16, 0.64, -0.28, 0.28],
      [-3.61, 1, -0.55, 0.54],
      [-2.7, 1.2, -0.87, 0.84],
      [-1, 1.37, -1.02, 1.1],
      [0.66, 1.53, -1.07, 1.21],
      [2, 1.41, -1.1, 1.22],
      [3.73, 1.25, -0.88, 1.07],
      [4.46, 0.98, -0.71, 0.77],
    ],
    [graphite, steel, ceramic, graphite, steel, ceramic, steel],
    2
  )
  bridge(f, -1.92, 1.11, 0.73, 2.43)
  nozzle(f, 0, -0.12, 5, 0.69)
  for (const s of signs) {
    const plate = (points, y, h, c) => f.plate(mirrored(points, s), y, h, c)
    plate(
      [
        [0.43, -3.33],
        [2.48, -2.66],
        [2.45, 3.42],
        [0.68, 2.7],
      ],
      -0.48,
      0.91,
      steel
    )
    for (let j = 0; j < 3; j++) {
      const z = j * 1.13 - 0.5
      plate(
        [
          [1, z - 0.4],
          [3.69, z - 0.12],
          [3.89, z + 0.68],
          [1, z + 0.53],
        ],
        -0.42,
        0.73,
        graphite
      )
      plate(
        [
          [1.48, z - 0.29],
          [3.28, z],
          [3.4, z + 0.36],
          [1.45, z + 0.19],
        ],
        0.19,
        0.28,
        j === 1 ? accent : silver
      )
      f.tube([1.14 * s, -0.55, z], [3.32 * s, -0.55, z + 0.25], 0.147, j === 1 ? accent : steel, 6)
    }
    fairing(
      f,
      [
        [-5.11, 0.27, -0.36, 0.036, s * 1.81],
        [-4.43, 0.53, -0.54, 0.32, s * 1.83],
        [-3, 0.61, -0.67, 0.63, s * 1.8],
        [-1.6, 0.7, -0.64, 0.79, s * 1.75],
        [0.28, 0.75, -0.75, 0.83, s * 1.73],
        [2.69, 0.68, -0.55, 0.72, s * 1.73],
        [3.55, 0.51, -0.47, 0.51, s * 1.72],
      ],
      [steel, white, graphite, ceramic, white, steel],
      2,
      s
    )
    // Forward and side running lights inset into multiple armor layers.
    f.light(() => f.tube([s * 1.81, -0.16, -5.127], [s * 1.81, -0.16, -5.106], 0.119, ice, 8))
    for (let j = 0; j < 4; j++) {
      const z = j * 0.4 + 0.41
      f.tube([s * 1.61, 0.85, z], [s * 1.95, 0.85, z], 0.076, steel, 5)
    }
    fairing(
      f,
      [
        [-1.79, 0.34, -0.42, 0.27, s * 3.43],
        [-0.83, 0.61, -0.66, 0.52, s * 3.47],
        [0.68, 0.7, -0.72, 0.67, s * 3.5],
        [1.94, 0.73, -0.76, 0.84, s * 3.5],
        [3.33, 0.65, -0.68, 0.72, s * 3.5],
        [4.14, 0.62, -0.55, 0.62, s * 3.5],
      ],
      [white, steel, graphite, white, steel],
      1,
      s
    )
    stabilizer(f, 3.87, 0.18, 1.31, s, 2.79, 1.6)
    nozzle(f, s * 3.5, 0.04, 4.76, 0.62)
    for (let k = 0; k < 3; k++)
      f.light(() =>
        f.tube([1.28 * s, -0.23, 3.37 + k * 0.153], [1.69 * s, -0.23, 3.37 + k * 0.153], 0.026, ice, 6)
      )
  }
}

const positions = {
  interceptor: {
    engine: [1.39, 0.065, 4.81, 0.5],
    module: [2.64, -0.24, 1.56],
    cheek: [0.91, 0.22, -1.67],
    vent: [1.39, 0.81, 0.63],
    tip: [3.96, 0.2, 3.15],
    deck: 0.805,
  },
  guardian: {
    engine: [2.02, 0.02, 4.18, 0.64],
    module: [3.35, -0.35, -0.65],
    cheek: [1.23, 0.29, -2.36],
    vent: [2.02, 0.95, 0.36],
    tip: [4.49, 0.49, -1.18],
    deck: 0.838,
  },
  dreadnought: {
    engine: [3.5, 0.04, 4.76, 0.62],
    module: [1.86, -0.68, -2.49],
    cheek: [2.26, 0.36, -2.81],
    vent: [3.5, 0.86, 1.62],
    tip: [3.64, 0.63, -0.63],
    deck: 1.266,
  },
}
function frame(hull, color) {
  let ship
  if (hull === 'interceptor') ship = heroShip()
  else {
    const f = new Forge('paint')
    if (hull === 'guardian') guardian(f)
    else dreadnought(f)
    ship = f.finish(new T.Group())
    const [x, y, z, r] = positions[hull].engine
    const ports = signs.map((sign) => [x * sign, y, r])
    ship.add(plumes(ports, z - 0.05, false))
    if (hull === 'dreadnought') ship.add(plumes([[0, -0.12, 0.64]], 4.95, false))
  }
  ship.name = hull
  if (color !== accent) {
    const body = ship.getObjectByName('paint')
    // Paint only on a private copy of the paint geometry. All other meshes
    // in the Kestrel are shared with the menu, trailer and website viewer.
    if (hull === 'interceptor') body.geometry = body.geometry.clone()
    const colors = body.geometry.getAttribute('color')
    const old = new T.Color(accent),
      next = new T.Color(color)
    for (let i = 0; i < colors.count; i++) {
      if (
        Math.abs(colors.getX(i) - old.r) < 1e-6 &&
        Math.abs(colors.getY(i) - old.g) < 1e-6 &&
        Math.abs(colors.getZ(i) - old.b) < 1e-6
      ) {
        colors.setXYZ(i, next.r, next.g, next.b)
      }
    }
  }
  return ship
}

// Kit hardpoints remain part of their host hull. Count-dependent pieces are
// independent of livery and share a fixed, finite set of mesh buffers.
const modules = {
  engines(f, { engine: [x, y, z, r] }, n) {
    for (const s of signs)
      for (let i = 0; i < n; i++) {
        const end = z - 0.55 + i * 0.155
        f.tube([x * s, y, end], [x * s, y, end + 0.112], r * 1.13, steel, 16, r * 1.08, false)
        f.light(() =>
          f.tube([x * s, y, end + 0.101], [x * s, y, end + 0.127], r * 1.112, ice, 16, r * 1.105, false)
        )
      }
  },
  thrusters(f, { tip: [x, y, z] }, n) {
    for (const s of signs)
      for (let i = 0; i < n; i++) {
        const p = z + i * 0.23
        f.tube([x * s, y - 0.28, p], [x * s, y + 0.13, p], 0.118, graphite, 8, 0.089)
        f.light(() => f.tube([x * s, y + 0.13, p], [x * s, y + 0.14, p], 0.061, ice, 8))
      }
  },
  reactor(f, { deck: y }, n) {
    for (let i = 0; i < n; i++) {
      const z = 1.39 + 0.345 * i
      f.loft(
        [
          [z, 0.43, y - 0.26, y + 0.11],
          [z + 0.09, 0.44, y - 0.26, y + 0.18],
          [z + 0.31, 0.44, y - 0.26, y + 0.18],
        ],
        graphite
      )
      f.light(() => f.tube([-0.25, y + 0.182, z + 0.16], [0.25, y + 0.182, z + 0.16], 0.033, ice, 5))
    }
  },
  drive(f, { deck: y }, n) {
    for (let i = 0; i < n; i++) {
      const z = 2.89 + i * 0.24
      const p = y - i * 0.035
      f.loft(
        [
          [z, 0.51, p - 0.34, p + 0.036],
          [z + 0.14, 0.51, p - 0.34, p + 0.215],
        ],
        silver
      )
      f.light(() => f.tube([-0.35, p + 0.15, z + 0.174], [0.35, p + 0.15, z + 0.174], 0.045, blue, 6))
    }
  },
  armor(f, { cheek: [x, y, z] }, n) {
    for (const s of signs)
      for (let i = 0; i < n; i++) {
        const depth = z + 0.42 * i
        const a = y + 0.096 * i
        f.loft(
          [
            [depth, 0.145, a - 0.32, a + 0.142, (x - 0.06) * s],
            [depth + 0.31, 0.245, a - 0.32, a + 0.26, x * s],
            [depth + 0.41, 0.226, a - 0.32, a + 0.26, x * s],
          ],
          i % 2 ? steel : silver
        )
      }
  },
  cooling(f, { vent: [x, y, z] }, n) {
    for (const s of signs)
      for (let i = 0; i < n * 2; i++) {
        const a = z + 0.145 * i
        f.loft(
          [
            [a, 0.26, y - 0.22, y + 0.082, x * s],
            [a + 0.079, 0.31, y - 0.22, y + 0.217, x * s],
          ],
          graphite
        )
        f.tube([(x - 0.2) * s, y + 0.195, a + 0.069], [(x + 0.2) * s, y + 0.195, a + 0.069], 0.034, silver, 5)
      }
  },
  beam(f, { cheek: [x, y, z] }, n) {
    for (const s of signs) {
      const u = (x + 0.125) * s,
        v = y - 0.35
      f.tube([u, v, z + 0.4], [u, v, z - 0.54], 0.18, steel, 10, 0.117)
      for (let i = 0; i < n; i++) {
        const end = z - 0.55 - i * 0.185
        f.tube([u, v, end + 0.06], [u, v, end - 0.166], 0.18, graphite, 10, 0.16)
        f.light(() => f.tube([u, v, end - 0.14], [u, v, end - 0.17], 0.164, ice, 10))
      }
    }
  },
  torpedoes(f, { module: [x, y, z] }, n) {
    for (let i = 0; i < n; i++) {
      const u = (x + Math.floor(i / 2) * 0.373) * (i % 2 ? 1 : -1)
      f.loft(
        [
          [z - 0.88, 0.067, y - 0.34, y - 0.12, u],
          [z - 0.57, 0.175, y - 0.43, y + 0.12, u],
          [z + 0.82, 0.175, y - 0.43, y + 0.12, u],
          [z + 1, 0.095, y - 0.34, y - 0.15, u],
        ],
        ceramic
      )
      f.tube([u, y - 0.19, z - 0.97], [u, y - 0.19, z - 0.68], 0.122, graphite)
      f.light(() => f.tube([u, y - 0.19, z - 0.98], [u, y - 0.19, z - 0.97], 0.074, 0xff9543))
    }
  },
  kits(f, { deck: y }, n) {
    for (let i = 0; i < n; i++) {
      const z = 0.56 + i * 0.66
      f.loft(
        [
          [z, 0.364, -y - 0.116, -0.26],
          [z + 0.54, 0.364, -y - 0.116, -0.26],
        ],
        steel
      )
      f.plate(
        [
          [-0.22, z + 0.09],
          [0.22, z + 0.09],
          [0.22, z + 0.44],
          [-0.22, z + 0.44],
        ],
        -y - 0.11,
        -0.045,
        white
      )
    }
  },
  generator(f, { deck: y }, n) {
    for (const s of signs)
      for (let i = 0; i < n; i++) {
        const x = 0.645 * s,
          z = 1.29 + i * 0.49
        f.tube([x, y - 0.37, z], [x, y + 0.094, z], 0.193, graphite, 10, 0.171)
        f.tube([x, y + 0.094, z], [x, y + 0.127, z], 0.169, silver, 10, 0.129)
        f.light(() => f.tube([x, y + 0.127, z], [x, y + 0.15, z], 0.102, blue, 10))
      }
  },
}

export function buildShip(design) {
  const hull = Object.hasOwn(positions, design?.hull) ? design.hull : 'interceptor'
  const color = Object.hasOwn(livery, design?.paint) ? livery[design.paint] : accent
  const ship = part(hull + ':' + color, () => frame(hull, color))
  for (const [name, draw] of Object.entries(modules)) {
    const n = design?.modules?.[name]
    if (!Number.isInteger(n) || n < 1 || n > 4) continue
    const kit = part(hull + ':' + name + ':' + n, () => {
      const forge = new Forge('paint')
      draw(forge, positions[hull], n)
      return forge.finish(new T.Group())
    })
    kit.name = 'module-' + name
    ship.add(kit)
  }
  return ship
}
