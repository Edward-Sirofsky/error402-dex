// The pack surface: heat-tinted metal cut with fine ridges, polished lettering, and one light that slides across it.
// The room is described by a small function instead of an image, so the light can be moved exactly where it is wanted.
// Ridges too fine for the screen are averaged instead of drawn, which keeps distant packs calm instead of shimmering.
import { SHORT } from '../mark';
import { ART_H, ART_W, STAMP } from './art';
import { RAMP_GLSL } from './heat';

const n = (v: number) => v.toFixed(3), atX = (x: number) => STAMP.left + (x - SHORT.left) * STAMP.scale, atY = (y: number) => STAMP.base + (y - SHORT.base) * STAMP.scale;
const [cutX, cutY, endX, endY] = SHORT.zero.cut;

export const CUTS = ['Pokémon', 'One Piece', 'Sports', 'Watches', 'Dragon Ball', 'Lorcana', 'Riftbound'];

export const metalVertex = `
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;

export const metalFragment = `
precision highp float;
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
uniform sampler2D uArt, uHeatMap;
uniform float uHeat, uSweep, uAmbient, uLettering, uMelt, uTime, uMirror, uInner;
uniform int uCut;
${RAMP_GLSL}
const float TAU=6.2831853;
// Phase of the ridges at a point on the pack; every whole number is one ridge.
float cut(vec2 p){
  if(uCut==0) return length(p-vec2(0.,-2.05))*19.;                                             // rising arches
  if(uCut==1) return (p.y+.13*sin(p.x*4.2+p.y*1.4)+.05*sin(p.x*9.-p.y*2.))*17.;                // swell
  if(uCut==2) return min(length(p-vec2(-1.75,.35)),length(p-vec2(1.75,-.35)))*18.;             // seams of a ball
  vec2 c=p-vec2(0.,.28); float a=atan(c.y,c.x)/TAU, r=length(c);
  if(uCut==3) return a*96.;                                                                   // sunburst dial
  if(uCut==4) return a*36.+r*10.;                                                              // aura
  if(uCut==5) return log(r+.06)*12.+a*6.;                                                      // spiral
  vec2 h=abs(c); return max(h.x*.866+h.y*.5,h.y)*19.;                                          // hexagon
}
float wrap(float d){ return d-floor(d+.5); }
float band(float x,float c,float w){ x=(x-c)/w; return exp(-x*x); }
vec3 room(vec3 r){
  float a=r.x*.84+r.y*.44;
  vec3 light=vec3(.93,.97,1.)*(band(a,uSweep,.15)*2.7+band(a,uSweep+.38,.045)*1.1);              // the moving light
  light+=vec3(.62,.8,1.)*smoothstep(.12,.95,r.y)*.42;                                          // sky
  light+=vec3(1.,.74,.36)*band(r.x*.75-r.y*.66,.62,.2)*.8;                                      // gold, low right
  return light+uAmbient*(.75+.5*r.y);
}
void main(){
  vec2 uv=vec2(mix(vUv.x,1.-vUv.x,uMirror),vUv.y);
  // Saw-cut ends
  float saw=abs(fract(vUv.x*38.)-.5)*.013;
  if(vUv.y<saw||vUv.y>1.-saw) discard;

  // Melting: heat glows first, then the metal gives way along a ragged, molten edge.
  vec4 field=texture2D(uHeatMap,uv);
  float grain=fbm(uv*vec2(15.,22.)), gone=field.g+(grain-.5)*.55*smoothstep(0.,.3,field.g);
  if(uMelt>.5&&gone>.5) discard;

  vec2 p=(uv-.5)*vec2(2.,3.);
  float crimp=smoothstep(.915,.93,uv.y)+smoothstep(.085,.07,uv.y);
  float f=mix(cut(p),uv.x*76.,crimp);
  float e=.0015; vec2 g=vec2(wrap(cut(p+vec2(e,0.))-cut(p-vec2(e,0.))),wrap(cut(p+vec2(0.,e))-cut(p-vec2(0.,e))))/(2.*e);
  g=mix(g,vec2(38.,0.),crimp);
  float slope=length(g); vec2 dir=g/max(slope,1e-4);
  float pixel=max(length(dFdx(p)),length(dFdy(p)));
  float drawn=1.-smoothstep(.27,.47,slope*pixel);

  vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
  vec3 dp1=dFdx(vP),dp2=dFdy(vP); vec2 d1=dFdx(uv),d2=dFdy(uv);
  vec3 T=normalize(dp1*d2.y-dp2*d1.y), B=normalize(dp2*d1.x-dp1*d2.x);
  float hand=sign(d1.x*d2.y-d2.x*d1.y); T*=hand; B*=hand;
  vec3 V=normalize(cameraPosition-vP);

  vec3 art=texture2D(uArt,uv).rgb*uLettering;
  vec2 px=vec2(1.6/768.,1.6/1152.);
  vec2 bevel=vec2(texture2D(uArt,uv+vec2(px.x,0.)).g-texture2D(uArt,uv-vec2(px.x,0.)).g,texture2D(uArt,uv+vec2(0.,px.y)).g-texture2D(uArt,uv-vec2(0.,px.y)).g)*uLettering;
  float letter=smoothstep(.35,.65,art.r);

  float tilt=(.4+.08*crimp)*(1.-.8*smoothstep(.1,.8,art.b));
  vec3 ridge=(T*dir.x+B*dir.y)*tilt;
  vec3 sharp=room(reflect(-V,normalize(N+ridge*sin(f*TAU))));
  vec3 blurred=(room(reflect(-V,normalize(N+ridge*.92)))+room(reflect(-V,normalize(N+ridge*.38)))+room(reflect(-V,normalize(N-ridge*.38)))+room(reflect(-V,normalize(N-ridge*.92))))*.25;
  vec3 lit=mix(blurred,sharp,drawn);

  // Heat tint: cold at the edges, hottest where the arch stands. Dearer packs are tinted further up the scale.
  float rise=1.-clamp(length((p-vec2(0.,-1.75))*vec2(.95,.62))/(1.1+uHeat*1.35),0.,1.);
  float tint=mix(.03,.24+.76*uHeat,pow(rise,.85+.5*(1.-uHeat)))+.05*uHeat;
  vec3 metal=ramp(tint); metal*=metal; metal=mix(metal,metal*1.35+.012,.6);
  vec3 colour=metal*lit*1.32;

  // Polished lettering: silver, smooth, with a bevel that catches the light first.
  vec3 LN=normalize(N-(T*bevel.x+B*bevel.y)*2.6);
  vec3 silver=vec3(.86,.92,1.)*(room(reflect(-V,LN))*.6+.3+uAmbient*.35);
  // The zero of 402 keeps the two colours of the logo: a cold half above its cut and a hot half below it.
  vec2 at=vec2(uv.x*${n(ART_W)},(1.-uv.y)*${n(ART_H)});
  if(at.x>${n(atX(SHORT.zero.left))}&&at.x<${n(atX(SHORT.zero.right))}&&at.y>${n(atY(SHORT.top) - 14)}) silver*=at.y<${n(atY(cutY))}+(at.x-${n(atX(cutX))})*(${n((endY - cutY) / (endX - cutX))})?vec3(.24,.56,1.25):vec3(1.45,.72,.16);
  float edge=clamp(length(bevel)*1.7,0.,1.);
  // The metal is burnished dark around the lettering, so silver stays readable on the pale, hot packs too.
  float plate=smoothstep(.05,.95,art.b);
  colour=mix(colour*(1.-mix(.74,.9,uHeat)*plate)*(1.-mix(.7,.86,uHeat)*smoothstep(.02,.5,art.g)*(1.-letter)),silver,letter);
  colour+=vec3(.8,.9,1.)*room(reflect(-V,LN)).g*edge*.22;
  float rim=pow(1.-max(dot(N,V),0.),3.2); colour+=vec3(.55,.75,1.)*rim*.38;
  if(!gl_FrontFacing) colour=vec3(.35,.4,.46)*lit*.5+ramp(uInner)*uInner*.7;

  float h=clamp(field.r,0.,1.);
  vec3 glow=ramp(.18+h*.86); glow*=glow;
  colour=mix(colour,glow*(.4+.95*h+lit*.45)+vec3(1.,.88,.66)*pow(h,7.)*.55,smoothstep(.2,.72,h)*uMelt);
  float molten=smoothstep(.12,.5,gone)*uMelt;
  colour=mix(colour,vec3(1.,.55,.14)*1.35,molten*.75); colour+=vec3(1.,.88,.62)*pow(molten,5.)*2.4;

  colour=1.-exp(-colour*1.28);
  gl_FragColor=vec4(pow(colour,vec3(1./2.2)),1.);
}`;
