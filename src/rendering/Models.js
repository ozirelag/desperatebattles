/**
 * Desperate Battles shipyard. Units are local to each design. Fabricate each
 * archetype once and clone its scene nodes; geometry & materials stay shared.
 * Local forward is -Z. All dimensions here include the full airframe but
 * exclude light and exhaust.
 */
import * as T from 'three'

const templates = new Map()
function instance(name, fabricate) {
  if (!templates.has(name)) templates.set(name, fabricate())
  return templates.get(name).clone()
}
const white = 0xe0e3da,
  bone = 0xbac3c5,
  silver = 0x8596a4,
  steel = 0x4f6072
const graphite = 0x26313e,
  black = 0x10161e,
  ink = 0x050912,
  orange = 0xff520b
const ice = 0x76edff,
  blue = 0x008dff,
  amber = 0xff830f,
  scarlet = 0xff163c
const tau = 2 * Math.PI
const mix = (a, b, t) => a.map((v, i) => v + t * (b[i] - v))
const add = (a, b) => a.map((v, i) => v + b[i])
const mul = (a, v) => a.map((x) => x * v)
const vector = (p) => new T.Vector3(...p)
const normal = (a, b, c) =>
  vector(b)
    .sub(vector(a))
    .cross(vector(c).sub(vector(a)))
    .normalize()
    .toArray()
const dot = (a, b) => a.reduce((s, q, i) => s + q * b[i], 0)
const group = (name) => Object.assign(new T.Group(), { name })
const rgb = new T.Color()

// Hull paint has a fine grain. Compute in part space so it stays put during
// maneuvers, filtering out frequencies smaller than a screen pixel.
function paint() {
  const mat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.41,
    metalness: 0.31,
    side: T.DoubleSide,
  })
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 vPanel;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPanel = position;')
    shader.fragmentShader =
      `
      varying vec3 vPanel;
      float grain(vec3 p) {
        p = fract(floor(p) * .1031);
        p += dot(p,p.yxz + 33.33);
        return fract((p.x + p.y)*p.z) - .5;
      }
    ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      float footprint = length(fwidth(vPanel));
      float brush = grain(vPanel*vec3(126.,89.,4.))*.18 + grain(vPanel*178.)*.16;
      diffuseColor.rgb *= 1. + brush*(1.-smoothstep(.005,.025,footprint))
                              + grain(vPanel*vec3(20.,31.,8.))*.062*(1.-smoothstep(.02,.1,footprint));
    `
      )
  }
  return mat
}

// Small analytic environment reflection so canopy highlights move with the eye
// even without a reflection probe.
const canopy = new T.ShaderMaterial({
  side: T.DoubleSide,
  vertexShader: `
    varying vec3 eye;
    varying vec3 n;
    void main() {
      n = normalize(mat3(modelMatrix)*normal);
      vec4 world = modelMatrix*vec4(position,1.);
      eye = cameraPosition-world.xyz;
      gl_Position = projectionMatrix*viewMatrix*world;
    }
  `,
  fragmentShader: `
    varying vec3 eye;
    varying vec3 n;
    void main() {
      vec3 v = normalize(eye);
      vec3 r = reflect(-v,normalize(n));
      float f = pow(1.-abs(dot(normalize(n),v)),2.);
      float limb = 1. - smoothstep(.0,.29,abs(r.y-.54 + r.x*.35));
      vec3 color = vec3(.002,.013,.034) + vec3(.018,.12,.29)*max(r.y,0.);
      color += vec3(.19,.61,.94)*(f*.84 + pow(limb,3.)*.75);
      color += vec3(.8,1.,1.25)*pow(max(dot(r,normalize(vec3(.4,.8,-.25))),0.),120.)*3.;
      gl_FragColor = vec4(color,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
})
const materials = {
  armor: new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.45,
    metalness: 0.31,
    side: T.DoubleSide,
  }),
  paint: paint(),
  glass: canopy,
  glow: new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, toneMapped: false }),
  plasma: new T.MeshBasicMaterial({
    vertexColors: true,
    side: T.DoubleSide,
    toneMapped: false,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    forceSinglePass: true,
  }),
}

// One non-indexed mesh per material keeps hard edges and batches dozens of
// panels, vents and tracery. Colors are authored in sRGB and stored linear.
class Forge {
  constructor(layer = 'armor') {
    this.layer = layer
    this.batches = {}
  }
  tri(a, b, c, color, brightness = 1) {
    const data = (this.batches[this.layer] ??= { xyz: [], rgb: [] })
    data.xyz.push(...a, ...b, ...c)
    const { r, g, b: bl } = rgb.setHex(color)
    if (typeof brightness === 'number')
      data.rgb.push(
        r * brightness,
        g * brightness,
        bl * brightness,
        r * brightness,
        g * brightness,
        bl * brightness,
        r * brightness,
        g * brightness,
        bl * brightness
      )
    else for (const l of brightness) data.rgb.push(r * l, g * l, bl * l)
  }
  quad(a, b, c, d, color) {
    this.tri(a, b, c, color)
    this.tri(c, d, a, color)
  }
  light(fn) {
    const layer = this.layer
    this.layer = 'glow'
    fn()
    this.layer = layer
  }
  // An octagonal fuselage cross section described by z, width (half),
  // floor, roof, lateral center and chamfer factor.
  loft(rows, material, caps = true) {
    const hull = rows.map(([z, w, floor, roof, x = 0, ch = 0.34]) => {
      const h = (roof - floor) * ch
      return [
        [-w * (1 - ch), roof],
        [w * (1 - ch), roof],
        [w, roof - h],
        [w, floor + h],
        [w * (1 - ch), floor],
        [-w * (1 - ch), floor],
        [-w, floor + h],
        [-w, roof - h],
      ].map(([a, b]) => [x + a, b, z])
    })
    if (caps) for (const ring of [hull[0], hull.at(-1)]) this.poly(ring, material)
    for (let i = 1; i < hull.length; i++)
      for (let k = 0; k < 8; k++) {
        const j = (k + 1) % 8
        this.quad(hull[i - 1][k], hull[i - 1][j], hull[i][j], hull[i][k], material)
      }
    return hull
  }
  poly(points, color) {
    for (let i = 2; i < points.length; i++) this.tri(points[0], points[i - 1], points[i], color)
  }
  // A convex planform in XZ with a bevel at the upper perimeter.
  plate(points, y, t, color, bevel = 0.07, side = graphite) {
    const base = points.map(([x, z]) => [x, y, z])
    const center = mul(base.reduce(add), 1 / base.length)
    const top = base.map((p) => add(mix(p, center, bevel), [0, t, 0]))
    const edge = base.map((p) => add(p, [0, t * 0.62, 0]))
    this.poly(base, side)
    this.poly(top, color)
    for (let i = 0; i < base.length; i++) {
      const j = (i + 1) % base.length
      this.quad(base[i], edge[i], edge[j], base[j], side)
      this.quad(edge[i], top[i], top[j], edge[j], color)
    }
  }
  tube(a, b, r, color, n = 8, r2 = r, cap = true) {
    const dir = vector(b).sub(vector(a)).normalize()
    const u = new T.Vector3(Math.abs(dir.x) > 0.85 ? 0 : 1, Math.abs(dir.x) > 0.85 ? 1 : 0, 0)
      .cross(dir)
      .normalize()
    const v = dir.clone().cross(u)
    const ring = (p, w) =>
      Array.from({ length: n }, (_, i) => {
        const t = (i * tau) / n
        return vector(p)
          .addScaledVector(u, w * Math.cos(t))
          .addScaledVector(v, w * Math.sin(t))
          .toArray()
      })
    const near = ring(a, r),
      far = ring(b, r2)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      this.quad(near[i], near[j], far[j], far[i], color)
    }
    if (cap) {
      this.poly(near, color)
      this.poly(far, color)
    }
  }
  finish(node) {
    for (const [name, { xyz, rgb }] of Object.entries(this.batches)) {
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
      geometry.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
      geometry.computeVertexNormals()
      geometry.computeBoundingSphere()
      const mesh = new T.Mesh(geometry, materials[name])
      mesh.name = name
      node.add(mesh)
    }
    return node
  }
}

// Map rectangular panel coordinates to arbitrary slanted armor faces. Allows
// panel and decal positions to follow taper and sweep without z fighting.
function skin(f, [a, b, c, d], out = [0, 1, 0]) {
  let n = normal(a, b, c)
  if (dot(n, out) < 0) n = mul(n, -1)
  const p = (u, v, lift = 0) => add(mix(mix(a, b, u), mix(d, c, u), v), mul(n, lift))
  const line = (x, y, w, h, color, lift = 0.01) =>
    f.quad(p(x, y, lift), p(x + w, y, lift), p(x + w, y + h, lift), p(x, y + h, lift), color)
  const panel = (x, y, w, h, color, lift = 0.035) => {
    // Recessed gasket, exposed chamfer, paint.
    const uv = [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ]
    const base = uv.map(([u, v]) => p(u, v, 0.001))
    const rim = uv.map(([u, v]) => p(u, v, lift * 0.64))
    const top = uv.map(([u, v]) => p(u + (x + w / 2 - u) * 0.04, v + (y + h / 2 - v) * 0.025, lift))
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      f.quad(base[i], base[j], rim[j], rim[i], black)
      f.quad(rim[i], rim[j], top[j], top[i], color)
    }
    f.quad(...top, color)
  }
  return { p, line, panel }
}
const sideOf = (h, i, k) => [h[i][k], h[i][(k + 1) % 8], h[i + 1][(k + 1) % 8], h[i + 1][k]]

// Small registration stencil cut from seven-segment style strokes.
function serial(s, u, v, w, h, paint, l) {
  const mark = (x, y, dx, dy) => s.line(u + x * w, v + y * h, w * dx, h * dy, paint, l)
  mark(0, 0, 0.4, 0.15)
  mark(0, 0.85, 0.4, 0.15)
  mark(0, 0.12, 0.1, 0.74)
  mark(0.3, 0.12, 0.1, 0.74)
  mark(0.53, 0.85, 0.43, 0.15)
  mark(0.86, 0.41, 0.1, 0.49)
  mark(0.71, 0.3, 0.25, 0.15)
  mark(0.71, 0, 0.1, 0.31)
}

function airframe() {
  const ship = group('hero')
  const f = new Forge('paint')
  const hull = f.loft(
    [
      [-5, 0.15, -0.16, 0.015],
      [-4.35, 0.38, -0.29, 0.16],
      [-2.65, 0.79, -0.5, 0.45],
      [-1.44, 0.94, -0.55, 0.58],
      [0.12, 1.01, -0.58, 0.61],
      [1.19, 0.94, -0.55, 0.76],
      [2.45, 0.81, -0.5, 0.67],
      [3.93, 0.62, -0.45, 0.5],
      [4.62, 0.52, -0.33, 0.26],
    ],
    graphite
  )
  for (let i = 0; i < hull.length - 1; i++) {
    const top = skin(f, sideOf(hull, i, 0))
    top.panel(
      0.016,
      0.019,
      0.968,
      0.962,
      [steel, white, bone, graphite, graphite, white, bone, steel][i],
      0.038
    )
    if (i < 2) top.line(0.35, 0.01, 0.3, 0.98, i ? orange : black, 0.052)
    if (i === 1) for (const j of [0.06, 0.76]) top.line(j, 0.45, 0.18, 0.03, black, 0.05)
    if (i > 4) {
      top.line(0.35, 0.016, 0.3, 0.963, graphite, 0.041)
      top.line(0.46, 0.016, 0.08, 0.963, orange, 0.047)
      for (let j = 0; j < 5; j++)
        for (const k of [0.09, 0.71]) top.line(k, 0.15 + j * 0.15, 0.2, 0.092, black, 0.052)
    }
    for (const k of [1, 7]) {
      const s = skin(f, sideOf(hull, i, k))
      s.panel(0.015, 0.015, 0.965, 0.967, [steel, bone, white, white, bone, bone, silver, graphite, steel][i])
      const z = k === 1 ? 0.81 : 0.08
      if (i >= 1 && i < 5) s.line(z, 0.02, 0.105, 0.95, orange, 0.042)
      if (i === 2) serial(s, 0.25, 0.1, 0.48, 0.49, graphite, 0.054)
      if (i === 1) s.line(0.21, 0.08, 0.58, 0.026, black, 0.042)
    }
    for (const k of [2, 6]) {
      const s = skin(f, sideOf(hull, i, k), [k === 2 ? 1 : -1, 0, 0])
      s.panel(0.45, 0.017, 0.5, 0.965, i === 2 ? orange : steel, 0.017)
      s.line(0.1, 0.09, 0.15, 0.5, ink, 0.009)
      if (i === 1 || i === 2) f.light(() => s.line(0.13, 0.19, 0.08, 0.3, ice, 0.012))
    }
  }
  // Tinted, faceted canopy and pressure seal. A dark brow continues down
  // the upper skin, tying the canopy visually to the spine.
  f.loft(
    [
      [-2.67, 0.41, 0.34, 0.54],
      [-1.61, 0.63, 0.45, 0.9],
      [-0.21, 0.62, 0.49, 1.04],
      [0.64, 0.46, 0.55, 0.9],
      [1.24, 0.29, 0.56, 0.78],
    ],
    black
  )
  f.layer = 'glass'
  const hood = f.loft(
    [
      [-2.55, 0.37, 0.43, 0.565],
      [-1.55, 0.574, 0.5, 1.01],
      [-0.32, 0.555, 0.59, 1.155],
      [0.55, 0.431, 0.615, 0.971],
    ],
    ink
  )
  f.layer = 'paint'
  for (const i of [0, 2, 3])
    for (const k of [7, 0, 1]) f.tube(hood[i][k], hood[i][(k + 1) % 8], i === 2 ? 0.024 : 0.038, graphite, 5)
  for (const k of [2, 7]) for (let i = 0; i < 3; i++) f.tube(hood[i][k], hood[i + 1][k], 0.027, silver, 5)
  f.loft(
    [
      [0.54, 0.476, 0.61, 0.98],
      [1.32, 0.418, 0.61, 0.91],
      [2.26, 0.25, 0.6, 0.725],
    ],
    bone
  )
  for (const sign of [-1, 1]) {
    wing(f, sign)
    nacelle(f, sign)
    tail(f, sign)
  }
  f.finish(ship)
  ship.add(
    plumes(
      [
        [-1.39, 0.065, 0.5],
        [1.39, 0.065, 0.5],
      ],
      4.74,
      false
    )
  )
  return ship
}

function wing(f, s) {
  const outline = (pts) => pts.map(([x, z]) => [s * x, z])
  // Main swept spar with staggered trailing edges and separate winglets.
  f.plate(
    outline([
      [0.69, -2.48],
      [4.32, 3.21],
      [4.15, 4.13],
      [0.65, 3.34],
    ]),
    -0.22,
    0.245,
    graphite,
    0.015,
    black
  )
  f.plate(
    outline([
      [0.84, -2.28],
      [3.76, 2.47],
      [3.73, 3.61],
      [0.8, 3.17],
    ]),
    -0.11,
    0.3,
    steel,
    0.038
  )
  const inner = skin(f, [
    [s * 1.62, 0.21, -0.9],
    [s * 3.69, 0.21, 2.46],
    [s * 3.66, 0.21, 3.53],
    [s * 1.56, 0.21, 3.18],
  ])
  inner.panel(0.016, 0, 0.966, 0.16, bone, 0.06)
  inner.panel(0.016, 0.172, 0.268, 0.602, white, 0.075)
  inner.panel(0.294, 0.172, 0.12, 0.602, orange, 0.075)
  inner.panel(0.424, 0.172, 0.05, 0.602, orange, 0.075)
  inner.panel(0.487, 0.172, 0.488, 0.602, bone, 0.069)
  inner.panel(0.016, 0.795, 0.47, 0.193, steel, 0.035)
  inner.panel(0.5, 0.795, 0.48, 0.193, graphite, 0.035)
  serial(inner, 0.57, 0.34, 0.29, 0.34, graphite, 0.078)
  for (let i = 0; i < 7; i++) inner.line(0.138, 0.31 + i * 0.054, 0.109, 0.033, black, 0.081)
  for (let i = 0; i < 4; i++) {
    inner.line(0.7, 0.21 + i * 0.018, 0.125 - i * 0.019, 0.012, graphite, 0.08)
    inner.line(0.04 + i * 0.108, 0.86, 0.088, 0.061, ink, 0.04)
  }
  inner.line(0.89, 0.205, 0.03, 0.543, white, 0.087)
  inner.line(0.932, 0.205, 0.008, 0.543, white, 0.087)
  // Highlighted leading-edge slats and a split wing tip with beacons.
  f.plate(
    outline([
      [1.89, -0.6],
      [3.79, 2.38],
      [3.79, 2.65],
      [1.89, -0.38],
    ]),
    -0.09,
    0.285,
    white,
    0.033
  )
  f.plate(
    outline([
      [3.78, 2.45],
      [4.32, 3.28],
      [4.19, 4.1],
      [3.77, 3.86],
    ]),
    -0.14,
    0.336,
    orange,
    0.085
  )
  f.plate(
    outline([
      [1.95, 3.3],
      [3.61, 3.66],
      [3.67, 4.255],
      [2.47, 3.93],
    ]),
    -0.24,
    0.36,
    bone,
    0.05
  )
  f.plate(
    outline([
      [3.74, 3.44],
      [3.96, 3.66],
      [3.99, 4.14],
      [3.77, 4.09],
    ]),
    0.14,
    0.124,
    black
  )
  f.light(() => {
    f.tube([s * 4.22, 0.115, 3.36], [s * 4.17, 0.115, 3.91], 0.036, ice, 6)
    f.tube([s * 3.9, 0.243, 3.62], [s * 3.9, 0.243, 4.08], 0.032, ice, 5)
  })
  // Articulated sensor booms under each leading edge.
  const x = 2.3 * s
  f.loft(
    [
      [-0.65, 0.066, -0.14, 0.042, x],
      [-0.12, 0.137, -0.24, 0.077, x],
      [0.77, 0.171, -0.31, 0.24, x],
      [1.28, 0.09, -0.13, 0.275, x],
    ],
    graphite
  )
  f.tube([x, -0.073, -1.29], [x, -0.073, 0.3], 0.064, steel)
  f.tube([x, -0.073, -1.39], [x, -0.073, -0.91], 0.084, black)
  f.light(() => f.tube([x, -0.073, -1.41], [x, -0.073, -1.399], 0.052, ice))
}

function nacelle(f, s) {
  const x = 1.39 * s
  const engine = f.loft(
    [
      [-1.8, 0.27, -0.24, 0.2, x * 0.8],
      [-0.86, 0.49, -0.48, 0.49, x * 0.93],
      [0.39, 0.6, -0.63, 0.69, x],
      [1.44, 0.63, -0.66, 0.765, x],
      [2.83, 0.61, -0.641, 0.73, x],
      [3.64, 0.54, -0.56, 0.578, x],
      [4.14, 0.57, -0.55, 0.59, x],
    ],
    black
  )
  f.tube([x * 0.8, -0.02, -1.812], [x * 0.8, -0.02, -1.79], 0.18, graphite)
  f.light(() => f.tube([x * 0.8, -0.02, -1.82], [x * 0.8, -0.02, -1.812], 0.104, ice))
  for (let i = 0; i < engine.length - 1; i++) {
    const p = skin(f, sideOf(engine, i, 0))
    const color = [white, graphite, bone, white, graphite, steel][i]
    p.panel(0.019, 0.025, 0.962, 0.953, color, 0.055)
    if (i === 1 || i === 4) {
      p.line(0.124, 0.082, 0.752, 0.84, black, 0.061)
      for (let j = 0; j < 7; j++) p.line(0.147, 0.132 + j * 0.108, 0.706, 0.055, steel, 0.066)
      f.light(() => p.line(0.227, 0.86, 0.545, 0.04, ice, 0.07))
    } else if (i === 2 || i === 3) {
      p.line(0.08, 0.035, 0.19, 0.925, orange, 0.071)
      p.line(0.3, 0.035, 0.043, 0.925, orange, 0.071)
      if (i === 2) for (let j = 0; j < 4; j++) p.line(0.51, 0.25 + j * 0.086, 0.281, 0.035, graphite, 0.066)
    }
    for (const k of [1, 7]) {
      const t = skin(f, sideOf(engine, i, k))
      t.panel(
        0.028,
        0.02,
        0.935,
        0.957,
        i === 0 || i === 2 ? orange : i === 1 ? white : i === 3 ? bone : steel,
        0.047
      )
      if (i === 1) {
        t.line(0.15, 0.182, 0.7, 0.23, graphite, 0.061)
        f.light(() => t.line(0.185, 0.215, 0.63, 0.08, ice, 0.071))
      }
      if (i === 3) for (let j = 0; j < 5; j++) t.line(0.144, 0.37 + j * 0.1, 0.71, 0.053, graphite, 0.055)
    }
    const pSide = skin(f, sideOf(engine, i, s === 1 ? 2 : 6), [s, 0, 0])
    pSide.panel(0.09, 0.055, 0.82, 0.89, graphite, 0.032)
    pSide.line(0.356, 0.12, 0.22, 0.72, ink, 0.042)
    if (i < 2 || i === 5) f.light(() => pSide.line(0.399, 0.14, 0.107, 0.64, ice, 0.046))
  }
  // Petalled exhaust cowling and hot rings.
  const drum = (z1, z2, w, w2, color) => f.tube([x, 0.065, z1], [x, 0.065, z2], w, color, 16, w2)
  drum(4.06, 4.76, 0.525, 0.437, black)
  drum(4.14, 4.27, 0.57, 0.55, steel)
  drum(4.39, 4.54, 0.55, 0.54, graphite)
  drum(4.54, 4.69, 0.536, 0.5, silver)
  for (let i = 0; i < 14; i++) {
    const u = x + 0.509 * Math.cos((tau * i) / 14),
      v = 0.065 + 0.509 * Math.sin((tau * i) / 14)
    f.tube([u, v, 4.518], [u, v, 4.879], 0.06, graphite, 5, 0.031)
  }
  f.light(() => {
    drum(4.301, 4.36, 0.532, 0.532, ice)
    drum(4.695, 4.773, 0.467, 0.46, blue)
    drum(4.778, 4.809, 0.388, 0.388, ice)
  })
}

function tail(f, s) {
  // Outward-canted tail fin built as a double skin, partially buried in nacelle.
  const outer = [
    [1.71, 0.41, 2.12],
    [2.37, 1.71, 4.07],
    [2.39, 1.68, 4.83],
    [1.71, 0.41, 4.113],
  ].map(([x, y, z]) => [x * s, y, z])
  const back = outer.map((p) => add(p, [-0.137 * s, 0, 0]))
  for (let i = 0; i < 4; i++) f.quad(outer[i], outer[(i + 1) % 4], back[(i + 1) % 4], back[i], steel)
  for (const [face, orient] of [
    [outer, s],
    [back, -s],
  ]) {
    const side = skin(f, face, [orient, 0, 0])
    f.quad(...face, black)
    side.panel(0, 0, 0.64, 0.73, bone, 0.02)
    side.panel(0.659, 0, 0.162, 0.73, orange, 0.02)
    side.panel(0.84, 0, 0.15, 0.73, graphite, 0.02)
    side.panel(0, 0.76, 0.99, 0.24, graphite, 0.02)
    side.line(0.11, 0.09, 0.46, 0.04, graphite, 0.026)
    f.light(() => side.line(0.911, 0.12, 0.054, 0.47, ice, 0.034))
  }
}

// Duplicate a few tapering emissive layers rather than rendering full-screen
// bloom. A longitudinal gradient keeps the falloff soft from every angle.
function plumes(ports, z, alien) {
  const jet = group('jet')
  const f = new Forge('plasma')
  jet.position.z = z
  for (const [x, y, r] of ports) {
    const plume = (radius, length, color, power) => {
      const slices = 12
      for (let i = 0; i < slices; i++) {
        const pt = (ang, scale, depth) => [
          x + Math.sin((ang * tau) / slices) * scale * r * radius,
          y + Math.cos((ang * tau) / slices) * scale * r * radius,
          depth * length * r,
        ]
        const a = pt(i, 1, 0),
          b = pt(i + 1, 1, 0),
          c = pt(i, 0.5, 0.37),
          d = pt(i + 1, 0.5, 0.37)
        f.tri(a, b, c, color, [power, power, power * 0.34])
        f.tri(c, b, d, color, [power * 0.34, power, power * 0.34])
        f.tri(c, d, pt(0, 0, 1), color, [power * 0.34, power * 0.34, 0])
      }
    }
    plume(1.7, 8, alien ? scarlet : blue, 0.17)
    plume(1.22, 13, alien ? 0xf4104c : 0x008aff, 0.2)
    plume(0.96, 11, alien ? 0xfb1229 : 0x008aff, 0.61)
    plume(0.7, 7, alien ? 0xff5432 : 0x42d9ff, 0.88)
    plume(0.42, 4, alien ? 0xff9671 : 0xb5ffff, 0.93)
  }
  return f.finish(jet)
}

// The invading craft use articulated crescents and ceramic scales around a
// hot geometric iris. Blade count, sweep, camber and orbital fins vary by role.
const designs = {
  // blade count, span, blade tip Z, core radius, dorsal projection, eye orbit
  Scout: [2, 3.9, 3.54, 1.13, 0.48, 0],
  Interceptor: [2, 4.2, -4.7, 1.37, 0.86, 0],
  Bulwark: [4, 4.6, -1.17, 2.47, 1.3, 0],
  Weaver: [3, 4.8, 2.72, 1.3, 1.13, 1],
  Regent: [5, 5.5, -3.69, 1.62, 0.69, 1],
  Titan: [6, 5.3, 1.48, 2.72, 1.6, 2],
}
const shell = 0x392838,
  ceramic = 0x89536a,
  violet = 0x644c7e
function alien(type) {
  const [blades, span, sweep, r, h, rings] = designs[type]
  const hull = group(type)
  const f = new Forge()
  const core = (z1, z2, w, w2, color) => f.tube([0, 0, z1], [0, 0, z2], w, color, 10, w2)
  core(-4.1, -2.17, 0.55 * r, r, shell)
  core(-2.17, 1.2, r, r * 0.91, graphite)
  core(1.2, 4.51, 0.91 * r, 0.54 * r, shell)
  core(-4.31, -4.1, 0.47 * r, 0.64 * r, ceramic)
  core(3.9, 4.55, 0.72 * r, 0.59 * r, ceramic)
  f.light(() => {
    core(-4.42, -4.32, 0.37 * r, 0.453 * r, scarlet)
    core(-4.63, -4.43, 0.1 * r, 0.3 * r, 0xffab63)
    core(-3.55, -3.32, 0.78 * r, 0.79 * r, scarlet)
    core(0.488, 0.624, r, r, scarlet)
    core(4.54, 4.58, 0.52 * r, 0.55 * r, scarlet)
  })
  for (let i = 0; i < blades; i++) {
    const a = (i * tau) / blades + (blades === 4 ? Math.PI / 4 : blades === 3 ? Math.PI / 2 : 0)
    const p = (x, y, z) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), z]
    // Armored crescent with contrasting ridge and negative-space cutouts.
    const nose = p(0.65 * r, 0, -3.9),
      tail = p(0.81 * r, 0, 2.91)
    const tip = p(span, h * 0.61, sweep),
      edge = p(span * 0.79, h * 0.49, sweep + 1.85)
    const ridge = p(r + (span - r) * 0.43, h, sweep * 0.35 - 0.39)
    const belly = p(r + (span - r) * 0.36, -h * 0.61, sweep * 0.29 - 0.28)
    const knee = p(r + (span - r) * 0.5, 0.18, sweep * 0.46 - 1.65)
    for (const [a1, b1, paint] of [
      [nose, knee, ceramic],
      [knee, tip, violet],
      [tip, edge, ceramic],
      [edge, tail, shell],
      [tail, nose, shell],
    ]) {
      f.tri(a1, b1, ridge, paint)
      f.tri(a1, b1, belly, shell)
      const lip = mix(a1, ridge, 0.47),
        lip2 = mix(b1, ridge, 0.47)
      f.light(() => f.quad(lip, lip2, mix(lip2, ridge, 0.084), mix(lip, ridge, 0.084), scarlet))
    }
    const claw = p(0.94 * r, 0, -4.84)
    f.tube(p(1.074 * r, 0, 0.2), claw, 0.18 * r, steel, 4, 0.033)
    f.light(() => f.tube(p(r * 1.18, 0, -1.7), claw, 0.047 * r, scarlet, 4, 0.025))
    if (rings || blades === 4) {
      // Additional overlapping scales on support and command hulls.
      for (let k = 0; k < 3; k++) {
        const base = p(0.82 * r, 0, 0.81 + k * 0.95)
        const peak = p(1.45 * r - k * 0.24, 0.17, 2.6 + k * 1.23)
        f.tube(base, peak, 0.45, shell, 4, 0.038)
        f.light(() => f.tube(mix(base, peak, 0.84), peak, 0.093, scarlet, 4, 0.018))
      }
    }
    if (blades === 2) {
      const fin = p(r * 1.28, h * 2.31, 4.77)
      f.tri(p(1, 0, -0.35), fin, p(0.4, 0.07, 3.27), ceramic)
      f.light(() => f.tube(p(1, 0, -0.35), fin, 0.055, scarlet, 4, 0.01))
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let k = 0; k < 16; k++) {
      const p = (t) => [
        Math.cos((t * tau) / 16) * (r + 1.12),
        Math.sin((t * tau) / 16) * (r + 1.12),
        i ? 1.91 : -2.94,
      ]
      f.tube(p(k), p(k + 0.8), 0.226, violet, 5)
      f.light(() => f.tube(p(k + 0.76), p(k + 1), 0.157, scarlet, 4))
    }
  }
  f.finish(hull)
  hull.add(plumes([[0, 0, 0.53 * r]], 4.55, true))
  return hull
}

// Local polar coordinates make the station's spinning sections independent
// of the static approach lights and docking port.
const radial = (a, r, z) => [Math.cos(a) * r, Math.sin(a) * r, z]
function habitat(diameter, z, count) {
  const ring = group('habitat')
  const f = new Forge()
  const r = diameter / 2,
    step = tau / count
  for (let i = 0; i < count; i++) {
    const p = (t, u, v) => radial((i + t) * step, r + u, z + v)
    f.tube(p(0, 0, 0), p(1, 0, 0), 2.24, steel, 8)
    if (i % 3 === 0) {
      f.tube(radial(i * step, 8, z), p(0, 0, 0), 1.62, graphite, 6)
      for (const sign of [-1, 1]) {
        f.tube(radial(i * step, 9, z + sign * 3), p(sign * 0.18, -1, sign * 1.02), 0.48, bone, 5)
        f.tube(radial(i * step, r * 0.61, z), p(sign * 0.85, 0, 0), 0.48, silver, 4)
      }
      f.tube(p(0, 1, 0), p(0, 6, 0), 0.58, steel, 6)
      f.light(() => f.tube(p(0, 5.91, 0), p(0, 6.82, 0), 0.62, amber, 6))
    }
    const color = i % 5 === 1 ? orange : i % 2 ? bone : white
    f.tube(p(0.035, 0, 0), p(0.964, 0, 0), 4.79, color, 8)
    f.tube(p(0.18, 0, 0), p(0.82, 0, 0), 4.91, graphite, 8)
    f.tube(p(0.23, 0, 0), p(0.76, 0, 0), 4.99, color, 8)
    const wall = skin(
      f,
      [p(0.06, -2.77, 5.06), p(0.92, -2.77, 5.06), p(0.92, 1.99, 5.06), p(0.06, 1.99, 5.06)],
      [0, 0, 1]
    )
    wall.panel(0, 0, 1, 1, graphite, 0.11)
    wall.line(0.04, 0.09, 0.92, 0.3, color, 0.18)
    for (let j = 0; j < 6; j++) {
      if ((i + j) % 7 !== 1)
        f.light(() => wall.line(0.064 + j * 0.15, 0.58, 0.113, 0.14, j % 4 ? ice : amber, 0.18))
    }
    f.light(() => f.tube(p(0.13, 4.78, 0.23), p(0.84, 4.78, 0.23), 0.21, ice, 4))
  }
  return f.finish(ring)
}

function outpost() {
  const root = group('station')
  const f = new Forge()
  const hub = (z, z2, w, w2, c, cap = true) => f.tube([0, 0, z], [0, 0, z2], w, c, 12, w2, cap)
  hub(-31, -22, 5, 10, graphite)
  hub(-22, -11, 10, 14, bone)
  hub(-11, 14, 14, 12, graphite)
  hub(14, 20, 12, 16, steel)
  hub(20, 27, 16, 15, black)
  hub(27, 34, 15, 13, bone, false)
  hub(27, 34, 10, 9, ink, false)
  hub(26, 28, 9, 9, black)
  f.light(() => {
    hub(-19, -18, 12, 12, amber)
    hub(11, 12.3, 14, 14, ice)
    hub(34.2, 35, 9.16, 9.16, ice, false)
    hub(28.25, 28.75, 7.37, 7.24, blue, false)
  })
  for (let i = 0; i < 12; i++) {
    const a = (tau * i) / 12,
      p = (t, r, z) => radial(a + (tau * t) / 12, r, z)
    f.tube(p(0, 12.7, -15), p(0, 12.7, 17), 1.83, bone, 6)
    f.tube(p(0, 13.19, -9), p(0, 13.19, 8), 1.82, graphite, 6)
    f.tube(p(0, 14.19, 20), p(0, 14.19, 26), 2.9, i % 2 ? bone : orange, 6)
    f.tube(p(0, 15, 19), p(0, 15, 12), 1.7, steel, 6)
    f.quad(p(0, 9, 34), p(1, 9, 34), p(1, 13, 34), p(0, 13, 34), i % 3 ? steel : orange)
    f.quad(p(0.08, 9.4, 34.1), p(0.92, 9.4, 34.1), p(0.92, 12.65, 34.1), p(0.08, 12.65, 34.1), graphite)
    f.light(() => {
      f.tube(p(0.19, 11.5, 34.4), p(0.8, 11.5, 34.4), 0.28, i % 3 ? ice : amber, 4)
      f.tube(p(0.01, 8.36, 28), p(0.01, 8.36, 34.81), 0.148, ice, 5)
      f.tube(p(0.03, 7.46, 27.2), p(0.03, 7.46, 28.96), 0.29, ice, 5)
    })
    if (i % 3 === 0) {
      f.tube(p(0, 13, 27), p(0, 13, 45), 0.687, steel, 5)
      f.tube(p(0, 13, 31), p(0, 13, 35), 1.25, bone, 5)
      f.light(() => f.tube(p(0, 13, 45), p(0, 13, 47), 0.78, ice, 5))
    }
  }
  // Approach deck with inlaid converging chevrons.
  f.plate(
    [
      [-7.4, 26],
      [7.4, 26],
      [6.2, 47],
      [-6.2, 47],
    ],
    -6.02,
    1.43,
    steel,
    0.036
  )
  for (const side of [-1, 1]) {
    f.light(() => {
      f.tube([side * 5.5, -4.53, 29], [side * 5.5, -4.53, 46.4], 0.14, ice, 5)
      for (let i = 0; i < 4; i++)
        f.tube([side * 2.51, -4.54, 34 + i * 3.8], [0, -4.54, 32 + i * 3.8], 0.13, amber, 4)
    })
    const arm = group(side > 0 ? 'armL' : 'armR')
    arm.position.set(side * 14.5, -5.6, 31)
    const tool = new Forge()
    tool.tube([0, 0, 0], [side * 0.3, 1.1, 8], 1.26, bone, 6, 0.75)
    tool.tube([side * 0.3, 1.1, 8], [-side * 3.71, 0.33, 10], 0.85, orange, 6, 0.62)
    tool.light(() => tool.tube([-side * 3.65, 0.33, 10], [-side * 4.45, 0.33, 10], 0.55, ice, 6))
    root.add(tool.finish(arm))
  }
  f.finish(root)
  root.add(habitat(86, -2, 24))
  const rear = habitat(56, -22, 15)
  rear.name = 'reactor'
  root.add(rear)
  const alert = new Forge()
  for (let i = 0; i < 11; i++) {
    const a = i * 2.37
    const r = 14 + (i % 3)
    alert.tube(radial(a, r, 19), radial(a, r + 6, 32 + (i % 4)), 2.99, black, 5, 0.53)
    alert.light(() => {
      alert.tube(radial(a, r, 25), radial(a, r + 5, 32), 1.38, scarlet, 5, 0.18)
      alert.tube(radial(a, r, 28), radial(a, r + 2.14, 36), 0.76, amber, 5, 0.13)
    })
  }
  const fires = alert.finish(group('fires'))
  fires.visible = false
  root.add(fires)
  return root
}

export function heroShip() {
  return instance('hero', airframe)
}
// The shipyard uses the same batched surfaces, cockpit glass, panel stencils
// and engine effects as the original Kestrel. No per-blueprint materials.
export { Forge, skin, sideOf, serial, plumes }

export function enemyShip(type = 'Scout') {
  return instance(type, () => alien(type))
}
export function stationModel() {
  return instance('station', outpost)
}

export function animateModel(group, time, throttle = 1, damaged = false) {
  for (const part of group.children) {
    switch (part.name) {
      case 'jet':
        part.scale.z = 0.31 + Math.abs(throttle) * 0.78 + 0.025 * Math.sin(time * 29)
        break
      case 'habitat':
        part.rotation.z = time * 0.046
        break
      case 'reactor':
        part.rotation.z = -time * 0.082
        break
      case 'armR':
      case 'armL':
        part.rotation.x = Math.sin(time * 0.64) * 0.36
        break
      case 'fires':
        part.visible = Boolean(damaged)
        part.scale.z = 0.977 + 0.029 * Math.sin(time * 13)
        break
    }
  }
}

// The abandoned courier's starboard frame is stripped down to its spars.
// Both salvage and cache sites retain a physical, collidable shell after pickup.
export function salvageModel(wreck) {
  return instance(wreck ? 'courier' : 'container', () => {
    const f = new Forge()
    const root = group(wreck ? 'courier' : 'container')
    const sections = (z, w = 1.25) => [z, w, -w * 0.65, w * 0.65]
    f.loft([sections(-2.7, 0.92), sections(-2.4), sections(2.4), sections(2.7, 0.9)], graphite)
    for (let i = -2; i <= 2; i++) {
      f.loft(
        [sections(i - 0.44, 1.31), sections(i - 0.33, 1.4), sections(i + 0.4, 1.4)],
        i === -2 || i === 2 ? orange : steel
      )
      for (const sign of [-1, 1]) {
        f.tube([sign * 0.94, 0.87, i - 0.45], [sign * 0.94, 0.87, i + 0.41], 0.078, silver, 5)
        f.light(() => f.tube([sign * 1.41, 0.22, i - 0.26], [sign * 1.41, 0.22, i + 0.22], 0.03, amber, 4))
      }
    }
    if (wreck) {
      f.loft([sections(-5.4, 0.43), sections(-4.76, 0.89), sections(-2.45, 0.7)], bone)
      f.loft(
        [
          [-5, 0.5, 0.33, 0.57],
          [-4.7, 0.63, 0.5, 0.86],
          [-3.67, 0.49, 0.48, 0.7],
        ],
        ink
      )
      f.tube([0, 0, 2.5], [0, 0, 4], 0.86, black, 12, 1.2)
      f.tube([0, 0, 3.75], [0, 0, 3.94], 1.23, steel, 12)
      for (const x of [-1, 1]) {
        for (const z of [-1.6, 1.6]) f.tube([x, 0, z], [x * 4.2, 0, z + 0.38], 0.11, steel, 5)
        f.tube([x * 2.2, 0, -1.42], [x * 3.2, 0, 1.8], 0.08, silver, 4)
      }
      for (let i = 0; i < 5; i++) {
        const x = 1.6 + i * 0.62
        f.plate(
          [
            [x, -1.6],
            [x + 0.55, -1.6],
            [x + 0.55, 2.2],
            [x, 2.2],
          ],
          0.11,
          0.1,
          i === 0 ? orange : 0x384563,
          0.015
        )
      }
      f.tube([0, 0.7, -3], [0, 2.6, -3.5], 0.052, silver, 5)
      f.tube([0, 1.4, -3.2], [0.22, 1.7, -3.8], 0.065, steel, 5)
    }
    return f.finish(root)
  })
}
