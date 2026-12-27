// Draws glass. Each pane bends, softens and dims whatever light is behind it, its rim lights up only where that light
// passes, and buttons are heated from below by the pointer. The page's own text and controls stay ordinary HTML on top.
import { pageOf, rampOf, type Shade } from '../packs/heat';
import { LIGHT_GLSL, type Pose } from './light';

export type Kind = 'panel' | 'bar' | 'well' | 'button' | 'primary' | 'tile' | 'lit' | 'dawn';
export type Pane = { kind: Kind; x: number; y: number; w: number; h: number; radius: number; hover: number; press: number; alpha: number; cx: number; cy: number; clip: [number, number, number, number]; tone: [number, number, number] | null };

// see: how clearly the light shows (0 frosted, 1 clear). dim: how much of it comes through. bend: refraction in pixels.
// edge: width of the rounded edge. rim: brightness of the edge line. glow: heat at rest. cap: brightest it may get behind text.
const LOOK: Record<Kind, { see: number; dim: number; bend: number; edge: number; rim: number; glow: number; cap: number; fill: number; white: number; shade: number }> = {
  panel: { see: 0, dim: 1.15, bend: 58, edge: 30, rim: 1, glow: 0, cap: 0.05, fill: 0.8, white: 0.56, shade: 0.5 },
  bar: { see: 0.12, dim: 1, bend: 26, edge: 20, rim: 1.15, glow: 0, cap: 0.06, fill: 1.5, white: 0.6, shade: 0.35 },
  well: { see: 0, dim: 0.62, bend: 14, edge: 12, rim: 0.5, glow: 0, cap: 0.034, fill: 0.2, white: 0.4, shade: 0 },
  button: { see: 0.1, dim: 1, bend: 16, edge: 14, rim: 1.25, glow: 0.12, cap: 0.06, fill: 2, white: 0.72, shade: 0.25 },
  primary: { see: 0, dim: 0.5, bend: 14, edge: 14, rim: 1.7, glow: 0.62, cap: 0.05, fill: 0, white: 0, shade: 0.5 },
  tile: { see: 0, dim: 0.5, bend: 10, edge: 12, rim: 0.55, glow: 0.05, cap: 0.045, fill: 1.1, white: 0.5, shade: 0 },
  lit: { see: 0, dim: 0.7, bend: 14, edge: 14, rim: 1.4, glow: 0.4, cap: 0.06, fill: 2.4, white: 0.85, shade: 0.2 },
  // The page's own light inside a button, always moving. For the one thing that should be noticed without being bigger.
  dawn: { see: 0, dim: 0, bend: 0, edge: 14, rim: 1.8, glow: 0.2, cap: 0.05, fill: 0, white: 0, shade: 0.5 },
};

const vertex = `#version 300 es
in vec2 at; void main(){ gl_Position=vec4(at,0.,1.); }`;
const head = `#version 300 es
precision highp float; precision highp sampler2D; out vec4 colour;
`;
const lightPass = `${head}uniform vec2 uView, uOrigin; uniform float uScale, uTime, uDark, uHeat; uniform vec4 uPose; uniform vec3 uPage;
${LIGHT_GLSL}
void main(){
  vec2 p=gl_FragCoord.xy/uScale+uOrigin, s=silk(p,uView,uPose,uHeat,uTime); s.x*=quiet(p.x,uView,uDark); colour=vec4(lit(labToLinear(uPage),s,uDark),1.);
}`;
// Shrinks to a quarter first; blurring the small picture is cheap and leaves no steps.
const shrinkPass = `${head}uniform sampler2D uFrom; uniform vec2 uStep; uniform float uGamma;
vec3 toLinear(vec3 c){ return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c)); }
void main(){ vec2 t=gl_FragCoord.xy*uStep*4.; vec3 sum=vec3(0.); for(int i=0;i<4;i++){ vec3 c=texture(uFrom,t+(vec2(i&1,i>>1)*2.-1.)*uStep).rgb; sum+=uGamma>.5?toLinear(c):c; } colour=vec4(sum*.25,1.); }`;
const blurPass = `${head}uniform sampler2D uFrom; uniform vec2 uStep;
void main(){ vec2 t=gl_FragCoord.xy/vec2(textureSize(uFrom,0)); vec3 sum=texture(uFrom,t).rgb*.1964826; 
  sum+=(texture(uFrom,t+uStep*1.4117647).rgb+texture(uFrom,t-uStep*1.4117647).rgb)*.2969069; sum+=(texture(uFrom,t+uStep*3.2941176).rgb+texture(uFrom,t-uStep*3.2941176).rgb)*.0944704; sum+=(texture(uFrom,t+uStep*5.1764706).rgb+texture(uFrom,t-uStep*5.1764706).rgb)*.0103814; colour=vec4(sum,1.); }`;
const backPass = `${head}uniform sampler2D uSharp, uSoft; uniform vec2 uSize; uniform float uTime, uDark;
${LIGHT_GLSL}
void main(){ vec2 t=gl_FragCoord.xy/uSize; vec3 c=texture(uSharp,t).rgb; vec3 haze=textureLod(uSoft,t,1.5).rgb; c+=haze*.3*uDark; c=mix(c,min(c,haze*1.02),.34*(1.-uDark)); colour=vec4(toScreen(c)+(hash(gl_FragCoord.xy+fract(uTime)*61.)+hash(gl_FragCoord.yx+37.)-1.)/255.*1.4,1.); }`;
const glassPass = `${head}uniform sampler2D uSharp, uSoft; uniform vec2 uSize, uCursor; uniform float uDpr, uTime, uDark, uGamma;
uniform vec4 uRect, uShape, uA, uB; uniform float uDawn; uniform vec3 uTone, uC; // tone.x<0: use the heat scale. uC.z: 1 a filled button, -1 a sunken field
${LIGHT_GLSL}
float box(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
vec2 facing(vec2 p,vec2 b,float r){ vec2 q=abs(p)-b+r, s=vec2(p.x<0.?-1.:1.,p.y<0.?-1.:1.); if(q.x>0.&&q.y>0.) return s*normalize(q); return q.x>q.y?vec2(s.x,0.):vec2(0.,s.y); }
vec3 clearAt(vec2 p){ vec3 c=texture(uSharp,p*uDpr/uSize).rgb; return uGamma>.5?toLinear(c):c; }
vec3 softAt(vec2 p,float l){ return textureLod(uSoft,p*uDpr/uSize,l).rgb; }
vec3 burn(float t){ return uTone.x<0.?labToLinear(heatLab(min(t,1.)))*smoothstep(0.,.3,t):uTone*t*1.15; }
float lum(vec3 c){ return dot(c,vec3(.2126,.7152,.0722)); }
vec3 vivid(vec3 c,float k){ return max(mix(vec3(lum(c)),c,k),0.); }
// The same heat as ink on white: pale at first, then a full, clear colour.
vec3 ink(float t){ return uTone.x<0.?mix(toLinear(vec3(.24,.66,1.)),toLinear(vec3(.0,.42,.90)),smoothstep(.1,.8,t)):vivid(uTone,1.25); }
void main(){
  vec2 at=gl_FragCoord.xy/uDpr, p=at-uRect.xy, b=uRect.zw; float small=min(b.x,b.y), r=min(uShape.x,small), hover=uShape.y, press=uShape.z, primary=max(uC.z,0.), flare=max(primary,uDawn*2.4), sunk=max(-uC.z,0.);
  float d=box(p,b,r), px=1./uDpr, inside=clamp(.5-d*uDpr,0.,1.);
  float heat=uB.y+hover*(primary>.5?.42:.5)+press*.35;
  // Pixels on the edge itself are part pane and part surroundings, so the glow never breaks off with a dark line.
  vec4 around=vec4(0.);
  if(inside<1.){
    // Around the pane: a soft shadow, and on hover the heat it throws on its surroundings.
    float fall=box(p+vec2(0.,uC.y*10.),b,r); float under=exp(-pow((p.x-uCursor.x*hover)/(min(b.x,64.)+26.),2.))*mix(1.,.3,smoothstep(-b.y,b.y,p.y));
    vec3 halo=toScreen(burn(max(.36*hover,flare*.12)))*exp(-max(d,0.)/15.)*(hover*.42+flare*.1)*(.12+.88*under)*uDark;
    float a=exp(-max(fall,0.)/20.)*uC.y*.6;
    if(uDark<.5){
      // On white: a tight contact line, a wide and very soft blue shade that falls downwards, and the light the glass lets through.
      float drop=box(p+vec2(0.,10.+uC.y*14.),b-vec2(6.),r), close=box(p+vec2(0.,1.5),b,r); vec3 through=textureLod(uSoft,(at+vec2(0.,26.))*uDpr/uSize,2.).rgb;
      float wide=exp(-max(drop,0.)/17.)*step(.01,uC.y)*(.085+.13*uC.y+primary*.12), tight=exp(-max(close,0.)/2.2)*step(.01,uC.y)*(.05+.10*uC.y); a=min(1.,wide+tight);
      vec3 shade=toScreen(mix(vec3(.008,.12,.32),vivid(through,2.2)*vec3(.35,.5,.8),.45)); float warm=exp(-max(d,0.)/13.)*(hover*.5+primary*.16)*(.1+.9*under)*(1.-a);
      around=vec4(shade*a+toScreen(ink(.3+.4*hover))*warm,a+warm)*uShape.w;
    } else around=vec4(halo,a)*uShape.w;
    if(inside<=0.){ colour=around; return; }
  }
  float edge=min(uA.w,small*.96), e=clamp(1.+d/edge,0.,1.); vec2 n=facing(p,b,max(r,edge));
  // A rounded edge acts as a lens: it pulls in light from further inside, more and more towards the rim.
  float bend=uA.z*e*e*e; vec2 q=at-p*.035-n*bend; vec3 soft=softAt(q,0.), clear=vec3(clearAt(q-n*e*1.6).r,clearAt(q).g,clearAt(q+n*e*1.6).b);
  vec3 back=mix(soft,clear,clamp(uA.x+e*e*.35*step(.05,uB.x)*(1.-step(uB.x,.5)),0.,1.)), beside=softAt(at+n*9.,1.5);
  float up=p.y/b.y*.5+.5, low=(p.y+b.y);
  // Dark glass keeps what is behind it under a ceiling, so text on it is always readable.
  float ceiling=uB.z*(1.+2.6*pow(e,7.)); vec3 thru=back*uA.y; float l=lum(thru); thru*=ceiling*(1.-exp(-l/ceiling))/max(l,1e-4);
  vec3 night=thru+mix(vec3(.0052,.0058,.0078),vec3(.0100,.0056,.0040),uEmber)*uB.w*(.7+.6*up)+beside*exp(d/5.)*.2*uB.x;
  // White glass is clearer towards its edge, where it gathers the colours around it, and a little cooler where it is thickest.
  vec3 day=mix(azure(back),vec3(1.),uC.x*(1.-.62*e*e*e*step(.05,uA.z)*(1.-sunk)))*mix(vec3(.955,.98,1.),vec3(1.),smoothstep(0.,.8,up));
  day=mix(day,min(day,vivid(beside,1.25)),e*e*.5*(1.-sunk)*clamp(uB.x*1.4-.4,.2,1.)); day*=1.-sunk*(vec3(.085,.045,.012)+vec3(.14,.085,.035)*exp(-(b.y-p.y)/5.));
  vec3 c=mix(day,night,uDark);
  if(primary>.5) c=mix(mix(toLinear(vec3(.02,.33,.74)),toLinear(vec3(.05,.44,.87)),up),mix(mix(toLinear(vec3(.055,.20,.41)),toLinear(vec3(.12,.375,.68)),.15+.5*(1.-up)),mix(toLinear(vec3(.36,.105,.03)),toLinear(vec3(.70,.255,.06)),.12+.5*(1.-up)),uEmber),uDark)*(1.-.18*press)+thru*.5*uDark;
  if(uDawn>.5){
    // Deep above, burning along the bottom. The hottest place wanders, and the edge of the light rolls like the one behind the page.
    float u=p.x/b.x, v=low/(2.*b.y)+.055*sin(u*2.6+uTime*1.5)+.035*sin(u*5.3-uTime*2.1+1.), near=exp(-pow((u-.72*sin(uTime*.62))/.78,2.));
    float hot=exp(-pow(max(v,0.)/(.085+.085*near),1.25))*(.48+.17*near)+.30-.10*up; c=labToLinear(heatLab(clamp(hot,0.,.87)))*(1.-.18*press);
  }
  // Heat from below, centred on the pointer, with a fainter answer in the opposite top corner.
  float cx=mix(0.,uCursor.x,hover), span=mix(b.x*.62+8.,min(b.x*.9,70.)+14.,hover*.8);
  float side=exp(-pow((p.x-cx)/span,2.)), rise=exp(-low/(small*.3+3.+hover*3.)), t=heat*(.16+.84*side)*rise;
  float glowing=mix(.75,1.,uDark); c+=(uDark>.5?burn(t):mix(vec3(.06,.42,1.),vec3(.75,.95,1.),smoothstep(.25,.7,t))*smoothstep(0.,.5,t))*glowing*(.35+t*1.15)*max(primary,step(.5,uDark));
  if(uDark<.5&&primary<.5){ float warm=clamp(t*2.5,0.,1.); c=toLinear(mix(toScreen(c),toScreen(ink(heat)),warm*(uTone.x<0.?.82:.95))); }
  if(uDark>.5) c+=burn(heat*.42*exp(-pow((p.x+cx+b.x*.35)/(b.x*.5),2.))*exp(-(b.y-p.y)/(small*.22+2.)))*.4*uDark;
  // The dotted spotlight under the pointer.
  float s=hover*exp(-dot(p-uCursor,p-uCursor)/(small*small*2.6+260.)); vec2 cell=fract(at/4.)-.5; float dotted=smoothstep(.09,-.09,length(cell)-.5*sqrt(s)*.86);
  if(uDark>.5||primary>.5) c+=burn(.2+.26*s)*.22*dotted*s*(1.-.35*primary); else c=mix(c,ink(.5),dotted*s*.42);
  // The rim: a hairline that is faint by itself and bright wherever the light runs past behind it.
  float line=clamp(1.-abs(d+.75)/.95,0.,1.), top=max(n.y,0.), corner=pow(max(dot(n,normalize(vec2(-.55,.84))),0.),5.);
  vec3 lineNight=mix(vec3(.026,.030,.040),vec3(.060,.031,.016),uEmber)*(.5+1.5*top)+beside*2.1+corner*mix(vec3(.13),vec3(.17,.105,.06),uEmber)+burn(clamp(heat*(.25+.95*side)*exp(-low/(small*.5+4.)),0.,1.))*1.1;
  if(uDark>.5){ c=mix(c,c+lineNight,line*clamp(uB.x,0.,1.)); c+=lineNight*line*max(uB.x-1.,0.); }
  else {
    // On white: a fine cool outline, a bright bevel just inside it, brightest at the top, and full colour where the button is hot.
    float bevel=clamp(1.-abs(d+1.9)/1.1,0.,1.), hot=clamp(heat*(.2+.95*side)*exp(-low/(small*.4+3.))*2.6,0.,1.);
    c=mix(c,mix(vec3(1.),vec3(.26,.62,1.),primary),bevel*(.35+.6*top+.25*corner)*(1.-sunk)*(1.-primary*.5)); c=mix(c,vec3(1.),bevel*max(-n.y,0.)*sunk*.9);
    vec3 fine=mix(vec3(.11,.33,.60),vivid(beside,2.4)*.62,.45); c=mix(c,mix(fine,ink(heat),hot),clamp(1.-abs(d+.35)/.85,0.,1.)*mix(mix(.26,.12,top)*min(uB.x+.35,1.1)+sunk*.05,.95,hot)*(1.-primary*.6));
    c+=primary*line*(vec3(.12,.45,.8)*(.10+.5*top)+vec3(.35,.8,1.)*hot*.7);
  }
  float a=inside*uShape.w; colour=vec4((toScreen(c)+(hash(gl_FragCoord.xy+fract(uTime)*61.)+hash(gl_FragCoord.yx+37.)-1.)/255.*1.2)*a,a)+around*(1.-inside);
}`;

type Program = { it: WebGLProgram; at: (name: string) => WebGLUniformLocation | null };
const PASSES = { light: lightPass, shrink: shrinkPass, blur: blurPass, back: backPass, glass: glassPass }, NAMES = Object.keys(PASSES) as (keyof typeof PASSES)[];
/** Programs the graphics card is still preparing. Any question about them, except "is it done", would hold up the whole page. */
export type Warming = { made: Record<keyof typeof PASSES, WebGLProgram>; done: () => boolean; drop: () => void };
/** On a first visit a graphics card can need more than a second for this. So it is asked early, and the page does not wait for it. */
export function warmGlass(gl: WebGL2RenderingContext): Warming {
  const ask = gl.getExtension('KHR_parallel_shader_compile') as { COMPLETION_STATUS_KHR: number } | null, made = {} as Warming['made'];
  for (const name of NAMES) {
    const it = made[name] = gl.createProgram()!;
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, PASSES[name]]] as const) { const s = gl.createShader(kind)!; gl.shaderSource(s, source); gl.compileShader(s); gl.attachShader(it, s); gl.deleteShader(s); }
    gl.bindAttribLocation(it, 0, 'at'); gl.linkProgram(it);
  }
  return { made, done: () => !ask || gl.isContextLost() || NAMES.every(n => gl.getProgramParameter(made[n], ask.COMPLETION_STATUS_KHR)), drop: () => NAMES.forEach(n => gl.deleteProgram(made[n])) };
}
type Target = { map: WebGLTexture; frame: WebGLFramebuffer; w: number; h: number };

export class GlassLayer {
  private programs: Record<keyof typeof PASSES, Program>;
  private sharp: Target | null = null; private soft: Target | null = null; private spare: Target | null = null; private captured: WebGLTexture | null = null;
  private corners: WebGLBuffer; private shape: WebGLVertexArrayObject; private gamma = 0;
  private w = 1; private h = 1; private dpr = 1; private detail = 1;

  /** Throws when this browser cannot do it; the page then uses its plain CSS glass. */
  constructor(private gl: WebGL2RenderingContext, warm: Warming = warmGlass(gl)) {
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('No smooth colour buffers');
    const make = (it: WebGLProgram): Program => {
      if (!gl.getProgramParameter(it, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(it) || (gl.getAttachedShaders(it) ?? []).map(s => gl.getShaderInfoLog(s)).join(' ') || 'Program failed');
      const known = new Map<string, WebGLUniformLocation | null>();
      return { it, at: name => { if (!known.has(name)) known.set(name, gl.getUniformLocation(it, name)); return known.get(name)!; } };
    };
    this.programs = { light: make(warm.made.light), shrink: make(warm.made.shrink), blur: make(warm.made.blur), back: make(warm.made.back), glass: make(warm.made.glass) };
    this.shape = gl.createVertexArray()!; this.corners = gl.createBuffer()!;
    gl.bindVertexArray(this.shape); gl.bindBuffer(gl.ARRAY_BUFFER, this.corners); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
  }

  private target(w: number, h: number, levels: number): Target {
    const { gl } = this, map = gl.createTexture()!, frame = gl.createFramebuffer()!;
    gl.bindTexture(gl.TEXTURE_2D, map); gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA16F, w, h);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map, 0);
    return { map, frame, w, h };
  }
  private drop(t: Target | null) { if (t) { this.gl.deleteTexture(t.map); this.gl.deleteFramebuffer(t.frame); } }
  /** w and h in page pixels. detail: how finely the light itself is drawn. own: false when the picture behind is drawn by someone else. */
  resize(w: number, h: number, dpr: number, detail: number, own = true) {
    if (w === this.w && h === this.h && dpr === this.dpr && detail === this.detail) return;
    this.w = w; this.h = h; this.dpr = dpr; this.detail = detail;
    const { gl } = this; [this.sharp, this.soft, this.spare].forEach(t => this.drop(t)); if (this.captured) gl.deleteTexture(this.captured); this.captured = null;
    const qw = Math.max(8, Math.ceil(w / 4)), qh = Math.max(8, Math.ceil(h / 4));
    this.sharp = own ? this.target(Math.ceil(w * detail), Math.ceil(h * detail), 1) : null; this.soft = this.target(qw, qh, 4); this.spare = this.target(qw, qh, 1);
    if (!own) {
      this.captured = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, this.captured); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGB8, gl.drawingBufferWidth, gl.drawingBufferHeight);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, k, v);
    }
  }
  private use(program: Program, into: Target | null) {
    const { gl } = this; gl.useProgram(program.it); gl.bindVertexArray(this.shape); gl.bindFramebuffer(gl.FRAMEBUFFER, into?.frame ?? null);
    gl.viewport(0, 0, into?.w ?? gl.drawingBufferWidth, into?.h ?? gl.drawingBufferHeight); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.colorMask(true, true, true, true);
  }
  private bind(unit: number, map: WebGLTexture | null) { const { gl } = this; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, map); gl.bindSampler(unit, null); }
  private draw() { this.gl.drawArrays(this.gl.TRIANGLES, 0, 3); }

  /** The page's own light. top: where this canvas starts, measured from the top of the window. */
  light(time: number, pose: Pose, shade: Shade, heat: number, view: { w: number; h: number; top: number }) {
    const { gl } = this, p = this.programs.light; this.gamma = 0; this.use(p, this.sharp);
    gl.uniform3fv(p.at('uRamp'), rampOf(shade).flat()); gl.uniform3fv(p.at('uPage'), pageOf(shade)); gl.uniform1f(p.at('uEmber'), shade.ember); gl.uniform2f(p.at('uView'), view.w, view.h); gl.uniform2f(p.at('uOrigin'), 0, view.h - view.top - this.h);
    gl.uniform1f(p.at('uScale'), this.detail); gl.uniform1f(p.at('uTime'), time); gl.uniform1f(p.at('uDark'), shade.dark); gl.uniform1f(p.at('uHeat'), heat); gl.uniform4f(p.at('uPose'), ...pose); this.draw();
  }
  /** Uses what is already on the canvas (the floating packs) as the picture behind the glass. */
  capture() { const { gl } = this; gl.bindFramebuffer(gl.FRAMEBUFFER, null); this.bind(0, this.captured); gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight); this.gamma = 1; }
  soften() {
    const { gl } = this, from = this.gamma ? this.captured : this.sharp!.map, s = this.soft!, p = this.programs.shrink, b = this.programs.blur;
    this.use(p, s); this.bind(0, from); gl.uniform1i(p.at('uFrom'), 0); gl.uniform1f(p.at('uGamma'), this.gamma); gl.uniform2f(p.at('uStep'), 1 / Math.max(1, this.w), 1 / Math.max(1, this.h)); this.draw();
    for (const wide of [1, 1.7]) {
      this.use(b, this.spare); this.bind(0, s.map); gl.uniform1i(b.at('uFrom'), 0); gl.uniform2f(b.at('uStep'), wide / s.w, 0); this.draw();
      this.use(b, s); this.bind(0, this.spare!.map); gl.uniform2f(b.at('uStep'), 0, wide / s.h); this.draw();
    }
    this.bind(0, s.map); gl.generateMipmap(gl.TEXTURE_2D);
  }
  backdrop(time: number, dark: number) {
    const { gl } = this, p = this.programs.back; this.use(p, null); this.bind(0, this.sharp!.map); this.bind(1, this.soft!.map);
    gl.uniform1i(p.at('uSharp'), 0); gl.uniform1i(p.at('uSoft'), 1); gl.uniform2f(p.at('uSize'), gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform1f(p.at('uTime'), time); gl.uniform1f(p.at('uDark'), dark); this.draw();
  }
  /** Panes in page order, so a button is drawn on top of the panel it sits in. Positions in canvas pixels, y down. */
  panes(list: Pane[], time: number, { dark, ember }: Shade) {
    if (!list.length) return;
    const { gl, dpr } = this, p = this.programs.glass, H = this.h; this.use(p, null); this.bind(0, this.gamma ? this.captured : this.sharp!.map); this.bind(1, this.soft!.map);
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.SCISSOR_TEST);
    gl.uniform3fv(p.at('uRamp'), rampOf({ dark: 1, ember: ember * dark }).flat()); gl.uniform1f(p.at('uEmber'), ember); gl.uniform1i(p.at('uSharp'), 0); gl.uniform1i(p.at('uSoft'), 1); gl.uniform2f(p.at('uSize'), gl.drawingBufferWidth, gl.drawingBufferHeight); gl.uniform1f(p.at('uDpr'), dpr); gl.uniform1f(p.at('uTime'), time); gl.uniform1f(p.at('uDark'), dark); gl.uniform1f(p.at('uGamma'), this.gamma);
    for (const g of list) {
      const k = LOOK[g.kind], out = k.shade || g.hover > 0.01 || g.kind === 'primary' ? 64 : 2;
      const x0 = Math.max(g.x - out, g.clip[0], 0), y0 = Math.max(g.y - out, g.clip[1], 0), x1 = Math.min(g.x + g.w + out, g.clip[2], this.w), y1 = Math.min(g.y + g.h + out, g.clip[3], H);
      if (x1 <= x0 || y1 <= y0 || g.alpha <= 0.003) continue;
      const sx = Math.floor(x0 * dpr), sy = Math.floor((H - y1) * dpr); gl.scissor(sx, sy, Math.ceil(x1 * dpr) - sx, Math.ceil((H - y0) * dpr) - sy);
      gl.uniform4f(p.at('uRect'), g.x + g.w / 2, H - g.y - g.h / 2, g.w / 2, g.h / 2); gl.uniform4f(p.at('uShape'), g.radius, g.hover, g.press, g.alpha); gl.uniform2f(p.at('uCursor'), g.cx - g.w / 2, g.h / 2 - g.cy);
      gl.uniform1f(p.at('uDawn'), g.kind === 'dawn' ? 1 : 0); gl.uniform4f(p.at('uA'), k.see, k.dim, k.bend, k.edge); gl.uniform4f(p.at('uB'), k.rim, k.glow, k.cap, k.fill); gl.uniform3f(p.at('uC'), k.white, k.shade, g.kind === 'primary' ? 1 : g.kind === 'well' ? -1 : 0); gl.uniform3f(p.at('uTone'), ...(g.tone ?? [-1, 0, 0] as const)); this.draw();
    }
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
  }
  dispose() {
    const { gl } = this; [this.sharp, this.soft, this.spare].forEach(t => this.drop(t)); if (this.captured) gl.deleteTexture(this.captured);
    for (const p of Object.values(this.programs)) gl.deleteProgram(p.it); gl.deleteBuffer(this.corners); gl.deleteVertexArray(this.shape); this.sharp = this.soft = this.spare = null; this.captured = null; this.w = 0;
  }
}
