// The pack surface: heat-tinted metal with an engraved plate, raised silver lettering, and one light that slides across it.
// The room is described by a small function instead of an image, so the light can be moved exactly where it is wanted.
// The surface itself comes from relief.ts. Where it is too fine for the screen, the light is spread by exactly the
// unevenness that got lost, which keeps small and moving packs calm instead of shimmering.
import { FORGE_GLSL, RAMP_GLSL } from './heat';
import { SEAL } from './relief';

export const metalVertex = `
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;

export const metalFragment = `
precision highp float;
varying vec2 vUv; varying vec3 vN; varying vec3 vP;
uniform sampler2D uSlopes, uParts, uHeatMap;
uniform float uHeat, uSweep, uAmbient, uMelt, uTime, uMirror, uInner, uPlain;
${RAMP_GLSL}${FORGE_GLSL}
// A light at c, w wide, on metal that spreads it by s. Its total brightness stays the same.
float band(float x,float c,float w,float s){ float v=w*w+s*s; x-=c; return exp(-x*x/v)*w/sqrt(v); }
vec3 room(vec3 r,float s){
  float a=r.x*.84+r.y*.44;
  vec3 light=vec3(.93,.97,1.)*(band(a,uSweep,.15,s)*2.7+band(a,uSweep+.38,.045,s)*1.3+band(a,uSweep-.62,.09,s)*.7);   // the moving light and two thin ones beside it
  light+=vec3(.62,.8,1.)*smoothstep(.05-s,.9+s,r.y)*.5;                                          // sky
  light+=vec3(1.,.74,.36)*band(r.x*.75-r.y*.66,.62,.2,s)*.85;                                     // gold, low right
  light+=vec3(.40,.62,1.)*band(-r.x*.8+r.y*.2,.66,.16,s)*.5;                                      // cold, from the left
  return light+uAmbient*(.75+.5*r.y);
}
void main(){
  vec2 uv=vec2(mix(vUv.x,1.-vUv.x,uMirror),vUv.y), d1=dFdx(uv), d2=dFdy(uv);
  float pixel=max(length(d1*vec2(2.,3.)),length(d2*vec2(2.,3.)));

  // The ends are cut in small teeth. They are softened over one pixel, and flatten out where they would be finer than that.
  float end=min(vUv.y,1.-vUv.y), teeth=abs(fract(vUv.x*${SEAL.teeth}.)-.5)*2.;
  float bite=mix(teeth,.5,smoothstep(.12,.4,pixel*${(SEAL.teeth / 2).toFixed(1)}))*${SEAL.bite}, gap=end-bite;
  float whole=clamp(gap/max(fwidth(gap),1e-5)+.5,0.,1.);

  // Melting: heat glows first, then the metal gives way along a ragged, molten edge.
  vec4 field=texture2D(uHeatMap,uv);
  float grain=fbm(uv*vec2(15.,22.)), gone=field.g+(grain-.5)*.55*smoothstep(0.,.3,field.g);
  if(uMelt>.5) whole*=clamp((.5-gone)/max(fwidth(gone),1e-4)+.5,0.,1.);
  if(whole<.03) discard;

  vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N;
  vec3 dp1=dFdx(vP),dp2=dFdy(vP);
  vec3 T=normalize(dp1*d2.y-dp2*d1.y), B=normalize(dp2*d1.x-dp1*d2.x);
  float hand=sign(d1.x*d2.y-d2.x*d1.y); T*=hand; B*=hand;
  vec3 V=normalize(cameraPosition-vP);

  // Real depth: the point that is seen moves with the height under it, so letters stand up and grooves go down as the pack
  // turns. The height is read softened, which keeps the shift smooth: no edge ever breaks into jags.
  vec2 at=uv;
  if(gl_FrontFacing&&pixel<.02){
    float wide=float(textureSize(uSlopes,0).x), lod=max(1.6,log2(pixel*.5*wide)+1.); vec2 o=vec2(1.,2./3.)*exp2(lod)/wide*.75;
    vec2 way=vec2(dot(V,T),dot(V,B))/max(dot(V,N),.5)*vec2(.5,1./3.)*(1.-smoothstep(.012,.02,pixel));
    for(int i=0;i<3;i++){
      float high=(textureLod(uSlopes,at+o,lod).b+textureLod(uSlopes,at-o,lod).b+textureLod(uSlopes,at+vec2(o.x,-o.y),lod).b+textureLod(uSlopes,at+vec2(-o.x,o.y),lod).b)*.25;
      at=mix(at,uv+way*(high-.025),.75);
    }
  }
  vec4 lay=textureGrad(uSlopes,at,d1,d2), part=textureGrad(uParts,at,d1,d2);
  vec2 slope=lay.rg; float rough=max(0.,lay.a-dot(slope,slope));
  float letter=part.r, cavity=part.g, pad=part.b, tone=part.a*2.-1.;

  // Everything the slopes lost by being averaged comes back as a wider reflection. Letters are polished, the plate is satin.
  float spread=sqrt(rough)*.95+mix(.07,.02,letter);
  vec3 M=normalize(N-(T*slope.x+B*slope.y)*mix(.92,1.,letter)), R=reflect(-V,M);
  vec3 lit=room(R,spread);
  float facing=max(dot(M,V),0.);

  // The metal says what a pack costs. Up to $100 it is steel, blued by heat, brightest at the motif. From $250 on the motif is
  // gold on midnight steel, and with every price the gold reaches further out, until a $5,000 pack is all black and gold.
  vec2 p=(at-.5)*vec2(2.,3.);
  float rise=smoothstep(0.,1.,1.-clamp(mix(length((p-vec2(0.,-.135))*vec2(1.,.66))/1.32,length((p-vec2(0.,-1.7))*vec2(.72,1.))/2.75,uPlain),0.,1.)), crest=clamp((lay.b+.012)*8.5,0.,1.);
  vec3 steel=ramp(mix(.13,.27+.52*min(uHeat,.3),rise*.75+crest*.25)); steel*=steel; steel=steel*1.25+vec3(.006,.012,.024);
  float rich=smoothstep(.3,1.,uHeat), gold=smoothstep(.0,.34,rise*.9+crest*.16-.62+smoothstep(.3,.95,uHeat)*.86)*step(.3,uHeat);
  // Outside the motif only the crests are gold; the grooves between them stay black.
  gold*=mix(smoothstep(.42,.74,cavity),1.,smoothstep(.50,.72,rise)*(1.-uPlain));
  vec3 night=mix(vec3(.020,.042,.095),vec3(.028,.024,.022),rich);
  // Not yellow: a dark bronze that only turns to pale champagne where light falls on it.
  vec3 bronze=mix(vec3(.23,.105,.030),vec3(.50,.255,.080),crest*.6+rise*.4), champagne=vec3(1.,.77,.48);
  vec3 metal=mix(uHeat<.3?steel:night,bronze,gold), worn=mix(mix(metal,vec3(.72,.87,1.),.4),champagne,gold);
  // Metal has little colour of its own in the shade: what is not lit falls away quickly.
  float shade=cavity*cavity; vec3 deep=lit*(.55+lit*.85);
  vec3 colour=metal*(deep*2.25*mix(.3,1.,cavity)+.06)*mix(.12,1.15,shade);
  // Crests are worn bright: a thin light line that follows every edge of the engraving.
  colour+=worn*pow(cavity,4.)*max(lit-mix(.2,.34,gold),0.)*mix(.5,.62,gold);

  // Polished silver, a touch warmer on gold. The zero of 402 keeps the two colours of the logo: cold above its cut, hot below it.
  vec3 ink=mix(mix(vec3(.86,.92,1.),vec3(1.,.91,.78),gold*.8),tone>0.?vec3(.17,.48,1.2):vec3(1.32,.66,.19),smoothstep(.15,.6,abs(tone)));
  vec3 silver=ink*(lit*.70+.26+uAmbient*.35+.20*M.y);
  // The metal is burnished dark around the lettering, so silver stays readable on the pale, hot packs too.
  float dark=smoothstep(.04,.9,pad)*(1.-letter);
  colour*=1.-mix(.70,.90,uHeat)*dark;
  colour=mix(colour,silver,letter);
  float rim=pow(1.-facing,3.2); colour+=vec3(.55,.75,1.)*rim*.30;
  if(!gl_FrontFacing) colour=vec3(.35,.4,.46)*lit*.5+ramp(uInner)*uInner*.7;

  float h=clamp(field.r,0.,1.);
  // Hot metal: the coating chars, then the heat climbs out of the grooves. Thick lettering heats last, thin ridges first, and only
  // what is about to give way turns yellow and white. The steps are the colours of glowing steel, never one even orange.
  float rib=mix(smoothstep(.45,1.,cavity)*.55+crest*.45,.72,letter), fire=clamp(h*1.06-.66*(1.-rib)+(fbm(uv*vec2(4.,7.)+uTime*.05)-.5)*.62,0.,1.);
  vec3 glow=forge(fire);
  colour*=1.-.94*smoothstep(.03,.26,h)*uMelt;
  colour=mix(colour,glow*(.55+.45*cavity)+lit*.045,smoothstep(.14,.40,h)*uMelt);
  float molten=smoothstep(.12,.5,gone)*uMelt;
  colour*=1.-.9*smoothstep(.02,.30,gone)*uMelt;
  colour=mix(colour,vec3(1.35,.50,.06)*(.25+.95*rib)*(.6+.6*cavity),molten*.75); colour+=vec3(1.3,.86,.44)*pow(molten,5.)*2.2;

  colour=1.-exp(-colour*1.28);
  gl_FragColor=vec4(pow(colour,vec3(1./2.2)),whole);
}`;
