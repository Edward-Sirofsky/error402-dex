// Everything that moves on the Packs page: the backdrop, the floating packs and the opening. One canvas behind the page.
// The result of an opening is decided before it starts and handed in; nothing here can influence which card comes out.
import * as THREE from 'three';
import type { Card, Pack } from '../../../packs/src/types';
import { GLOW_GLSL } from '../glow-shader';
import { GlassField, setGlass, wantsSolid } from '../glass/field';
import { GlassLayer } from '../glass/layer';
import { LIGHT_GLSL, POSES } from '../glass/light';
import { loadDisplayFont, packArt, titleArt } from './art';
import { DARK, LIGHT, PAGE, priceHeat, RAMP_GLSL, TIER_HEAT, toLab, type Vec3 } from './heat';
import { HeatField, CATCH_AT, GRID_H, GRID_W } from './heat-field';
import { CUTS, metalFragment, metalVertex } from './metal';
import type { PackSound } from './sound';

export type Phase = 'browse' | 'clearing' | 'sealed' | 'melting' | 'climbing' | 'facedown' | 'turning' | 'shown' | 'selling' | 'tally';
export type Rect = { left: number; top: number; width: number; height: number };
type Body = {
  group: THREE.Group; front: THREE.Mesh; skins: THREE.ShaderMaterial[]; art: THREE.CanvasTexture; gone: number;
  p: THREE.Vector3; v: THREE.Vector3; home: THREE.Vector3; rot: THREE.Vector3; spin: THREE.Vector3; lean: number;
  scale: number; toScale: number; loose: number; seed: number; radius: number;
};
type Slab = { group: THREE.Group; front: THREE.ShaderMaterial; back: THREE.ShaderMaterial; edge: THREE.MeshBasicMaterial; textures: THREE.Texture[]; height: number };
type Drag = { body: Body | null; id: number; x: number; y: number; at: number; sx: number; sy: number; st: number; moved: boolean; off: THREE.Vector3; u: number; v: number; torch: boolean };

const FOV = 30, VIEW = 10, DEPTH = VIEW / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
const PACK_W = 2, PACK_H = 3;
const ease = { out: (t: number) => 1 - (1 - t) ** 3, inOut: (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, back: (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2, linear: (t: number) => t };
const TIER_STEPS = Object.values(TIER_HEAT);
/** Packs on the stage, all of the chosen kind, and how many of them can stand together in front when several are bought. */
const FLOATING = { wide: 9, narrow: 7 }, FAN = 5;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const vec3s = (ramp: Vec3[]) => ramp.map(c => new THREE.Vector3(...c));

function pillow(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(PACK_W, PACK_H, 36, 54), pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (PACK_W / 2), y = pos.getY(i) / (PACK_H / 2), ay = Math.abs(y);
    const crimp = clamp((0.93 - ay) / 0.1, 0, 1), body = Math.pow(1 - Math.abs(x) ** 3.2, 0.62) * Math.pow(1 - ay ** 5, 0.8);
    // Soft pleats gather towards the pressed ends, as they do on a real wrapper.
    const pleat = Math.sin(x * 13 + Math.sin(y * 2.3) * 1.5) * 0.012 * clamp((ay - 0.45) * 2.4, 0, 1) * (1 - Math.abs(x) ** 6);
    pos.setZ(i, (body * 0.17 + pleat) * crimp * (2 - crimp) + 0.004);
    // The sides draw in slightly where the pack is fullest.
    pos.setX(i, pos.getX(i) * (1 - 0.018 * (1 - ay ** 2)));
  }
  g.computeVertexNormals(); return g;
}

const backdropFragment = `
precision highp float;
uniform vec2 uView; uniform float uDpr, uTime, uHeat, uRise, uGlow, uTitleMix, uTitleShow, uSweep, uClock, uDark, uShow;
uniform vec4 uStage, uTitle, uPose; uniform vec3 uPage, uInk; uniform sampler2D uTitleA, uTitleB;
${LIGHT_GLSL}${GLOW_GLSL}
float word(sampler2D map, vec2 q){ vec2 t=(q-(uTitle.xy-uTitle.zw*.5))/uTitle.zw; if(t.x<0.||t.x>1.||t.y<0.||t.y>1.) return 0.; return texture2D(map,t).a; }
void main(){
  vec2 p=gl_FragCoord.xy/uDpr;
  vec4 light=glow(p,vec4(uStage.xy,uStage.z*.5,uStage.w*uRise),uHeat,uTime);
  vec3 page=labToRgb(mix(uPage,light.rgb,light.a*uGlow));
  // While browsing it is the same silk as on every other page, warmer for dearer packs. An opening turns it into the glow.
  if(uShow<1.) page=mix(toScreen(lit(labToLinear(uPage),silk(p,uView,uPose,clamp(uHeat*1.6-.3,.35,1.),uClock),uDark)),page,uShow);
  // The name behind the packs. Towards the light it wavers a little, like air above something hot, and fades into it.
  float k=smoothstep(uTitle.y+uTitle.w*.3,uTitle.y-uTitle.w*.42,p.y);
  vec2 q=p+vec2(sin(p.y*.07+uTime*1.3)*2.4+sin(p.y*.17-uTime*1.9)*1.2,0.)*k*k;
  float turn=smoothstep(0.,.3,uTitleMix*1.3-clamp((p.x-uTitle.x)/uTitle.z+.5,0.,1.));
  float w=mix(word(uTitleA,q),word(uTitleB,q),turn)*uTitleShow;
  float shine=exp(-pow(((p.x-uTitle.x)/uTitle.z-uSweep*.62+(p.y-uTitle.y)/uTitle.z*.5)/.1,2.));
  page=mix(page,uInk,w*(.8+.2*shine)*(1.-k*.55));
  gl_FragColor=vec4(dither(page,gl_FragCoord.xy,uTime),1.);
}`;

const cardVertex = `varying vec2 vUv; varying vec3 vN; varying vec3 vP; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;
const cardFragment = `
precision highp float; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
uniform sampler2D uMap; uniform float uHot, uHeat, uRim, uSweep, uAspect, uShow; ${RAMP_GLSL}
void main(){
  vec2 c=(vUv-.5)*vec2(1.,uAspect); float r=.045; vec2 b=abs(c)-vec2(.5,.5*uAspect)+r;
  float d=length(max(b,0.))+min(max(b.x,b.y),0.)-r, a=1.-smoothstep(-fwidth(d),0.,d); if(a<.01) discard;
  vec3 col=texture2D(uMap,vUv).rgb; float luma=dot(col,vec3(.3,.59,.11));
  // Heat camera: brightness read as temperature. It cools from the edges inwards into the real picture.
  float cool=uHot*1.75-(1.-length(c)*1.25)*-.35-fbm(vUv*vec2(7.,11.))*.55;
  float k=smoothstep(.05,.42,cool);
  vec3 thermal=ramp(clamp(luma*.8+.12+uHot*.35,0.,1.))*(.82+uHot*.22);
  col=mix(col,thermal,k); col+=vec3(1.,.86,.6)*smoothstep(.0,.14,cool)*(1.-smoothstep(.14,.34,cool))*.65*step(.001,uHot);
  vec3 V=normalize(cameraPosition-vP), R=reflect(-V,normalize(gl_FrontFacing?vN:-vN));
  float s=(R.x*.84+R.y*.44+(vUv.x-.5)*.5+(vUv.y-.5)*.28-uSweep)/.11; col+=vec3(.9,.95,1.)*exp(-s*s)*.3;
  col=mix(col,ramp(uHeat)*(.75+.5*luma),smoothstep(-.12,0.,d)*min(1.,uRim*1.15));
  gl_FragColor=vec4(col,a*uShow);
}`;
const emberVertex = `attribute float aSize; attribute float aLife; varying float vLife; uniform float uPx; void main(){ vLife=aLife; vec4 m=modelViewMatrix*vec4(position,1.); gl_PointSize=aSize*uPx/-m.z; gl_Position=projectionMatrix*m; }`;
// Sparks cool down as they rise: gold, cream, ice, blue, gone.
const emberFragment = `precision highp float; varying float vLife; uniform float uTop; ${RAMP_GLSL} void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.||vLife<=0.) discard; float core=smoothstep(.42,.0,d), halo=pow(1.-d,2.5)*.5; float age=1.-vLife; vec3 c=ramp(uTop*(1.-age*age*age*.82)); gl_FragColor=vec4(mix(c,vec3(1.),core*.55*vLife),(core+halo)*smoothstep(0.,.25,vLife)); }`;
const haloFragment = `precision highp float; varying vec2 vUv; uniform float uHeat, uPower; ${RAMP_GLSL} void main(){ float d=length((vUv-.5)*2.); float g=pow(max(0.,1.-d),2.2); gl_FragColor=vec4(ramp(uHeat)*g*uPower+(hash(gl_FragCoord.xy)-.5)/255.,1.); }`;

const EMBERS = 900;
const PAGES = { dark: toLab(PAGE.dark), light: toLab(PAGE.light) };

export class PackScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);
  private backScene = new THREE.Scene();
  private backCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private backdrop: THREE.ShaderMaterial;
  private shape = pillow();
  private bodies: Body[] = [];
  /** Packs that made way for another price and are on their way out. */
  private leaving: Body[] = [];
  private pack: Pack | null = null; private wanted: { pack: Pack; count: number } | null = null;
  /** How many packs stand in front, ready to be opened. The first of `bodies` is always the next one. */
  private chosen = 1;
  /** True from the second pack of a run on, when there is nothing else left on the stage. */
  private solo = false;
  private get hero(): Body | null { return this.bodies[0] ?? null; }
  private field = new HeatField();
  private fieldMap: THREE.DataTexture;
  private coldMap: THREE.DataTexture;
  private slab: Slab | null = null;
  private retired = new Set<Slab>();
  private halo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private embers: { points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>; v: Float32Array; next: number };
  private ray = new THREE.Raycaster();
  private view = { w: 1, h: 1, dpr: 1 };
  private stage: Rect = { left: 0, top: 0, width: 1, height: 1 };
  private frame = 0; private last = 0; private time = 0; private slow = 0; private disposed = false;
  private look = { x: 0, y: 0, tx: 0, ty: 0 };
  private mood = { dark: 1, toDark: 1, heat: 0.8, rise: 0.4, glow: 1, immersive: 0, show: 1, titleMix: 1, shake: 0 };
  private title = ''; private titleSize = '';
  private drag: Drag | null = null;
  private tweens = new Set<{ t: number; d: number; f: (k: number) => void; e: (t: number) => number; done: () => void }>();
  private fast = false; private run = 0; private released: (() => void) | null = null; private auto = 0;
  /** Free space for the finished card, in page pixels. The page measures it once the details are on screen. */
  cardArea: Rect | null = null;
  private slabPose = { x: 0, y: 0, turn: 0, tilt: 0, lift: 0 };
  phase: Phase = 'browse';
  /** Glass panes in front of the packs, drawn here so they bend what floats behind them. Only while the page itself does not scroll. */
  private glass: GlassLayer | null = null; private panes: GlassField | null = null; private drawn = false; private still = matchMedia('(min-width:1051px) and (min-height:650px)');

  constructor(private canvas: HTMLCanvasElement, private on: { phase: (phase: Phase) => void; tier: (index: number) => void; melted: (share: number) => void }, private sound: PackSound, private calm: boolean) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.autoClear = false;
    this.camera.position.z = DEPTH;
    const map = (bytes: Uint8Array, w: number, h: number) => { const t = new THREE.DataTexture(bytes, w, h); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
    this.fieldMap = map(this.field.bytes, GRID_W, GRID_H); this.coldMap = map(new Uint8Array(4), 1, 1);
    const empty = map(new Uint8Array(4), 1, 1);
    this.backdrop = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: backdropFragment, uniforms: {
      uRamp: { value: vec3s(DARK) }, uView: { value: new THREE.Vector2() }, uDpr: { value: 1 }, uTime: { value: 0 }, uHeat: { value: 0 }, uRise: { value: 0 }, uGlow: { value: 1 }, uSweep: { value: 0 }, uClock: { value: 0 }, uDark: { value: 1 }, uShow: { value: 0 }, uPose: { value: new THREE.Vector4(...POSES.packs) },
      uTitleMix: { value: 1 }, uTitleShow: { value: 1 }, uStage: { value: new THREE.Vector4() }, uTitle: { value: new THREE.Vector4(0, 0, 1, 1) }, uPage: { value: new THREE.Vector3() }, uInk: { value: new THREE.Vector3() }, uTitleA: { value: empty }, uTitleB: { value: empty } } });
    this.backScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.backdrop));
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: haloFragment, uniforms: { uRamp: { value: vec3s(DARK) }, uHeat: { value: 0.2 }, uPower: { value: 0 } } }));
    this.halo.position.z = -0.8; this.scene.add(this.halo);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(EMBERS * 3), 3)); g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(EMBERS), 1)); g.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(EMBERS), 1));
    const points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: emberVertex, fragmentShader: emberFragment, uniforms: { uRamp: { value: vec3s(DARK) }, uPx: { value: 1 }, uTop: { value: 1 } } }));
    points.frustumCulled = false; this.scene.add(points);
    this.embers = { points, v: new Float32Array(EMBERS * 4), next: 0 };
    const app = canvas.closest<HTMLElement>('.g-app');
    if (app && !wantsSolid()) try { this.glass = new GlassLayer(this.renderer.getContext() as WebGL2RenderingContext); this.panes = new GlassField(app, calm); } catch (error) { if (import.meta.env.DEV) console.error(error); }
    this.resize();
    this.last = performance.now(); this.frame = requestAnimationFrame(this.tick);
    document.addEventListener('visibilitychange', this.visibility);
  }

  // ---- What the page tells the scene -------------------------------------------------------------------------------

  resize = () => {
    const w = Math.max(1, document.documentElement.clientWidth), h = Math.max(1, window.innerHeight);
    if (w === this.view.w && h === this.view.h) return;
    this.view = { w, h, dpr: Math.min(2, window.devicePixelRatio || 1) };
    this.applySize(); this.layout(); this.fresh = 40;
  };
  private applySize() {
    const { w, h, dpr } = this.view;
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.backdrop.uniforms.uView.value.set(w, h); this.backdrop.uniforms.uDpr.value = dpr;
    this.embers.points.material.uniforms.uPx.value = h * dpr / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
  }
  /** Where the packs may float, in page pixels. Called on every scroll and size change. */
  /** Where the packs float. Without room for them (the card list covers it) they are hidden and only the light stays. */
  setStage(rect: Rect) {
    this.away = rect.height < 40; this.fresh = 40; if (this.away) return;
    const old = this.stage, dx = (rect.left + rect.width / 2 - old.left - old.width / 2) * this.unit(), dy = (old.top + old.height / 2 - rect.top - rect.height / 2) * this.unit();
    const resized = Math.abs(rect.width - old.width) > 1 || Math.abs(rect.height - old.height) > 1;
    this.stage = rect; if (!resized && !dx && !dy) return;
    this.layout();
    // Scrolling carries the packs along with the page instead of letting them catch up.
    if (!resized && this.phase === 'browse') for (const b of this.bodies) { const depth = (DEPTH - b.p.z) / DEPTH; b.p.x += dx * depth; b.p.y += dy * depth; }
  }
  setTheme(dark: boolean, now = false) { this.fresh = 120; this.mood.toDark = dark ? 1 : 0; if (now) this.mood.dark = this.mood.toDark; }
  async setTitle(text: string) {
    this.title = text; await loadDisplayFont();
    if (!this.disposed && this.title === text) this.drawTitle(true);
  }
  private drawTitle(fade: boolean) {
    const w = this.stage.width, h = Math.min(this.stage.height * 0.62, w * 0.3), size = `${this.title}|${Math.round(w)}|${Math.round(h)}`;
    if (!this.title || w < 40 || size === this.titleSize) return;
    this.titleSize = size;
    const map = new THREE.CanvasTexture(titleArt(this.title, w, h, Math.min(2, this.view.dpr))); map.generateMipmaps = false; map.minFilter = THREE.LinearFilter;
    const u = this.backdrop.uniforms, old = u.uTitleA.value as THREE.Texture;
    u.uTitleA.value = fade ? u.uTitleB.value : map; u.uTitleB.value = map;
    if (old !== u.uTitleA.value && old !== map) old.dispose();
    this.mood.titleMix = fade && !this.calm ? 0 : 1;
  }
  /** Fills the stage with packs of one kind; `count` of them stand in front, ready to be opened. */
  async setPack(pack: Pack, count: number) {
    this.wanted = { pack, count };
    await loadDisplayFont();
    if (this.disposed || this.wanted.pack !== pack || this.wanted.count !== count) return;
    if (this.pack?.code !== pack.code) {
      this.drag = null; this.bodies.forEach(b => this.leave(b));
      const art = new THREE.CanvasTexture(packArt(pack)); art.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      this.bodies = Array.from({ length: this.view.w < 760 ? FLOATING.narrow : FLOATING.wide }, (_, i) => this.create(pack, art, i));
      if (this.pack) this.sound.whoosh(0.25);
      this.pack = pack;
    }
    this.chosen = clamp(count, 1, Math.min(FAN, this.bodies.length)); this.layout();
  }
  /** Brings a floating pack to the front; the one that was there takes its place. */
  private choose(body: Body) {
    const at = this.bodies.indexOf(body); if (at < 1) return;
    [this.bodies[0], this.bodies[at]] = [body, this.bodies[0]]; this.layout();
  }
  private leave(body: Body) {
    if (this.calm) { this.remove(body); return; }
    const side = Math.sign(body.p.x - (this.hero?.p.x ?? 0)) || (body.seed % 1 > 0.5 ? 1 : -1);
    body.loose = 2; body.gone = 0.0001; body.v.set(side * (7 + body.seed % 5), 5 + body.seed % 4, -9); body.spin.set(-3, side * 6, side * 2); this.leaving.push(body);
  }

  private create(pack: Pack, art: THREE.CanvasTexture, index: number): Body {
    // Closed packs only show their outside; both skins meet at the rim, where drawing the insides too would leave a ragged edge.
    const make = (mirror: number) => new THREE.ShaderMaterial({ side: THREE.FrontSide, vertexShader: metalVertex, fragmentShader: metalFragment, uniforms: {
      uRamp: { value: vec3s(DARK) }, uArt: { value: art }, uHeatMap: { value: this.coldMap }, uHeat: { value: priceHeat(pack.price) }, uSweep: { value: 0 }, uAmbient: { value: 0.1 }, uLettering: { value: mirror ? 0 : 1 },
      uMelt: { value: 0 }, uTime: { value: 0 }, uMirror: { value: mirror }, uInner: { value: 0 }, uCut: { value: Math.max(0, CUTS.indexOf(pack.category)) } } });
    const skins = [make(0), make(1)], front = new THREE.Mesh(this.shape, skins[0]), back = new THREE.Mesh(this.shape, skins[1]);
    back.rotation.y = Math.PI;
    const group = new THREE.Group(); group.add(front, back); this.scene.add(group);
    const seed = Math.random() * 100, side = index % 2 ? 1 : -1;
    // Newcomers fly in from the side they will live on.
    return { group, front, skins, art, gone: 0, p: new THREE.Vector3(side * (6 + index), (Math.random() - 0.5) * 5, -2), v: new THREE.Vector3(), home: new THREE.Vector3(), rot: new THREE.Vector3(0, side * 1.6, side * 0.6), spin: new THREE.Vector3(), lean: 0, scale: 0.4, toScale: 0.5, loose: 0, seed, radius: 1 };
  }
  private remove(body: Body) {
    this.scene.remove(body.group); body.skins.forEach(s => s.dispose());
    if (![...this.bodies, ...this.leaving].some(b => b !== body && b.art === body.art)) body.art.dispose();
  }

  // ---- Layout ------------------------------------------------------------------------------------------------------

  private unit() { return VIEW / this.view.h; }
  private toWorld(x: number, y: number, z = 0) { const k = this.unit() * (DEPTH - z) / DEPTH; return { x: (x - this.view.w / 2) * k, y: (this.view.h / 2 - y) * k }; }
  private layout() {
    // The last strip of the stage belongs to the hint under the packs.
    const s = this.stage, k = this.unit(), tall = s.height - 40, centre = this.toWorld(s.left + s.width / 2, s.top + tall * 0.61), hw = s.width * k / 2, hh = tall * k / 2;
    const front = this.bodies.slice(0, this.chosen), others = this.bodies.slice(this.chosen), n = others.length, wide = hw > hh * 1.1, many = front.length > 1;
    const big = Math.min(hh * 1.52 / PACK_H, hw * (wide ? 0.62 : 0.92) / PACK_W) * (many ? 0.9 : 1);
    front.forEach((b, i) => {
      // Several packs stand like a hand of cards, the next one to open in front.
      const side = i % 2 ? 1 : -1, rank = Math.ceil(i / 2), depth = (DEPTH - 0.7 + rank * 0.34) / (DEPTH - 0.7);
      b.home.set((centre.x + side * rank * big * (wide ? 0.62 : 0.42)) * depth, (centre.y - rank * rank * big * 0.07) * depth, 0.7 - rank * 0.34);
      b.lean = -side * rank * 0.13; b.toScale = big * 0.94; b.radius = big * 1.1;
    });
    others.forEach((b, i) => {
      // Two loose groups either side of the chosen packs.
      const side = i % 2 ? 1 : -1, rank = Math.floor(i / 2), rows = Math.ceil(n / 2), col = rank % 2, row = Math.floor(rank / 2), deep = Math.ceil(rows / 2);
      // The upper row stays below the category name, so the name can be read.
      const y = deep > 1 ? 0.27 - row / (deep - 1) * 0.84 : rows > 1 ? (col ? -0.36 : 0.02) : -0.06;
      const x = (wide ? 0.56 + col * 0.3 : 0.62 + col * 0.2) + (front.length > 3 ? 0.1 : many ? 0.05 : 0), z = -1.1 - (b.seed % 1) * 1.5, depth = (DEPTH - z) / DEPTH;
      b.home.set((centre.x + side * hw * x) * depth, (centre.y + hh * (y + (deep > 1 && col ? -0.1 : 0))) * depth, z); b.lean = (b.seed % 1 - 0.5) * 0.5;
      b.toScale = big * clamp((n > 6 ? 0.47 : 0.55) * (wide ? 1 : 0.8), 0.2, 1) * depth; b.radius = b.toScale * 1.15;
    });
    this.drawTitle(false);
  }

  // ---- Pointer -----------------------------------------------------------------------------------------------------

  private aim(x: number, y: number) { this.ray.setFromCamera(new THREE.Vector2(x / this.view.w * 2 - 1, 1 - y / this.view.h * 2), this.camera); }
  private packAt(x: number, y: number): Body | null {
    this.aim(x, y); this.scene.updateMatrixWorld();
    const hit = this.ray.intersectObjects(this.bodies.map(b => b.front), false)[0];
    return hit ? this.bodies.find(b => b.front === hit.object) ?? null : null;
  }
  private packUv(x: number, y: number): { u: number; v: number } | null {
    if (!this.hero) return null;
    this.aim(x, y); this.hero.group.updateMatrixWorld();
    const inverse = this.hero.group.matrixWorld.clone().invert(), o = this.ray.ray.origin.clone().applyMatrix4(inverse), d = this.ray.ray.direction.clone().transformDirection(inverse), t = (0.12 - o.z) / d.z;
    return { u: (o.x + d.x * t) / PACK_W + 0.5, v: (o.y + d.y * t) / PACK_H + 0.5 };
  }
  down(x: number, y: number, id: number): boolean {
    const now = performance.now(), base = { id, x, y, at: now, sx: x, sy: y, st: now, moved: false, off: new THREE.Vector3(), u: 0, v: 0, torch: false, body: null };
    if (this.phase === 'sealed') { const uv = this.packUv(x, y); this.auto = 0; this.drag = { ...base, torch: true, u: uv?.u ?? 0, v: uv?.v ?? 0 }; return true; }
    if (this.phase === 'facedown' || this.phase === 'shown') { this.drag = base; return true; }
    if (this.phase !== 'browse') return false;
    const body = this.packAt(x, y); if (!body) return false;
    const at = this.toWorld(x, y, body.p.z); this.drag = { ...base, body, off: new THREE.Vector3(body.p.x - at.x, body.p.y - at.y, 0) };
    body.loose = 1; this.sound.brush(); return true;
  }
  move(x: number, y: number) {
    this.look.tx = (x / this.view.w - 0.5) * 2; this.look.ty = (y / this.view.h - 0.5) * 2;
    const d = this.drag; if (!d) return;
    const now = performance.now(), dt = Math.max(1, now - d.at) / 1000;
    if (Math.hypot(x - d.sx, y - d.sy) > 6) d.moved = true;
    if (d.body && d.moved) {
      const to = this.toWorld(x, y, d.body.p.z), nx = to.x + d.off.x, ny = to.y + d.off.y;
      d.body.v.lerp(new THREE.Vector3((nx - d.body.p.x) / dt, (ny - d.body.p.y) / dt, 0), 0.45); d.body.p.x = nx; d.body.p.y = ny;
    }
    if (this.phase === 'facedown' && Math.abs(x - d.sx) > this.view.w * 0.06) this.release();
    d.x = x; d.y = y; d.at = now;
  }
  up() {
    const d = this.drag; this.drag = null; if (!d) return;
    const tap = !d.moved && performance.now() - d.st < 450;
    if (d.body) {
      if (tap) { d.body.loose = 0; this.choose(d.body); return; }
      if (performance.now() - d.at > 90) d.body.v.multiplyScalar(0.1);
      d.body.v.clampLength(0, 26); d.body.spin.set(-d.body.v.y * 0.16, d.body.v.x * 0.24, -d.body.v.x * 0.09); d.body.loose = 1;
      if (d.body.v.length() > 4) this.sound.whoosh(0.35);
    } else if (this.phase === 'facedown' && tap) this.release();
  }

  // ---- The opening -------------------------------------------------------------------------------------------------

  private setPhase(phase: Phase) { this.phase = phase; this.on.phase(phase); }
  private tween(d: number, f: (k: number) => void, e = ease.inOut): Promise<void> {
    if (this.fast || d <= 0) { f(1); return Promise.resolve(); }
    return new Promise(done => { this.tweens.add({ t: 0, d, f, e, done }); });
  }
  private hold(d: number) { return this.tween(d, () => undefined, ease.linear); }
  /** Skipping jumps straight to the result, so the sounds on the way there stay quiet. */
  private cue(play: () => void) { if (!this.fast) play(); }
  /** Waits for the visitor. release() (or skip) lets the opening continue. */
  private wait(): Promise<void> { return this.fast ? Promise.resolve() : new Promise(done => { this.released = done; }); }
  release() { const go = this.released; this.released = null; go?.(); }
  skip() { this.fast = true; this.auto = 0; for (const t of this.tweens) { t.f(1); t.done(); } this.tweens.clear(); this.release(); }
  /** For the "open it for me" button and the keyboard: draws the torch across the pack. */
  melt() { if (this.phase === 'sealed') this.auto = 0.0001; }

  async loadCard(card: Card): Promise<{ front: HTMLImageElement; back: HTMLImageElement | null }> {
    const load = (id: string) => new Promise<HTMLImageElement>((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('The card picture did not load.')); i.src = `/api/packs/image/${id}`; });
    const [front, back] = await Promise.all([load(card.front), card.back ? load(card.back).catch(() => null) : null]);
    return { front, back };
  }
  private buildSlab(images: { front: HTMLImageElement; back: HTMLImageElement | null }) {
    this.clearSlab();
    const aspect = clamp(images.front.naturalHeight / Math.max(1, images.front.naturalWidth), 0.6, 2), width = Math.min(1.66, 2.7 / aspect), height = width * aspect;
    const texture = (source: TexImageSource) => { const t = new THREE.Texture(source as HTMLImageElement); t.anisotropy = 8; t.needsUpdate = true; return t; };
    const plain = document.createElement('canvas'); plain.width = plain.height = 4; const c = plain.getContext('2d')!; c.fillStyle = '#10233b'; c.fillRect(0, 0, 4, 4);
    const textures = [texture(images.front), texture(images.back ?? plain)];
    const face = (map: THREE.Texture) => new THREE.ShaderMaterial({ transparent: true, vertexShader: cardVertex, fragmentShader: cardFragment, uniforms: { uRamp: { value: vec3s(DARK) }, uMap: { value: map }, uHot: { value: 0 }, uHeat: { value: 0 }, uRim: { value: 0 }, uSweep: { value: 2 }, uAspect: { value: aspect }, uShow: { value: 1 } } });
    const front = face(textures[0]), back = face(textures[1]), plane = new THREE.PlaneGeometry(width, height), group = new THREE.Group();
    const a = new THREE.Mesh(plane, front), b = new THREE.Mesh(plane, back); a.position.z = 0.032; b.position.z = -0.032; b.rotation.y = Math.PI;
    const r = 0.07, w = width / 2 - 0.004, h = height / 2 - 0.004, shape = new THREE.Shape(); shape.moveTo(-w + r, -h); shape.lineTo(w - r, -h); shape.quadraticCurveTo(w, -h, w, -h + r); shape.lineTo(w, h - r); shape.quadraticCurveTo(w, h, w - r, h); shape.lineTo(-w + r, h); shape.quadraticCurveTo(-w, h, -w, h - r); shape.lineTo(-w, -h + r); shape.quadraticCurveTo(-w, -h, -w + r, -h);
    const edge = new THREE.MeshBasicMaterial({ color: '#b9cbe0', transparent: true, opacity: 1 }), body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false }), edge); body.position.z = -0.03;
    group.add(body, a, b); this.scene.add(group);
    this.slab = { group, front, back, edge, textures, height };
  }
  private clearSlab() { if (this.slab) this.drop(this.slab); this.slab = null; this.retired.forEach(slab => this.drop(slab)); }
  private drop(slab: Slab) {
    this.retired.delete(slab); this.scene.remove(slab.group); slab.group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    slab.textures.forEach(t => t.dispose()); slab.front.dispose(); slab.back.dispose(); slab.edge.dispose();
  }
  private fade(slab: Slab, show: number) { slab.front.uniforms.uShow.value = slab.back.uniforms.uShow.value = show; slab.edge.opacity = show; }
  /** The finished card slips away to the side while the next pack is on its way. */
  private retire() {
    const slab = this.slab; if (!slab) return; this.slab = null; this.retired.add(slab);
    const from = slab.group.position.clone(), size = slab.group.scale.x;
    void this.tween(this.calm ? 0.15 : 0.5, k => { if (!this.calm) { slab.group.position.set(from.x - k * k * 5, from.y + k * 1.2, from.z); slab.group.rotation.z = k * 0.5; slab.group.scale.setScalar(size * (1 - k * 0.45)); } this.fade(slab, 1 - k); }, ease.inOut).then(() => this.drop(slab));
  }
  /** Selling: the card glows, and what is left of it goes up in gold. */
  private async cashOut() {
    const slab = this.slab; this.setPhase('selling'); this.sound.sell(); if (!slab) return;
    if (!this.calm) { this.mood.shake = 0.25; this.burst(150, 3.2, 0.92); }
    await this.tween(this.calm ? 0.15 : 0.5, k => { slab.front.uniforms.uHot.value = k; this.fade(slab, 1 - Math.max(0, k - 0.45) / 0.55); }, ease.linear);
  }

  /** Plays one opening of a card that is already decided. During a run of several, the next pack drops straight in. */
  async open(card: Card, images: { front: HTMLImageElement; back: HTMLImageElement | null }, sold = false) {
    const hero = this.hero, following = this.phase === 'shown' || this.phase === 'tally'; if (!hero || (!following && this.phase !== 'browse')) return;
    const run = ++this.run, live = () => run === this.run && !this.disposed; this.settle(); this.fast = false; this.drag = null; this.cardArea = null;
    if (sold) { await this.cashOut(); if (!live()) return; this.clearSlab(); }
    this.solo = following;
    this.retire(); this.buildSlab(images); this.field.reset(); this.fieldMap.needsUpdate = true;
    const slab = this.slab!, target = TIER_HEAT[card.tier], pose = this.slabPose; Object.assign(pose, { x: 0, y: 0, turn: Math.PI, tilt: 0, lift: 0 });
    slab.group.visible = false;
    hero.skins.forEach(s => { s.uniforms.uHeatMap.value = this.fieldMap; s.uniforms.uMelt.value = 1; s.uniforms.uInner.value = 0; s.side = THREE.DoubleSide; s.needsUpdate = true; });

    // 1. The others leave, one after another, and yours lands alone in the dark.
    this.setPhase('clearing'); if (following) this.sound.whoosh(0.5); else this.sound.clear();
    const heat0 = this.mood.heat, rise0 = this.mood.rise;
    if (following) { hero.p.set(0, VIEW, 0); hero.rot.set(-0.6, -1.2, 0.25); hero.scale = 0.9; }
    else this.bodies.forEach((b, i) => { if (b === hero) return; const away = Math.sign(b.p.x - hero.p.x) || 1; void this.hold(this.calm ? 0 : 0.05 * i).then(() => { if (live()) { b.loose = 2; b.v.set(away * (15 + i), (b.p.y - hero.p.y) * 2.4 + 2.5, -3); b.spin.set(3 * away, 7 * away, -3 * away); } }); });
    const from = hero.p.clone(), scale = hero.scale, rot = hero.rot.clone(), size = Math.min(0.62 * VIEW / PACK_H, this.view.w * this.unit() * 0.68 / PACK_W);
    await this.tween(this.calm ? 0.3 : following ? 0.7 : 1.05, k => {
      if (!following) { this.mood.immersive = Math.min(1, k * 1.3); this.mood.show = 1 - Math.min(1, k * 2.2); }
      this.mood.heat = heat0 + (0.2 - heat0) * k; this.mood.rise = rise0 + (0.3 - rise0) * k;
      hero.p.set(from.x * (1 - k), from.y * (1 - k) + 0.12 * k, from.z + (0 - from.z) * k + (this.calm ? 0 : Math.sin(k * Math.PI) * 1.9)); hero.scale = scale + (size - scale) * k;
      hero.rot.set(rot.x * (1 - k), rot.y * (1 - k) + (this.calm || following ? 0 : k * Math.PI * 2), rot.z * (1 - k));
    }, ease.inOut);
    if (!live()) return;
    hero.rot.set(0, 0, 0); hero.v.set(0, 0, 0); hero.spin.set(0, 0, 0); this.cue(() => { this.sound.land(); if (!this.calm) this.mood.shake = 0.35; });
    slab.group.visible = true;

    // 2. The visitor melts it open.
    this.setPhase('sealed'); this.cue(() => this.sound.torch(true));
    await this.wait(); if (!live()) return;
    this.drag = null; // the stroke that melted the pack must not also turn the card
    this.setPhase('melting'); this.field.fire = 1; this.cue(() => { this.sound.catch(); if (!this.calm) this.mood.shake = 0.6; });
    await this.tween(this.calm ? 0.5 : 1.15, k => { this.mood.heat = 0.2 + k * 0.1; this.mood.rise = 0.3 + k * 0.12; }, ease.linear);
    if (!live()) return;
    this.sound.torch(false); hero.group.visible = false; this.field.fire = 0;

    // 3. The room warms up and stops at the card's rarity.
    this.setPhase('climbing');
    const steps = TIER_STEPS, last = steps.indexOf(target);
    for (let i = 0; i <= last; i++) {
      const h0 = this.mood.heat, r0 = this.mood.rise; this.on.tier(i);
      this.cue(() => { this.sound.step(i, i === last); if (!this.calm) this.burst(14 + i * 22, 1.2 + i * 0.7, steps[i]); });
      await this.tween(this.calm ? 0.2 : 0.42 + i * 0.1, k => { this.mood.heat = h0 + (steps[i] - h0) * k; this.mood.rise = r0 + (0.46 + i * 0.17 - r0) * k; slab.back.uniforms.uRim.value = 0.35 + 0.5 * k; }, ease.out);
      if (!live()) return;
      await this.hold(i === last ? 0.35 : 0.16 + i * 0.16); if (!live()) return;
    }

    // 4. It hangs there, face down, until it is turned.
    this.setPhase('facedown'); await this.wait(); if (!live()) return;
    this.setPhase('turning'); this.cue(() => this.sound.turn());
    slab.front.uniforms.uHot.value = 1; let hit = false;
    await this.tween(this.calm ? 0.25 : 0.85, k => {
      pose.turn = Math.PI * (1 - k); pose.lift = Math.sin(k * Math.PI) * 1.3;
      if (!hit && k > 0.5) { hit = true; this.sound.hit(card.tier); if (!this.calm) { this.mood.shake = 0.3 + last * 0.4; this.burst(60 + last * 190, 3.4 + last * 1.7, target); } }
    }, ease.inOut);
    if (!live()) return;
    this.setPhase('shown'); const r1 = this.mood.rise;
    await Promise.all([this.tween(this.calm ? 0.4 : 1.5, k => { slab.front.uniforms.uHot.value = 1 - k; }, ease.linear), this.tween(this.calm ? 0.2 : 0.9, k => { this.mood.rise = r1 * (1 - k * 0.22); }, ease.inOut)]);
  }

  /** Several packs were opened: the page lays the cards out itself, in front of a room as warm as the best of them. */
  tally(heat: number) {
    if (this.phase === 'tally') return;
    ++this.run; this.settle(); this.fast = false; this.drag = null; this.sound.torch(false);
    this.setPhase('tally'); this.on.tier(-1); this.retire(); if (this.hero) this.hero.group.visible = false;
    const h0 = this.mood.heat, r0 = this.mood.rise; void this.tween(this.calm ? 0.2 : 1.1, k => { this.mood.heat = h0 + (heat - h0) * k; this.mood.rise = r0 + (0.4 + heat * 0.35 - r0) * k; }, ease.out);
  }
  /** Lets everything that is still moving arrive at once. */
  private settle() { for (const t of [...this.tweens]) { t.f(1); t.done(); } this.tweens.clear(); this.released = null; this.auto = 0; }

  /** Puts the card away and brings the packs back. A sold card goes up in gold first. */
  async close(sold = false) {
    const mine = ++this.run; this.skipQuietly();
    if (sold) { await this.cashOut(); if (mine !== this.run || this.disposed) return; }
    const hero = this.hero, slab = this.slab;
    this.sound.torch(false); this.setPhase('browse'); this.on.tier(-1);
    if (hero) {
      hero.skins.forEach(s => { s.uniforms.uHeatMap.value = this.coldMap; s.uniforms.uMelt.value = 0; s.uniforms.uInner.value = 0; s.side = THREE.FrontSide; s.needsUpdate = true; });
      hero.group.visible = true; hero.p.set(hero.home.x, hero.home.y - VIEW * 0.9, 0); hero.v.set(0, 0, 0); hero.loose = 0; hero.rot.set(0.6, -0.8, 0); hero.scale = hero.toScale;
    }
    for (const b of this.bodies) if (b !== hero) { b.loose = 0; const side = Math.sign(b.home.x - (hero?.home.x ?? 0)) || 1; b.p.set(b.home.x + side * 7, b.home.y, b.home.z); b.v.set(0, 0, 0); b.spin.set(0, 0, 0); b.rot.set(0, side * 1.4, side * 0.4); }
    const m = { ...this.mood }, run = this.run;
    await this.tween(this.calm ? 0.2 : 0.6, k => {
      this.mood.immersive = m.immersive * (1 - k); this.mood.show = m.show + (1 - m.show) * k;
      if (slab && !sold && this.slab === slab) { slab.group.scale.setScalar(this.slabSize() * (1 - k * 0.6)); this.slabPose.y += k * 0.5; this.fade(slab, 1 - k); }
    }, ease.inOut);
    if (run === this.run) this.clearSlab();
  }
  private skipQuietly() { this.fast = false; this.tweens.clear(); this.released = null; this.auto = 0; this.field.reset(); this.fieldMap.needsUpdate = true; }

  private slabSize() { const slab = this.slab; if (!slab) return 1;
    const area = this.phase === 'shown' || this.phase === 'selling' ? this.cardArea : null, room = area ? area.height * this.unit() * 0.92 : VIEW, wide = (area?.width ?? this.view.w) * this.unit();
    return Math.min(0.62 * VIEW / slab.height, room / slab.height, wide * 0.72 / 1.66); }

  // ---- Sparks ------------------------------------------------------------------------------------------------------

  private ember(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number) {
    const e = this.embers, i = e.next; e.next = (i + 1) % EMBERS;
    const g = e.points.geometry; (g.attributes.position as THREE.BufferAttribute).setXYZ(i, x, y, z); (g.attributes.aSize as THREE.BufferAttribute).setX(i, size); (g.attributes.aLife as THREE.BufferAttribute).setX(i, 1);
    e.v.set([vx, vy, vz, 1 / life], i * 4);
  }
  private burst(count: number, speed: number, heat: number) {
    this.embers.points.material.uniforms.uTop.value = Math.max(0.3, heat);
    const { x, y } = this.slabPose;
    for (let i = 0; i < count; i++) { const a = Math.random() * Math.PI * 2, s = speed * (0.25 + Math.random()), h = (Math.random() - 0.5) * 3.4; this.ember(x + Math.cos(a) * 0.9, y + 0.1 + h * 0.8, 0.1, Math.cos(a) * s, Math.sin(a) * s * 0.8 + 1, Math.random() * 2.4, 0.045 + Math.random() ** 4 * 0.24, 0.8 + Math.random() * 1.9); }
  }

  // ---- Frame -------------------------------------------------------------------------------------------------------

  private fresh = 40;
  private away = false;
  private visibility = () => { if (!document.hidden && !this.disposed) { cancelAnimationFrame(this.frame); this.last = performance.now(); this.frame = requestAnimationFrame(this.tick); } };
  private tick = (now: number) => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.tick);
    const raw = (now - this.last) / 1000, dt = Math.min(0.05, raw); this.last = now;
    const visible = this.phase !== 'browse' || (this.stage.top < this.view.h + 80 && this.stage.top + this.stage.height > -160);
    // Scrolled past the stage only the light is left to see, so one last frame without packs stays up and nothing is drawn after it.
    if (visible || this.panes?.busy) this.fresh = 40; else if (this.fresh > 0) this.fresh--; else { if (this.glass && this.still.matches) this.panes?.panes(now, dt, 0, 0); return; }
    // If this device cannot keep up, draw fewer pixels rather than fewer frames.
    this.slow = raw > 0.026 && raw < 0.25 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow > 45 && this.view.dpr > 1) { this.view.dpr = Math.max(1, this.view.dpr * 0.75); this.slow = 0; this.applySize(); }
    this.time += dt; this.update(dt); this.draw(dt);
  };
  private update(dt: number) {
    for (const t of [...this.tweens]) { t.t += dt; const k = Math.min(1, t.t / t.d); t.f(t.e(k)); if (k >= 1) { this.tweens.delete(t); t.done(); } }
    const m = this.mood, near = 1 - Math.exp(-dt * 5);
    m.dark += (m.toDark - m.dark) * near; m.titleMix = Math.min(1, m.titleMix + dt * 1.5); m.shake = Math.max(0, m.shake - dt * 1.9);
    this.look.x += (this.look.tx - this.look.x) * near; this.look.y += (this.look.ty - this.look.y) * near;
    if (this.phase === 'browse') { const hot = this.pack ? priceHeat(this.pack.price) : 0.3; m.heat += (0.4 + hot * 0.4 - m.heat) * near * 0.5; m.rise += (1.16 + hot * 0.2 - m.rise) * near * 0.5; }
    this.movePacks(dt);
    if (this.phase === 'sealed' || this.phase === 'melting') this.meltStep(dt);
    this.moveSlab(dt); this.moveEmbers(dt);
  }
  private movePacks(dt: number) {
    const s = this.stage, k = this.unit(), c = this.toWorld(s.left + s.width / 2, s.top + s.height / 2), hw = s.width * k / 2, hh = s.height * k / 2, opening = this.phase !== 'browse';
    for (const b of [...this.leaving]) { b.gone += dt; b.p.addScaledVector(b.v, dt); b.rot.addScaledVector(b.spin, dt); b.scale *= Math.exp(-dt * 2.6); this.pose(b); if (b.gone > 0.75) { this.leaving.splice(this.leaving.indexOf(b), 1); this.remove(b); } }
    for (const b of this.bodies) {
      const held = this.drag?.body === b && this.drag.moved, hero = b === this.hero;
      if (opening && hero) { const l = this.phase === 'sealed' || this.phase === 'melting'; if (l) { b.rot.x += (this.look.y * 0.16 - b.rot.x) * 0.1; b.rot.y += (this.look.x * 0.26 - b.rot.y) * 0.1; } this.pose(b); continue; }
      if (!held) {
        if (b.loose < 2) {
          const pull = 1 - clamp(b.loose, 0, 1), t = this.time, drift = this.calm ? 0 : this.bodies.indexOf(b) < this.chosen ? 0.05 : 0.16;
          const hx = b.home.x + Math.sin(t * 0.42 + b.seed) * drift, hy = b.home.y + Math.cos(t * 0.53 + b.seed * 1.7) * drift;
          b.v.x += (hx - b.p.x) * 11 * pull * dt; b.v.y += (hy - b.p.y) * 11 * pull * dt; b.v.z += (b.home.z - b.p.z) * 14 * dt; b.v.multiplyScalar(Math.exp(-dt * (pull > 0.5 ? 4.6 : 1.5)));
          b.loose = Math.max(0, b.loose - dt * 0.42);
          // Thrown packs bounce off the edges of the stage.
          if (b.loose > 0.02 && !opening) {
            const rx = b.scale * 0.95, ry = b.scale * 1.4, depth = (DEPTH - b.p.z) / DEPTH;
            for (const [axis, mid, half, r] of [['x', c.x, hw, rx], ['y', c.y, hh, ry]] as const) { const lo = (mid - half) * depth + r, hi = (mid + half) * depth - r; if (hi > lo && (b.p[axis] < lo || b.p[axis] > hi)) { if ((b.p[axis] < lo) === (b.v[axis] < 0)) { if (Math.abs(b.v[axis]) > 3) this.sound.knock(Math.abs(b.v[axis])); b.v[axis] *= -0.66; b.spin.z += b.v[axis] * 0.12; } b.p[axis] = clamp(b.p[axis], lo, hi); } }
          }
        }
        b.p.addScaledVector(b.v, dt);
      }
      const front = this.bodies.indexOf(b) < this.chosen, ry = front ? this.look.x * 0.42 : Math.sin(this.time * 0.36 + b.seed) * 0.42, rx = front ? this.look.y * 0.22 : Math.cos(this.time * 0.31 + b.seed) * 0.16, back = Math.exp(-dt * (b.loose > 0.4 ? 0.7 : 3));
      b.spin.multiplyScalar(back); b.rot.addScaledVector(b.spin, dt);
      if (b.loose < 1.5) { const g = (1 - Math.exp(-dt * 3.2)) * (1 - clamp(b.loose * 1.4, 0, 1)); b.rot.y -= Math.round(b.rot.y / (Math.PI * 2)) * Math.PI * 2 * (g > 0.001 ? 1 : 0); b.rot.x -= Math.round(b.rot.x / (Math.PI * 2)) * Math.PI * 2 * (g > 0.001 ? 1 : 0); b.rot.x += (rx - b.rot.x) * g; b.rot.y += (ry - b.rot.y) * g; b.rot.z += (b.lean - b.rot.z) * g; }
      b.scale += (b.toScale * (held ? 1.06 : 1) - b.scale) * (1 - Math.exp(-dt * 6)); this.pose(b);
    }
    // Packs nudge each other apart when one is thrown into another.
    if (!opening) for (let i = 0; i < this.bodies.length; i++) for (let j = i + 1; j < this.bodies.length; j++) {
      const a = this.bodies[i], b = this.bodies[j]; if (a.loose < 0.1 && b.loose < 0.1) continue;
      const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, d = Math.hypot(dx, dy) || 1, gap = (a.radius + b.radius) * 0.8 - d;
      if (gap > 0) { const f = gap * 9 * dt; for (const [q, w] of [[a, -1], [b, 1]] as const) if (this.drag?.body !== q) { q.v.x += dx / d * f * w * 3; q.v.y += dy / d * f * w * 3; q.loose = Math.max(q.loose, 0.25); } }
    }
  }
  private pose(b: Body) { b.group.position.copy(b.p); b.group.rotation.set(b.rot.x, b.rot.y, b.rot.z); b.group.scale.setScalar(b.scale); b.group.visible = (this.phase === 'browse' && !this.away) || (this.phase === 'clearing' && (b === this.hero || !this.solo)) || (b === this.hero && (this.phase === 'sealed' || this.phase === 'melting')); }

  private meltStep(dt: number) {
    const f = this.field, d = this.drag; let active = 0;
    if (this.phase === 'sealed') {
      if (this.auto > 0) {
        // Three passes across the pack, top to bottom.
        const path = (t: number) => ({ u: 0.5 + 0.42 * Math.sin(t * Math.PI * 3 - Math.PI / 2), v: 0.86 - t * 0.72 }), a = path(this.auto), t = Math.min(1, this.auto + dt / 1.7), b = path(t);
        f.torch(a.u, a.v, b.u, b.v, dt); this.auto = t; active = 1; if (t >= 1) this.auto = 0.0001;
      } else if (d?.torch) {
        const uv = this.packUv(d.x, d.y);
        if (uv) { f.torch(d.u, d.v, uv.u, uv.v, dt); const inside = uv.u > -0.05 && uv.u < 1.05 && uv.v > -0.05 && uv.v < 1.05; active = inside ? 0.55 + Math.min(0.45, Math.hypot(uv.u - d.u, uv.v - d.v) * 8) : 0; d.u = uv.u; d.v = uv.v; }
      }
    }
    f.step(dt); this.fieldMap.needsUpdate = true; this.sound.torchLevel(active, f.melted); this.on.melted(Math.min(1, f.melted / CATCH_AT));
    const hero = this.hero!; hero.skins.forEach(s => { s.uniforms.uInner.value = Math.min(1, 0.25 + f.melted * 2); });
    if (this.slab) this.slab.back.uniforms.uRim.value = Math.min(0.5, f.melted * 2);
    if (!this.calm) {
      this.embers.points.material.uniforms.uTop.value = 1;
      const n = this.phase === 'melting' ? 14 : active ? 3 : f.melted > 0.01 ? 1 : 0;
      for (let i = 0; i < n; i++) { const e = f.edge(); if (!e) break; const p = new THREE.Vector3((e.u - 0.5) * PACK_W, (e.v - 0.5) * PACK_H, 0.18).applyMatrix4(hero.group.matrixWorld); this.ember(p.x, p.y, p.z, (Math.random() - 0.5) * 2.2, 0.6 + Math.random() * 2.6, Math.random() * 1.6, 0.035 + Math.random() ** 4 * 0.15, 0.5 + Math.random() * 1.4); }
    }
    if (this.phase === 'sealed' && f.melted >= CATCH_AT) this.release();
  }
  private moveSlab(dt: number) {
    const slab = this.slab, p = this.slabPose, h = this.halo; h.visible = !!slab && this.phase !== 'clearing' && this.phase !== 'browse';
    if (!slab) return;
    const inside = this.phase === 'sealed' || this.phase === 'melting' || this.phase === 'clearing', size = inside ? (this.hero?.scale ?? 1) : this.slabSize();
    if (this.phase !== 'browse') { const now = slab.group.scale.x || size; slab.group.scale.setScalar(now + (size - now) * (inside ? 1 : 1 - Math.exp(-dt * 6))); }
    if ((this.phase === 'shown' || this.phase === 'selling') && this.cardArea) {
      const a = this.cardArea, to = this.toWorld(a.left + a.width / 2, a.top + a.height / 2), g = this.calm ? 1 : 1 - Math.exp(-dt * 5);
      p.x += (to.x - p.x) * g; p.y += (to.y - 0.12 - p.y) * g;
    }
    const float = this.calm || inside ? 0 : Math.sin(this.time * 1.1) * 0.07, lean = inside ? 0.6 : 1;
    slab.group.position.set(p.x, p.y + 0.12 + float, p.lift + (inside ? 0 : 0.05));
    slab.group.rotation.set(this.look.y * 0.22 * lean, p.turn + this.look.x * 0.36 * lean, 0);
    const sweep = this.sweep() * 1.25; for (const s of [slab.front, slab.back]) { s.uniforms.uSweep.value = sweep; s.uniforms.uHeat.value = this.mood.heat; }
    slab.front.uniforms.uRim.value = 0.5 * slab.front.uniforms.uHot.value;
    h.position.x = p.x; h.position.y = p.y + 0.12; h.scale.set(9, 10, 1);
    const power = this.phase === 'sealed' ? this.field.melted * 1.5 : this.phase === 'melting' ? 0.6 : 0.3 + this.mood.heat * 0.3;
    h.material.uniforms.uHeat.value = this.phase === 'sealed' || this.phase === 'melting' ? 0.86 : this.mood.heat; h.material.uniforms.uPower.value += (power - h.material.uniforms.uPower.value) * (1 - Math.exp(-dt * 7));
  }
  private moveEmbers(dt: number) {
    const e = this.embers, g = e.points.geometry, pos = g.attributes.position as THREE.BufferAttribute, life = g.attributes.aLife as THREE.BufferAttribute; let any = false;
    for (let i = 0; i < EMBERS; i++) {
      const l = life.getX(i); if (l <= 0) continue; any = true;
      const o = i * 4, drag = Math.exp(-dt * 1.5), x = pos.getX(i), y = pos.getY(i);
      e.v[o] = e.v[o] * drag + Math.sin(y * 2.1 + this.time * 2 + i) * dt * 1.5; e.v[o + 1] = e.v[o + 1] * drag + dt * 1.1; e.v[o + 2] *= drag;
      pos.setXYZ(i, x + e.v[o] * dt, y + e.v[o + 1] * dt, pos.getZ(i) + e.v[o + 2] * dt); life.setX(i, Math.max(0, l - dt * e.v[o + 3]));
    }
    e.points.visible = any; if (any) { pos.needsUpdate = life.needsUpdate = true; g.attributes.aSize.needsUpdate = true; }
  }
  /** One light for the whole page: it slides across packs, lettering and card together, and leans towards the pointer. */
  private sweep() { return this.calm ? -0.12 : Math.sin(this.time * 0.42) * 0.62 + this.look.x * 0.3; }

  private draw(dt = 1 / 60) {
    const u = this.backdrop.uniforms, m = this.mood, { w, h } = this.view, s = this.stage, i = m.immersive, dark = Math.max(m.dark, i), mix = (a: number, b: number) => a + (b - a) * i;
    (u.uRamp.value as THREE.Vector3[]).forEach((v, n) => v.set(...LIGHT[n]).lerp(new THREE.Vector3(...DARK[n]), dark));
    u.uPage.value.set(...PAGES.light).lerp(new THREE.Vector3(...PAGES.dark), dark); u.uInk.value.set(0.09, 0.172, 0.275).lerp(new THREE.Vector3(0.9, 0.94, 0.99), dark);
    u.uTime.value = this.calm ? 0 : this.time; u.uHeat.value = m.heat; u.uRise.value = m.rise; u.uGlow.value = m.glow; u.uTitleMix.value = m.titleMix; u.uTitleShow.value = m.show; u.uSweep.value = this.sweep(); u.uClock.value = this.calm ? 40 : performance.now() / 1000 % 3600; u.uDark.value = dark; u.uShow.value = i;
    u.uStage.value.set(mix(s.left + s.width / 2, w / 2), -h * 0.06, w * 1.24, h * 0.9); u.uTitle.value.set(s.left + s.width / 2, h - (s.top + s.height * 0.24), s.width, Math.min(s.height * 0.62, s.width * 0.3));
    const ambient = 0.1 + (1 - dark) * 0.16, sweep = this.sweep();
    for (const b of [...this.bodies, ...this.leaving]) for (const skin of b.skins) { skin.uniforms.uSweep.value = sweep * 0.9; skin.uniforms.uAmbient.value = ambient; skin.uniforms.uTime.value = this.time; }
    const shake = m.shake * m.shake * 0.16; this.camera.position.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, DEPTH);
    this.renderer.clear(); this.renderer.render(this.backScene, this.backCamera); this.renderer.clearDepth(); this.renderer.render(this.scene, this.camera);
    const live = !!this.glass && this.still.matches;
    if (live) {
      this.glass!.resize(w, h, this.view.dpr, 1, false); this.glass!.capture(); this.glass!.soften();
      this.glass!.panes(this.panes!.panes(performance.now(), dt, 0, 0, Math.max(0, 1 - i * 1.6)), u.uClock.value, dark); this.renderer.resetState();
    }
    if (live !== this.drawn || !this.told) { this.drawn = live; this.told = true; setGlass(wantsSolid() ? 'solid' : live ? 'live' : 'css'); }
  }
  private told = false;
  /** Draws one frame immediately. Used by checks that run without a visible window. */
  advance(seconds: number) { for (let t = 0; t < seconds; t += 1 / 60) { this.time += 1 / 60; this.update(1 / 60); } this.draw(); }

  dispose() {
    this.disposed = true; cancelAnimationFrame(this.frame); document.removeEventListener('visibilitychange', this.visibility); ++this.run; this.tweens.clear();
    this.clearSlab(); const all = [...this.bodies, ...this.leaving]; this.bodies = []; this.leaving = []; all.forEach(b => this.remove(b)); this.shape.dispose(); this.fieldMap.dispose(); this.coldMap.dispose(); this.backdrop.dispose(); this.embers.points.geometry.dispose(); this.embers.points.material.dispose(); this.halo.geometry.dispose(); this.halo.material.dispose();
    this.panes?.dispose(); this.glass?.dispose(); this.panes = this.glass = null; setGlass(wantsSolid() ? 'solid' : 'css');
    this.renderer.dispose(); this.renderer.forceContextLoss(); // browsers allow only a few 3D canvases at a time
  }
}
