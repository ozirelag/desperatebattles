import * as T from 'three'
import { flight } from '../configuration/balance.js'

// These are stationary grains in world space. Slide a repeating volume along
// each axis past the camera, fading at its inscribed sphere before the wrap.
// Transform the field and the ship's velocity into each camera's view space
// so strafe, reverse thrust and drift look consistent in the aft monitor.
const field = /* glsl */ `
attribute vec4 anchor;
attribute vec3 variation;
uniform vec3 eye, velocity;
uniform float intensity, boost, warp, clock;
vec3 relativePosition(){
  float r = anchor.w;
  vec3 delta = mod(anchor.xyz - eye + r, 2.*r) - r;
  return mat3(viewMatrix) * delta;
}
float visibility(vec3 point){
  float d = length(point) / anchor.w;
  float outer = 1.-smoothstep(.65,1.,d);
  float inner = smoothstep(3.,min(17.,anchor.w*.18),-point.z);
  // Preserve the target's silhouette in the central crosshair.
  float peripheral = smoothstep(.045,.30,length(point.xy)/max(.1,-point.z));
  return intensity * outer * inner * (.19+.81*peripheral);
}`

const grainVertex =
  field +
  /* glsl */ `
varying vec2 coord;
varying vec3 tint;
varying float fade;
varying float span;
void main(){
  vec3 point = relativePosition();
  fade = visibility(point);
  if(fade<.005){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }

  // The past view of a stationary grain was displaced by +velocity * shutter.
  // Project both endpoints independently to preserve the vanishing point.
  vec3 travel = mat3(viewMatrix)*velocity;
  float shutter = mix(.014,.034,variation.x) + .008*boost + .028*warp;
  float depth = -point.z;
  shutter = min(shutter,.73*depth/max(.001,travel.z));
  vec3 past = point + travel*shutter;
  vec2 head = point.xy/depth;
  vec2 delta = head - past.xy/(-past.z);
  float distanceOnScreen = length(delta);
  vec2 along = distanceOnScreen>.000001 ? delta/distanceOnScreen : vec2(0.,1.);
  vec2 across = vec2(-along.y,along.x);

  // Width and brightness increase as the fleck reaches the canopy.
  float proximity = 1.-smoothstep(10.,205.,depth);
  float width = (.0044 + .0017*proximity + .0014*boost + .003*warp)
              * mix(.75,1.54,variation.y*variation.y);
  float trail = min(distanceOnScreen,.162 + .1*boost + .19*warp);
  span = trail/width;
  coord = vec2(mix(-1.-span,1.,uv.x),uv.y*2.-1.);
  vec2 offset = width*(along*coord.x + across*coord.y);
  gl_Position = projectionMatrix*vec4((head+offset)*depth,point.z,1.);
  tint = mix(vec3(.53,.79,1.),vec3(.97,.98,1.),variation.z);
  tint = mix(tint,vec3(.36,.76,1.),.49*boost+.43*warp);
  fade *= (.54+.54*variation.y) * (.68+.32*proximity);
}`

const grainFragment = /* glsl */ `
uniform float bloom;
varying vec2 coord;
varying vec3 tint;
varying float fade;
varying float span;
void main(){
  // A sharp, rounded leading edge followed by a thin luminous wake.
  float back = max(0.,-coord.x);
  float tip = max(0.,coord.x);
  float endCap = max(0.,back-span);
  float side = coord.y;
  float r2 = side*side+tip*tip+endCap*endCap;
  float falloff = 1.-smoothstep(0.,span+1.,back);
  float stroke = exp(-r2*25.) * (.20+.65*falloff);
  float glint = exp(-dot(coord,coord)*8.)*.58;
  float halo = exp(-r2*4.) * .21 * bloom * falloff;
  gl_FragColor = vec4(tint,fade*(stroke+glint+halo));
}`

const chipVertex =
  field +
  /* glsl */ `
varying vec4 color;
void main(){
  vec3 point = relativePosition();
  float alpha = visibility(point);
  // Rare faceted mineral fragments. Actual tiny off-axis silhouettes give
  // the nearest layer a different motion cue from the luminous fine dust.
  float t = variation.z*6.283 + clock*(.57+variation.y);
  float c = cos(t), s = sin(t);
  mat2 rotation = mat2(c,s,-s,c);
  vec3 local = position*vec3(.52+variation.x,.43,1.);
  vec3 n = normal;
  local.xy = rotation*local.xy;
  local.yz = rotation*local.yz;
  n.xy = rotation*n.xy;
  n.yz = rotation*n.yz;
  float size = (.065+.23*variation.y)*min(1.,max(0.,-point.z)*.034);
  point += mat3(viewMatrix)*local*size;
  gl_Position = projectionMatrix*vec4(point,1.);
  float lit = max(0.,dot(n,normalize(vec3(-.6,.7,.34))));
  color = vec4(mix(vec3(.14,.18,.25),vec3(.79,.84,.9),lit),.9*alpha);
}`

const chipFragment = /* glsl */ `
varying vec4 color;
void main(){ gl_FragColor=color; }
`

function makeLayer(uniforms, chips) {
  const count = chips ? 128 : 1800
  const shape = chips ? new T.IcosahedronGeometry(1, 0) : new T.PlaneGeometry(2, 2)
  const geometry = new T.InstancedBufferGeometry()
  geometry.setIndex(shape.index)
  for (const [key, attribute] of Object.entries(shape.attributes)) geometry.setAttribute(key, attribute)
  const anchor = new T.InstancedBufferAttribute(new Float32Array(count * 4), 4)
  const variation = new T.InstancedBufferAttribute(new Float32Array(count * 3), 3)

  // Interleave all depths so low detail preserves the parallax ratio.
  const radii = chips ? [93, 137, 173] : [72, 117, 208, 365, 631]
  let seed = chips ? 2733 : 92773
  function random() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  }
  for (let i = 0; i < count; i++) {
    const r = radii[i % radii.length]
    anchor.setXYZW(i, (2 * random() - 1) * r, (2 * random() - 1) * r, (2 * random() - 1) * r, r)
    variation.setXYZ(i, random(), random(), random())
  }
  geometry.setAttribute('anchor', anchor)
  geometry.setAttribute('variation', variation)
  geometry.instanceCount = count
  const mesh = new T.Mesh(
    geometry,
    new T.ShaderMaterial({
      uniforms,
      vertexShader: chips ? chipVertex : grainVertex,
      fragmentShader: chips ? chipFragment : grainFragment,
      blending: chips ? T.NormalBlending : T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    })
  )
  mesh.name = chips ? 'Mineral flecks' : 'Velocity trails'
  mesh.frustumCulled = false
  mesh.visible = false
  return mesh
}

export class Slipstream {
  constructor(scene) {
    this.u = {
      eye: { value: new T.Vector3() },
      velocity: { value: new T.Vector3() },
      intensity: { value: 0 },
      boost: { value: 0 },
      warp: { value: 0 },
      clock: { value: 0 },
      bloom: { value: 1 },
    }
    this.opticalPosition = new T.Vector3()
    this.grains = makeLayer(this.u, false)
    this.chips = makeLayer(this.u, true)
    scene.add(this.grains, this.chips)
  }

  update(s, warp, settings) {
    const { grains, chips, u } = this
    if (!s) {
      grains.visible = chips.visible = false
      this.sim = null
      return
    }
    const p = s.player
    const speed = p.vel.length()
    const low = settings.quality === 'low'
    if (this.sim !== s || this.sector !== s.sector) this.opticalPosition.set(0, 0, 0)
    const dt = this.sim === s ? Math.max(0, s.time - this.time) : 0
    this.sim = s
    this.sector = s.sector
    this.time = s.time
    // Hyperspace freezes ordinary physics. Integrate the corridor's optical
    // velocity on simulation time so pausing also freezes every trail.
    const v = u.velocity.value.copy(p.vel)
    if (warp) {
      v.set(0, 0, -1050 * warp).applyQuaternion(p.q)
    } else if (speed > 600) {
      // Only compress the local dust motion, so a high-speed coast cannot
      // replace every near particle each frame or produce a strobing canopy.
      v.setLength(600 + 450 * Math.tanh((speed - 600) / 450))
    }
    this.opticalPosition.addScaledVector(v, dt)
    u.eye.value.copy(this.opticalPosition)
    u.boost.value = T.MathUtils.smoothstep(speed, flight.speed * 0.91, flight.boostSpeed)
    u.intensity.value = Math.max(warp, Math.sqrt(Math.min(1, speed / 50))) * (settings.reduced ? 0.63 : 1)
    u.warp.value = warp
    u.clock.value = s.time
    u.bloom.value = settings.bloom ? 1 : 0
    grains.visible = u.intensity.value > 0.02
    chips.visible = grains.visible && !warp
    grains.geometry.instanceCount = low ? 1100 : 1800
    chips.geometry.instanceCount = low ? 75 : 128
  }
}
