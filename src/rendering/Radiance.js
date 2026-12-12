import * as T from 'three'

// Camera-facing ribbons with a constant angular width. Each endpoint keeps
// its own depth, so a near emitter and distant pulse can share a single quad.
const trailVertex = /* glsl */ `
attribute vec3 tail;
attribute vec3 head;
attribute vec4 style;
varying vec2 coord;
varying vec4 vStyle;
void main(){
  vec4 a = viewMatrix*vec4(tail,1.);
  vec4 b = viewMatrix*vec4(head,1.);
  coord=uv; vStyle=style;
  if(max(-a.z,-b.z)<.3){gl_Position=vec4(2.,2.,2.,1.); return;}
  if(a.z>-.3)a=mix(a,b,(-.3-a.z)/(b.z-a.z));
  if(b.z>-.3)b=mix(b,a,(-.3-b.z)/(a.z-b.z));
  vec2 delta=b.xy/(-b.z)-a.xy/(-a.z);
  vec2 side=vec2(-delta.y,delta.x)/max(length(delta),.00001);
  vec4 p=mix(a,b,uv.x);
  p.xy+=side*(uv.y*2.-1.)*style.x*(-p.z)*mix(1.,style.y,uv.x);
  gl_Position=projectionMatrix*p;
  // Perspective interpolation would compress the whole fade into the tip.
  coord*=gl_Position.w;
}`
const trailFragment = /* glsl */ `
varying vec2 coord;
varying vec4 vStyle;
uniform float bloom;
void main(){
  vec2 p=coord*gl_FragCoord.w;
  float x=abs(2.*p.y-1.);
  float core=1.-smoothstep(.055,.14,x);
  float inner=exp(-x*x*31.);
  float halo=exp(-x*x*4.)*bloom;
  vec3 col=vec3(1.,.92,.62)*core+vec3(1.,.37,.034)*inner+vec3(.78,.085,.008)*halo;
  if(vStyle.w>0.5){
    col=vec3(1.,.13,.045)*inner+vec3(.7,.008,.018)*halo+vec3(1.,.6,.35)*core;
    col*=p.x*p.x;
  }
  gl_FragColor=vec4(col,vStyle.z*(1.-smoothstep(.8,1.,x)));
}`

const flareVertex = /* glsl */ `
attribute vec3 center;
attribute vec4 style;
varying vec2 coord;
varying vec4 vStyle;
void main(){
  vec4 p=viewMatrix*vec4(center,1.);
  coord=uv*2.-1.;
  vStyle=style;
  // Prevent an impact at the canopy from whiting out the full display.
  float extent=min(style.x,max(.01,-p.z)*.82);
  p.xy+=coord*extent;
  gl_Position=projectionMatrix*p;
}`

const flareFragment = /* glsl */ `
varying vec2 coord;
varying vec4 vStyle;
uniform float bloom;
float hash(vec2 p){
  vec3 a=fract(p.xyx*vec3(.1031,.103,.0973));
  a+=dot(a,a.yzx+33.33);
  return fract((a.x+a.y)*a.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
}
float cloud(vec2 p){
  float outN=0., amp=.54;
  for(int i=0;i<5;i++){
    outN+=amp*noise(p);
    p=mat2(1.74,-1.12,1.12,1.74)*p+3.2;
    amp*=.5;
  }
  return outN;
}
void main(){
  vec2 p=coord;
  float r=length(p);
  if(r>1.)discard;
  float kind=vStyle.w, age=vStyle.y, alpha=vStyle.z;
  vec3 col;
  if(kind<.5){
    // Crimson corona with revolving diffraction blades and a hot nucleus.
    float a=atan(p.y,p.x)+age;
    float blades=pow(abs(cos(a*4.)),24.)+.58*pow(abs(sin(a*7.)),40.);
    float rays=blades*exp(-4.*r)+exp(-abs(p.y)*92.-r*3.);
    col=vec3(1.,.07,.01)*exp(-r*r*14.)*1.65
        +vec3(1.,.85,.62)*(1.-smoothstep(.05,.158,r))
        +vec3(1.,.24,.10)*rays*1.8+vec3(.95,.015,.07)*exp(-r*3.8)*bloom;
  }else if(kind<1.5){
    // Impact glint and horizontal lens flare.
    col=vec3(1.,.96,.75)*exp(-r*r*250.)*2.
        +vec3(1.,.43,.05)*(exp(-r*8.)*2.+exp(-abs(p.y)*(90.+r*180.)-r*2.)*1.2)
        +vec3(.8,.17,.02)*exp(-r*3.5)*bloom;
  }else if(kind<2.5){
    // Thin moving pressure front followed by a second, cooler ripple.
    float d=length(vec2(p.x,p.y*1.13));
    float edge=d-.88+.006*sin(atan(p.y,p.x)*13.+age*6.);
    col=vec3(1.,.58,.21)*(exp(-abs(edge)*130.)+.26*exp(-abs(edge)*22.))
        +vec3(.38,.66,.99)*exp(-abs(edge+.065)*210.)*.55;
  }else{
    // Independently expanding pockets of superheated vapor. Low density
    // areas cool to textured smoke while knots of plasma still burn.
    float phase=floor(kind)-3.;
    vec2 q=p*(2.6-age*.94)+vec2(phase*5.7,age*.62);
    float n=cloud(q+cloud(q*1.31-age*.84)*1.8);
    float density=clamp((.59+.67*(n-.46)-r)*3.6,0.,1.);
    float temp=clamp(n*1.46+.53-r*.47-1.23*age,0.,1.);
    col=mix(vec3(.075,.069,.09)*(n+.36),vec3(.76,.09,.012),smoothstep(.10,.43,temp));
    col=mix(col,vec3(1.,.56,.055),smoothstep(.4,.75,temp));
    col=mix(col,vec3(1.,.98,.81),smoothstep(.72,1.,temp));
    alpha*=density;
  }
  gl_FragColor=vec4(col,alpha*(1.-smoothstep(.92,1.,r)));
}`

// One reusable instanced draw for each blending mode, across both cameras.
export class Radiance {
  constructor(scene, kind, capacity) {
    const trail = kind === 'trail',
      vapor = kind === 'vapor'
    const geometry = new T.InstancedBufferGeometry()
    const plane = new T.PlaneGeometry(2, 2)
    geometry.setIndex(plane.index)
    geometry.setAttribute('position', plane.attributes.position)
    geometry.setAttribute('uv', plane.attributes.uv)
    this.data = {}
    for (const name of trail ? ['head', 'tail', 'style'] : ['center', 'style']) {
      const size = name === 'style' ? 4 : 3
      const buf = new T.InstancedBufferAttribute(new Float32Array(capacity * size), size)
      buf.setUsage(T.DynamicDrawUsage)
      geometry.setAttribute(name, buf)
      this.data[name] = buf
    }
    const mesh = (this.mesh = new T.Mesh(
      geometry,
      new T.ShaderMaterial({
        vertexShader: trail ? trailVertex : flareVertex,
        fragmentShader: trail ? trailFragment : flareFragment,
        uniforms: { bloom: { value: 1 } },
        depthWrite: false,
        transparent: true,
        side: T.DoubleSide,
        forceSinglePass: true,
        blending: vapor ? T.NormalBlending : T.AdditiveBlending,
        toneMapped: false,
      })
    ))
    mesh.renderOrder = vapor ? 3 : 4
    mesh.frustumCulled = false
    mesh.visible = false
    this.count = 0
    this.capacity = capacity
    scene.add(mesh)
  }
  segment(a, b, width, taper, intensity, red = false) {
    if (this.count >= this.capacity) return
    this.data.tail.setXYZ(this.count, a.x, a.y, a.z)
    this.data.head.setXYZ(this.count, b.x, b.y, b.z)
    this.data.style.setXYZW(this.count++, width, taper, intensity, Number(red))
  }
  flare(point, radius, age, intensity, type) {
    if (this.count >= this.capacity) return
    this.data.center.setXYZ(this.count, point.x, point.y, point.z)
    this.data.style.setXYZW(this.count++, radius, age, intensity, type)
  }
  flush(bloom) {
    this.mesh.visible = this.count > 0
    this.mesh.geometry.instanceCount = this.count
    this.mesh.material.uniforms.bloom.value = Number(bloom)
    if (this.count) for (const b of Object.values(this.data)) b.needsUpdate = true
    this.count = 0
  }
}
