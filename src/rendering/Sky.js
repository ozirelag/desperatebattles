import * as T from 'three'

// Tileable random lattice. The shader samples interpolated values at different scales.
function lattice() {
  let s = 1317
  const a = Uint8Array.from({ length: 512 * 512 * 4 }, () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s >>> 24
  })
  const tex = new T.DataTexture(a, 512, 512)
  tex.magFilter = tex.minFilter = T.LinearFilter
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.needsUpdate = true
  return tex
}
const fragmentShader = /*glsl*/ `
varying vec2 uvN;
uniform sampler2D field;
uniform mat3 basis;
uniform vec2 frustum;
uniform float seed, t, warp;
uniform bool menu, ringed, rich, anomaly, deep;
uniform float haze;
uniform vec3 tint;
float n(vec2 x){return texture2D(field,(x+.5)/512.).x;}
float cloud(vec2 p){
  mat2 r=mat2(1.63,1.25,-1.25,1.63);
  float f=0.,a=.53;
  for(int i=0;i<7;i++){f+=a*n(p);p=r*p+12.5;a*=.52;}
  return f;
}
float star(vec2 p, float prob){
 vec2 g=floor(p);
 vec4 a=texture2D(field,(g+.5)/512.);
 vec2 offset=fract(p)-.22-a.xy*.56;
 float l=dot(offset,offset);
 return step(prob,a.z)*pow(a.w,3.)*(exp(-l*170.)+.06*exp(-l*13.));
}
vec3 body(vec3 sky,vec3 d,vec3 center,float rad,vec3 light,vec3 base,bool moon){
 vec3 perp=center-dot(center,d)*d;
 float edge=length(perp)/rad;
 if(dot(center,d)<0. || edge>1.31) return sky;
 float lit=clamp(dot(-perp/rad,light)*.8+.38,0.,1.);
 if(edge>=1.){
   float v=(edge-1.)*(moon?1.:menu?2.3:1.);
   return sky+(base+.14)*(.1+lit)*(.42*exp(-v*24.)+1.2*exp(-v*220.));
 }
 vec3 normal=-perp/rad-d*sqrt(max(0.,1.-edge*edge));
 vec2 p=(normal.xy+normal.z*vec2(.6,-.34))*vec2(10.,20.)+seed*7.;
 p.x+=t*.009;
 float h=cloud(p*1.5);
 float c=cloud(p*3.+h*2.);
 float bands=cloud(vec2(p.x*1.9,p.y*9.)+c*2.);
 vec3 albedo=base*(.11+.6*smoothstep(.49,.53,h))+.07*h;
 albedo=mix(albedo,vec3(.68,.82,1.)*bands,smoothstep(.44,.78,c));
 if(ringed&&!moon)albedo=base*(.22+bands*.88)+pow(bands,4.);
 if(moon)albedo=vec3(.35,.36,.41)*pow(max(0.,h+.6*c-.32),2.);
 float sun=max(0.,dot(normal,light));
 float rim=pow(edge,moon?20.:8.);
 vec3 col=albedo*(.024+sun*1.65);
 if(!moon){
   float grid=texture2D(field,p*1.7).g;
   col+=vec3(1.,.48,.16)*smoothstep(.90,1.,grid)*smoothstep(.63,.78,bands)*(1.-sun)*.6;
   col+=base*rim*(.08+.48*lit);
 }
 col+=(base+.13)*(.07+lit)*(pow(edge,65.)*.5+pow(edge,340.)*1.35);
 return col;
}
void main(){
 vec2 screen=uvN*frustum;
 vec3 d=normalize(basis*vec3(screen,-1.));
 vec2 st=vec2(atan(d.x,-d.z),asin(d.y));
 vec2 p=st*2.7+vec2(seed,seed*.7);
 float dust=cloud(p*3.1+t*.0009);
 float wisp=cloud(p*9.+dust*3.);
 float lane=abs(d.y-.46*d.x-.06+.25*(dust-.45));
 float gas=haze*exp(-lane*5.)*pow(max(.01,dust),2.1);
 vec3 col=vec3(.001,.002,.007)+mix(tint,vec3(.39,.20,.42),smoothstep(.42,.85,wisp))*(.025+gas*1.15)*pow(wisp,1.9);
 col+=vec3(.32,.56,.89)*gas*gas*wisp;
 float stars=star(st*62.,.85)*1.6+star(st*157.,.83)*.85;
 if(rich)stars+=star(st*315.,.72)*(.25+gas*3.);
 col+=stars*mix(vec3(.55,.75,1.),vec3(1.,.82,.58),n(floor(st*150.)));
 // A distant spiral galaxy, projected onto an inclined stellar disk.
 vec2 disk=st-vec2(-.66,.21);
 disk=mat2(.87,.5,-.5,.87)*disk*vec2(6.,19.);
 float radG=length(disk);
 if(radG<1.5){
   float arm=sin(atan(disk.y,disk.x)*3.+radG*14.+dust*4.);
   col+=vec3(.27,.42,.74)*exp(-4.*radG)*(.38+.27*arm)*wisp+vec3(1.,.85,.68)*exp(-19.*radG);
 }
 vec3 sunDir=normalize(vec3(.53,.15,-1.));
 vec3 light=normalize(vec3(.56,.87,-.08));
 #ifdef CREDIT_REEL
   // Watch the star emerge from behind the limb, then catch the haze.
   if(menu) sunDir=normalize(vec3(.55,-.123+.18*smoothstep(0.,11.,t),-1.));
 #endif
 float a=length(d-sunDir);
 col+=vec3(1.,.58,.31)*(.045/(a+.007)*exp(-a*7.)+3.*exp(-a*115.)+exp(-abs(d.y-sunDir.y)*750.)*.19*exp(-a*4.));
 if(!deep)col=body(col,d,normalize(vec3(menu?.13:-.57,menu?.26:.32,-1.)),menu?.049:.081,light,vec3(.32,.38,.48),true);
 vec3 pc=menu?normalize(vec3(.60,-1.85,-.58)):normalize(vec3(.47+sin(seed)*.25,.07+cos(seed)*.21,-1.));
 float rad=menu?.88:.22+.13*fract(seed*1.8);
 if(ringed&&!deep&&!anomaly){
   vec3 axis=normalize(vec3(-.33,.96,.23));
   vec3 rel=d*(dot(axis,pc)/dot(axis,d))-pc;
   float r=length(rel)/rad;
   if(r>1.15&&r<1.88&&dot(d,pc)>.55) col+=tint*(.06+.52*n(vec2(r*320.,0.)))*(1.-smoothstep(1.42,1.88,r));
 }
 if(anomaly){
   vec2 offset=st-vec2(.39,.08);
   float r=length(offset);
   float arc=atan(offset.y,offset.x);
   float glow=exp(-84.*abs(r-.163));
   float stream=cloud(vec2(arc*2.-t*.34,75.*r));
   col*=smoothstep(.148,.17,r);
   col+=vec3(1.4,.55,.23)*glow*(.45+stream*3.);
   col+=(tint+.1)*smoothstep(.154,.17,r)*exp(-10.*abs(r-.198))*pow(stream,3.);
 }else if(!deep)col=body(col,d,pc,rad,light,tint,false);
 #ifdef CREDIT_REEL
 if(menu){
   float horizon=length(cross(d,pc))-rad;
   float rising=smoothstep(-.009,.008,length(cross(sunDir,pc))-rad);
   float beam=abs(d.y-sunDir.y);
   vec3 dawn=vec3(1.,.45,.13);
   col+=dawn*(.24+2.7*rising)*exp(-a*5.2-abs(horizon)*56.);
   col+=dawn*rising*(exp(-a*92.)*4.+.34*exp(-beam*530.-a*4.));
   // Green auroral curtains just above the blue atmosphere.
   if(horizon>0.&&horizon<.07){
     float flow=d.x*37.+t*.022;
     float ray=n(vec2(flow*6.,2.+t*.05));
     float band=.004+.009*n(vec2(flow,9.));
     float veil=exp(-abs(horizon-band)*(horizon>band?77.:270.));
     col+=vec3(.014,.67,.51)*veil*ray*ray*(1.-smoothstep(.0,.059,horizon));
   }
 }
 if(anomaly){
   // Compress two streams into an inclined disk. Its far side arcs above
   // the dark center and the faster near stream crosses in front.
   vec2 q=mat2(.954,-.30,.30,.954)*(st-vec2(.39,.08));
   float bend=exp(-32.*q.x*q.x);
   float low=abs(q.y+.035*bend);
   float high=abs(q.y-.16*bend);
   float bands=n(vec2(110.*length(q)-t*.34,390.*low));
   vec3 hot=mix(vec3(1.,.14,.045),vec3(1.,.68,.34),bands);
   col+=hot*exp(-q.x*q.x*10.)*(.45+1.3*bands)*(exp(-140.*low)+.27*exp(-65.*high));
 }
 if(deep){
   vec2 q=screen-vec2(.5*frustum.x,.03*frustum.y);
   float jump=smoothstep(40.,44.,t);
   float radius=length(q);
   float wave=exp(-62.*abs(radius-.4*jump*jump));
   col+=vec3(.19,.66,1.)*(jump*(.27*wave+.17*exp(-500.*abs(q.y)-radius*2.))
         +.08*jump*jump/(radius+.006));
 }
 #endif
 if(warp>.001){
   float radius=length(screen);
   vec2 tube=vec2(atan(screen.x,screen.y)*27.,.32/(radius+.04)+t*4.);
   float v=cloud(tube*vec2(.15,1.));
   col=mix(col,(tint+.09)*(v*v*1.32+pow(n(tube*vec2(2.,.46)),9.)*5.)*smoothstep(.01,.34,radius)+.05/(radius+.045),warp);
 }
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`
export class Sky extends T.Mesh {
  constructor() {
    const vals = {
      field: lattice(),
      basis: new T.Matrix3(),
      frustum: new T.Vector2(),
      t: 0,
      seed: 0,
      menu: true,
      ringed: false,
      rich: true,
      anomaly: false,
      deep: false,
      haze: 1,
      tint: new T.Color(),
      warp: 0,
    }
    super(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: Object.fromEntries(Object.entries(vals).map(([k, value]) => [k, { value }])),
        vertexShader: 'varying vec2 uvN; void main(){uvN=position.xy;gl_Position=vec4(position.xy,1.,1.);}',
        fragmentShader,
        depthWrite: false,
        depthTest: false,
      })
    )
    this.frustumCulled = false
    this.renderOrder = -1000
  }
  update(camera, sim, t, warp, rich) {
    const u = this.material.uniforms
    u.t.value = t
    u.menu.value = !sim
    u.rich.value = rich
    u.warp.value = warp
    const id = sim?.sector ?? 0
    u.seed.value = sim ? id * 0.731 + 1 : 0
    const type = sim?.current.type
    u.deep.value = ['Nebula', 'Deep space'].includes(type)
    u.haze.value = type === 'Nebula' ? 3 : type === 'Deep space' ? 0.35 : 1
    u.anomaly.value = type === 'Anomaly'
    u.ringed.value = !!sim && (id % 4 === 2 || sim.galaxy.sectors[id].type === 'Planet')
    u.tint.value.setHex(sim ? [0x4887cc, 0x6c5dc7, 0xc37450, 0x40bdb6, 0xba577e][id % 5] : 0x468fe6)
    u.basis.value.setFromMatrix4(camera.matrixWorld)
    const y = Math.tan((camera.fov * Math.PI) / 360)
    u.frustum.value.set(y * camera.aspect, y)
  }
}
