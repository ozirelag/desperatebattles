import * as T from 'three'
import { presets } from '../configuration/Design.js'
import { buildShip } from './Hulls.js'
import { animateModel, enemyShip, stationModel } from './Models.js'
import { Sky } from './Sky.js'

const { smoothstep } = T.MathUtils
const origin = new T.Vector3()
const up = new T.Vector3(0, 1, 0)
const front = new T.Vector3(0, 0, -1)

// One draw for the entire foreground. Particle paths depend only on the
// playhead, so pausing and jumping between credits never leaves a trail.
function motes() {
  const geometry = new T.BufferGeometry()
  let seed = 87521
  const values = Float32Array.from({ length: 960 * 3 }, () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  })
  geometry.setAttribute('position', new T.BufferAttribute(values, 3))
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: {
      travel: { value: 0 },
      speed: { value: 0 },
      tint: { value: new T.Color() },
      ratio: { value: 1 },
    },
    vertexShader: /*glsl*/ `
      uniform float travel,speed,ratio;
      varying vec2 axis;
      varying float power,stretch;
      void main(){
        float phase=fract(position.z+travel);
        float distanceToEye=1.-.93*phase;
        vec2 xy=position.xy*2.-1.;
        xy+=vec2(.15,-.04)*sin(phase*2.+position.z*6.);
        vec2 screen=xy/distanceToEye;
        axis=normalize(vec2(screen.x*ratio,-screen.y));
        screen+=vec2(.42,.1);
        float weight=smoothstep(.02,.26,phase)*(1.-smoothstep(.88,1.,phase));
        power=weight*smoothstep(-.28,.24,screen.x)*(.15+phase*.7);
        stretch=1.+speed*phase*18.;
        gl_PointSize=(1.5+pow(phase,4.)*15.)*stretch;
        float depth=distanceToEye*85.;
        gl_Position=projectionMatrix*vec4(0.,0.,-depth,1.);
        gl_Position.xy=screen*gl_Position.w;
      }`,
    fragmentShader: /*glsl*/ `
      varying vec2 axis;
      varying float power,stretch;
      uniform vec3 tint;
      void main(){
        vec2 p=gl_PointCoord-.5;
        vec2 v=vec2(dot(p,axis),dot(p,vec2(-axis.y,axis.x))*stretch);
        float r=dot(v,v);
        gl_FragColor=vec4(tint,power*(exp(-r*43.)+.14*exp(-r*14.)));
        #include <colorspace_fragment>
      }`,
  })
  const points = new T.Points(geometry, material)
  points.frustumCulled = false
  return points
}

// Two diffraction scales from one tiny, procedural falloff texture. Depth
// testing hides the engine flare when the camera passes in front of a nacelle.
function flareTexture() {
  const pixels = new Uint8Array(128 * 128 * 4)
  for (let i = 0; i < 128 * 128; i++) {
    const r = Math.hypot((i % 128) - 63.5, Math.floor(i / 128) - 63.5) / 64
    pixels.set([255, 255, 255, 255 * Math.min(1, Math.exp(-4.9 * r) + Math.exp(-12 * r))], i * 4)
  }
  const texture = new T.DataTexture(pixels, 128, 128)
  texture.magFilter = texture.minFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

const palettes = [
  // key light, rim light, planet / nebula, dust
  [0xffdfbf, 0x58abff, 0x408bfa, 0x7bb9e9],
  [0xc1dfff, 0xff9654, 0x805ff5, 0x78a3bd],
  [0xff6033, 0xb266fc, 0xc94237, 0xff7131],
  [0xd2ebff, 0x47e4ff, 0x246abb, 0x7decff],
]

export class CreditScene {
  constructor(gl) {
    this.gl = gl
    this.scene = new T.Scene()
    this.camera = new T.PerspectiveCamera(48, 1, 0.15, 1400)
    this.size = new T.Vector2()
    this.sky = new Sky()
    this.sky.material.defines.CREDIT_REEL = 1
    this.rig = new T.Group()
    this.dust = motes()
    this.scene.add(this.sky, this.rig, this.dust)
    this.key = new T.DirectionalLight()
    this.rim = new T.DirectionalLight()
    this.ambient = new T.HemisphereLight(0xa5c6f0, 0x6f5b79, 1)
    this.rig.add(this.key, this.rim, this.ambient)
    this.fleet = [
      ...presets.map(buildShip),
      stationModel(),
      enemyShip('Regent'),
      enemyShip('Scout'),
      enemyShip('Interceptor'),
    ]
    this.rig.add(...this.fleet)
    this.rotation = new T.Matrix4()
    this.direction = new T.Vector3()
    this.view = new T.Quaternion()

    const map = flareTexture()
    const glow = (index, x, y, z, width, color = 0x46bdff) => {
      const material = new T.SpriteMaterial({
        map,
        color,
        blending: T.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      })
      for (const [w, h] of [
        [width, width],
        [width * 2.7, width * 0.064],
      ]) {
        const flare = new T.Sprite(material)
        flare.position.set(x, y, z)
        flare.scale.set(w, h, 1)
        this.fleet[index].add(flare)
      }
    }
    for (const s of [-1, 1]) {
      glow(0, s * 1.39, 0.065, 4.84, 3.2)
      glow(1, s * 2.02, 0.02, 4.22, 3.8)
      glow(2, s * 3.5, 0.04, 4.87, 4)
    }
    glow(2, 0, -0.12, 5.08, 4.8)
    glow(3, 0, 0, 36, 35)
    for (let i = 4; i < 7; i++) glow(i, 0, 0, -4.76, i === 4 ? 6 : 4, 0xff3333)
  }

  // Resolve art-directed composition into local perspective coordinates. Orbit
  // angles are relative to each model's line of sight, including the far wings.
  place(index, x, y, distance, yaw, elevation, bank, throttle = 0.8) {
    const model = this.fleet[index]
    model.visible = true
    const { aspect, fov } = this.camera
    const depth = distance * Math.max(1, 1.56 / aspect)
    const half = depth * Math.tan((fov * Math.PI) / 360)
    model.position.set(x * half * aspect, y * half, -depth)
    this.direction.setFromSphericalCoords(1, Math.PI / 2 - elevation, yaw)
    this.view.setFromRotationMatrix(this.rotation.lookAt(this.direction, origin, up)).invert()
    model.quaternion.setFromUnitVectors(front, this.direction.copy(model.position).normalize())
    model.rotateZ(bank)
    model.quaternion.multiply(this.view)
    animateModel(model, this.time, throttle)
  }

  draw(chapter, progress, reduced) {
    const { camera, sky, gl } = this
    const t = reduced ? 0.46 : T.MathUtils.clamp(progress, 0, 1)
    // Sample the full authored animation in each shot. The sky shader uses
    // this source timeline for sunrise and the final jump, independent of playback speed.
    this.time = (chapter + t) * 11
    gl.getSize(this.size)
    camera.aspect = this.size.x / Math.max(this.size.y, 1)
    const jump = chapter === 3 ? smoothstep(t, 0.68, 1) : 0
    const [key, rim, tint, dust] = palettes[chapter]
    this.key.color.setHex(key)
    this.rim.color.setHex(rim)
    this.key.position.set(-4 + 6 * t, 5, 2)
    this.key.intensity = chapter === 2 ? 2.7 : 3.3
    this.rim.position.set(4, 2, -4)
    this.rim.intensity = 6 + jump * 3
    this.ambient.intensity = chapter === 2 ? 0.58 : 1.22
    for (const model of this.fleet) model.visible = false
    camera.fov = 48 + 11 * jump
    if (chapter === 0) {
      // Cross the dawn line as the interceptor banks away from camera.
      camera.rotation.set(-0.1 + 0.14 * t, 0.045 - 0.1 * t, -0.1 + 0.12 * t, 'YXZ')
      this.place(
        0,
        0.41 - 0.02 * t,
        0.1 - 0.17 * t,
        17.6 + 19 * (t - 0.48) ** 2,
        -2.68 + 1.57 * t,
        0.54 - 0.17 * t,
        0.32 - 0.48 * t,
        0.6 + 0.44 * t
      )
    } else if (chapter === 1) {
      // Parallax between the rotating orbital and two outgoing escorts.
      camera.rotation.set(-0.08 + 0.1 * t, 0.21 - 0.15 * t, 0.14 - 0.27 * t, 'YXZ')
      this.place(3, 0.53 - 0.11 * t, 0.13 + 0.13 * t, 174 + 46 * t, 0.91 - 1.43 * t, 0.28, 0.12 - 0.28 * t)
      this.place(1, 0.78 - 0.42 * t, -0.41 + 0.11 * t, 36 - 17 * t, -1.99 - 0.34 * t, 0.42, 0.18 - 0.49 * t)
      this.place(0, 0.22 - 0.13 * t, 0.38 - 0.3 * t, 41 + 28 * t, -2.1, 0.21, -0.05)
    } else if (chapter === 2) {
      // Redshifted backlight of the singularity behind the Veyr vanguard.
      camera.rotation.set(-0.09, 0.08 + 0.028 * t, 0.09 - 0.23 * t, 'YXZ')
      this.place(4, 0.47 - 0.04 * t, -0.13 + 0.11 * t, 31 - 12 * t, -2.53 - 0.47 * t, 0.16, 0.2 + 1.2 * t)
      this.place(5, 0.14 + 0.06 * t, 0.24 + 0.11 * t, 51 - 18 * t, -2.88, 0.27, -0.68 + t)
      this.place(6, 0.84 - 0.06 * t, 0.34 + 0.11 * t, 54 - 13 * t, -2.97, 0.28, 0.46 - 0.88 * t)
    } else {
      // Aft tracking shot. Escorts leap first, then the flagship departs.
      camera.rotation.set(0.06, -0.1 + 0.15 * t, 0.09 - 0.1 * t, 'YXZ')
      const escort = smoothstep(t, 0.63, 0.93)
      this.place(
        0,
        0.19 + 0.27 * escort,
        0.19 - 0.12 * escort,
        41 + 330 * escort,
        -0.4 + 0.28 * t,
        0.27,
        -0.44 + 0.54 * t,
        1 + escort * 4
      )
      this.place(
        1,
        0.74 - 0.24 * escort,
        0.29 - 0.22 * escort,
        44 + 260 * escort,
        0.41 - 0.35 * t,
        0.31,
        0.27 - 0.33 * t,
        1 + escort * 4
      )
      this.place(
        2,
        0.5,
        -0.21 + 0.24 * jump,
        22 - 5 * t + 265 * jump ** 3,
        0.52 - 0.58 * t,
        0.46 - 0.31 * t,
        -0.18 + 0.23 * t,
        1 + jump * 5
      )
    }
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.rig.quaternion.copy(camera.quaternion)
    sky.update(camera, null, this.time, 0.32 * jump, true)
    const u = sky.material.uniforms
    u.menu.value = chapter === 0
    u.ringed.value = chapter === 1
    u.anomaly.value = chapter === 2
    u.deep.value = chapter === 3
    u.haze.value = chapter === 3 ? 2.6 : 1
    u.seed.value = [0, 5.386, 7.579, 10.6][chapter]
    u.tint.value.setHex(tint)
    const particles = this.dust.material.uniforms
    particles.travel.value = t * (chapter === 2 ? 0.68 : 1.2) + jump * 1.55
    particles.speed.value = chapter === 2 ? 0.07 : 0.012 + jump
    particles.tint.value.setHex(dust)
    particles.ratio.value = camera.aspect
    gl.info.reset()
    gl.clear()
    gl.render(this.scene, camera)
  }
}
