// Everything that moves on the Packs page: the backdrop, the floating packs and the opening. One canvas behind the page.
// The result of an opening is decided before it starts and handed in; nothing here can influence which card comes out.
import * as THREE from 'three';
import type { BattlePack as PackFace } from '../../../battles/src/engine';
import type { Card } from '../../../packs/src/types';
import { GLOW_GLSL } from '../glow-shader';
import { GlassField, setGlass, wantsSolid } from '../glass/field';
import { GlassLayer, warmGlass, type Warming } from '../glass/layer';
import { LIGHT_GLSL, POSES } from '../glass/light';
import { Arena, type Hands } from './arena';
import { cardBack } from './art';
import { clamp, DEPTH, ease, INSIDE, FOV, NO_PICTURE, PACK_H, PACK_W, vec3s, VIEW, type Body, type Face, type Phase, type Rect, type Slab } from './common';
import { DARK, FORGE_GLSL, pageOf, priceHeat, RAMP_GLSL, rampOf, TIER_HEAT } from './heat';
import type { Look } from '../look';
import { HeatField, CATCH_AT, GRID_H, GRID_W, stroke } from './heat-field';
import { metalFragment, metalVertex } from './metal';
import { loadPack, plain, Press, type Pressed } from './relief';
import type { PackSound } from './sound';

export type { Phase, Rect } from './common';
type Drag = { body: Body | null; id: number; x: number; y: number; at: number; sx: number; sy: number; st: number; moved: boolean; off: THREE.Vector3; u: number; v: number; torch: boolean; twice: boolean };

const TIER_STEPS = Object.values(TIER_HEAT);
/** Packs on the stage, all of the chosen kind, and how many of them can stand together in front when several are bought. */
const FLOATING = { wide: 9, narrow: 7 }, FAN = 5;
/** How fast the packs circle the stage, in world units a second. */
const PACE = 0.5;
const wrap = (v: number) => v - Math.round(v);

function pillow(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(PACK_W, PACK_H, 36, 54), pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (PACK_W / 2), y = pos.getY(i) / (PACK_H / 2), ay = Math.abs(y);
    const crimp = clamp((0.868 - ay) / 0.12, 0, 1), body = Math.pow(1 - Math.abs(x) ** 3.2, 0.62) * Math.pow(1 - ay ** 5, 0.8);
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
uniform vec2 uView; uniform float uDpr, uTime, uHeat, uRise, uGlow, uClock, uDark, uShow;
uniform vec4 uStage, uPose; uniform vec3 uPage;
${LIGHT_GLSL}${GLOW_GLSL}
void main(){
  vec2 p=gl_FragCoord.xy/uDpr;
  vec4 light=glow(p,vec4(uStage.xy,uStage.z*.5,uStage.w*uRise),uHeat,uTime);
  vec3 page=labToRgb(mix(uPage,light.rgb,light.a*uGlow));
  // While browsing it is the same silk as on every other page, warmer for dearer packs. An opening turns it into the glow.
  if(uShow<1.){ vec2 s=silk(p,uView,uPose,clamp(uHeat*1.6-.3,.35,1.),uClock); s.x*=quiet(p.x,uView,uDark); page=mix(toScreen(lit(labToLinear(uPage),s,uDark)),page,uShow); }
  gl_FragColor=vec4(dither(page,gl_FragCoord.xy,uTime),1.);
}`;

const cardVertex = `varying vec2 vUv; varying vec3 vN; varying vec3 vP; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;
const cardFragment = `
precision highp float; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
uniform sampler2D uMap; uniform float uHot, uHeat, uRim, uSweep, uAspect, uShow; ${RAMP_GLSL}${FORGE_GLSL}
void main(){
  vec2 c=(vUv-.5)*vec2(1.,uAspect); float r=.045; vec2 b=abs(c)-vec2(.5,.5*uAspect)+r;
  float d=length(max(b,0.))+min(max(b.x,b.y),0.)-r, a=1.-smoothstep(-fwidth(d),0.,d); if(a<.01) discard;
  vec3 col=texture2D(uMap,vUv).rgb; float luma=dot(col,vec3(.3,.59,.11));
  // The card comes out of the fire glowing: its own light and dark read as heat. It cools from the edges inwards into the real picture.
  float cool=uHot*1.75-(1.-length(c)*1.25)*-.35-fbm(vUv*vec2(7.,11.))*.55;
  float k=smoothstep(.05,.42,cool);
  vec3 thermal=pow(1.-exp(-forge(clamp(luma*luma*.62+luma*.18+uHot*.20,0.,1.))*1.28),vec3(1./2.2));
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

// The soft shade a pack throws on a white page. Dark pages have no use for it.
const shadeFragment = `precision highp float; varying vec2 vUv; uniform float uPower; void main(){ vec2 q=abs((vUv-.5)*vec2(4.,5.))-vec2(.62,1.12); float d=length(max(q,0.))+min(max(q.x,q.y),0.); gl_FragColor=vec4(.02,.17,.40,uPower*pow(clamp(1.-d/.86,0.,1.),2.2)); }`;
// Behind the card: slow rays of light, up to three rings running outwards, and one soft flash. Rarer cards get more of each.
const auraFragment = `precision highp float; varying vec2 vUv; uniform float uHeat, uRays, uSpin, uFlash; uniform vec3 uRings; ${RAMP_GLSL}
float ring(float r,float k){ float w=.05+k*.5, d=(r-.5-k*8.)/w; return exp(-d*d)*(1.-k)*(1.-k)*step(k,.999); }
void main(){
  vec2 p=(vUv-.5)*20.; float r=length(p); vec2 d=p/max(r,.001), s=vec2(cos(uSpin),sin(uSpin)), t=vec2(s.x,-s.y);
  float a=noise(vec2(d.x*s.x-d.y*s.y,d.x*s.y+d.y*s.x)*2.6+9.), b=noise(vec2(d.x*t.x-d.y*t.y,d.x*t.y+d.y*t.x)*6.5+31.);
  float rays=pow(smoothstep(.28,.95,a*.62+b*.5),1.7)*exp(-r*.3)*smoothstep(.2,1.5,r)*uRays;
  float rings=ring(r,uRings.x)+ring(r,uRings.y)+ring(r,uRings.z), flash=exp(-r*r*.055)*uFlash, edge=1.-smoothstep(7.,10.,r);
  vec3 c=ramp(uHeat); vec3 col=c*rays*1.15+mix(c,vec3(1.),.35)*rings*.75+mix(c,vec3(1.),.5)*flash*.8;
  gl_FragColor=vec4(col*edge+(hash(gl_FragCoord.xy)-.5)/255.,1.);
}`;
/** What each rarity adds to the moment a card turns over. `beat`: seconds between heartbeats while it waits face down. */
const SHOW: Record<Card['tier'], { rays: number; rings: number[]; rain: number; push: number; beat: number; breath: number }> = {
  common: { rays: 0.28, rings: [0], rain: 0, push: 0, beat: 1.9, breath: 0 },
  uncommon: { rays: 0.5, rings: [0, 0.3], rain: 0.9, push: 0, beat: 1.4, breath: 0 },
  rare: { rays: 0.85, rings: [0, 0.34], rain: 2.6, push: 0.7, beat: 1.05, breath: 0.3 },
  // The rings land on the three chords of the fanfare, and the gold starts to fall with the last one.
  epic: { rays: 1.15, rings: [0, 0.5, 1], rain: 6, push: 1.3, beat: 0.76, breath: 0.55 },
};
const EMBERS = 1200;

const FLIPPED: ImageBitmapOptions = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
let turning: Promise<boolean> | null = null;
/** Whether this browser turns a picture upside down while it unpacks it, the way the graphics card wants it. Older ones ignore that, so it is tried once on two pixels. */
const turns = () => turning ??= (async () => {
  if (typeof createImageBitmap !== 'function') return false; const page = document.createElement('canvas'); page.width = 1; page.height = 2; const ctx = page.getContext('2d', { willReadFrequently: true })!; ctx.fillStyle = '#f00'; ctx.fillRect(0, 0, 1, 1); ctx.fillStyle = '#00f'; ctx.fillRect(0, 1, 1, 1);
  const file = await new Promise<Blob | null>(done => page.toBlob(done)); const bitmap = await createImageBitmap(file!, FLIPPED); ctx.drawImage(bitmap, 0, 0); bitmap.close(); return ctx.getImageData(0, 0, 1, 1).data[2]! > 128;
})().catch(() => false);

export class PackScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 80);
  private backScene = new THREE.Scene();
  private backCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private backdrop: THREE.ShaderMaterial;
  private press: Press; private owned = new Set<Pressed>();
  private shape = pillow(); private flat = new THREE.PlaneGeometry(4, 5);
  private shadeSkin = new THREE.ShaderMaterial({ blending: THREE.CustomBlending, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: shadeFragment, uniforms: { uPower: { value: 0 } } });
  private bodies: Body[] = [];
  /** Packs that made way for another price and are on their way out. */
  private leaving: Body[] = [];
  private pack: PackFace | null = null; private wanted: { pack: PackFace; count: number } | null = null;
  /** How many packs stand in front, ready to be opened. The first of `bodies` is always the next one. */
  private chosen = 1;
  /** One pack was picked by hand and stands in front. Until then they all circle the stage as equals. */
  private picked = false; private front: Body[] = [];
  /** The packs that circle the stage, in order, and the same packs from the furthest to the nearest. */
  private orbit: Body[] = []; private pile: Body[] = [];
  private track = { x: 0, y: 0, r: 1, line: 0, squeeze: 1, size: 0.5 }; private flow = 0; private pace = 1;
  private hover: Body | null = null; private mouse: { x: number; y: number } | null = null;
  /** True from the second pack of a run on, when there is nothing else left on the stage. */
  private solo = false;
  private get hero(): Body | null { return this.bodies[0] ?? null; }
  private field = new HeatField();
  private fieldMap: THREE.DataTexture;
  private coldMap: THREE.DataTexture;
  private slab: Slab | null = null;
  private retired = new Set<Slab>();
  private halo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private embers: { points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>; v: Float32Array; lift: Float32Array; next: number };
  private aura: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private show = { tier: 'common' as Card['tier'], rays: 0, toRays: 0, flash: 0, tremble: 0, push: 0, toPush: 0, beat: 0, kick: 0, rain: 0, drops: 0, ring: 0 };
  private ray = new THREE.Raycaster();
  private view = { w: 1, h: 1, dpr: 1 };
  private stage: Rect = { left: 0, top: 0, width: 1, height: 1 };
  private frame = 0; private last = 0; private time = 0; private slow = 0; private disposed = false;
  private look = { x: 0, y: 0, tx: 0, ty: 0 };
  private mood = { dark: 1, toDark: 1, ember: 0, toEmber: 0, heat: 0.8, rise: 0.4, glow: 1, immersive: 0, shake: 0 };
  private drag: Drag | null = null; private tapped: { x: number; y: number; at: number } | null = null;
  private tweens = new Set<{ t: number; d: number; f: (k: number) => void; e: (t: number) => number; done: () => void }>();
  private fast = false; private run = 0; private released: (() => void) | null = null; private auto = 0;
  /** Free space for the finished card, in page pixels. The page measures it once the details are on screen. */
  cardArea: Rect | null = null;
  private slabPose = { x: 0, y: 0, turn: 0, tilt: 0, lift: 0 };
  phase: Phase = 'browse';
  /** Set while the page shows battles instead of single packs. */
  arena: Arena | null = null;
  /** Glass panes in front of the packs, drawn here so they bend what floats behind them. Only while the page itself does not scroll. */
  /** The glass while the graphics card still prepares it. The packs do not wait for it. */
  private ready = false; private metalReady: Promise<void>; private samples: THREE.Material[];
  private warm: Warming | null = null; private host: HTMLElement | null = null;
  private glass: GlassLayer | null = null; private panes: GlassField | null = null; private drawn = false; private covered = 0; private cover = 0; private still = matchMedia('(min-width:1051px) and (min-height:650px)');

  constructor(canvas: HTMLCanvasElement, private on: { phase: (phase: Phase) => void; tier: (index: number) => void; melted: (share: number) => void; open: () => void; hover?: (over: boolean) => void }, private sound: PackSound, private calm: boolean) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.autoClear = false; this.renderer.debug.checkShaderErrors = import.meta.env.DEV; this.press = new Press(this.renderer);
    this.camera.position.z = DEPTH;
    const map = (bytes: Uint8Array, w: number, h: number) => { const t = new THREE.DataTexture(bytes, w, h); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
    this.fieldMap = map(this.field.bytes, GRID_W, GRID_H); this.coldMap = map(new Uint8Array(4), 1, 1);
    this.backdrop = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: backdropFragment, uniforms: {
      uRamp: { value: vec3s(DARK) }, uView: { value: new THREE.Vector2() }, uDpr: { value: 1 }, uTime: { value: 0 }, uHeat: { value: 0 }, uRise: { value: 0 }, uGlow: { value: 1 }, uClock: { value: 0 }, uDark: { value: 1 }, uEmber: { value: 0 }, uShow: { value: 0 }, uPose: { value: new THREE.Vector4(...POSES.packs) },
      uStage: { value: new THREE.Vector4() }, uPage: { value: new THREE.Vector3() } } });
    this.backScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.backdrop));
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: haloFragment, uniforms: { uRamp: { value: vec3s(DARK) }, uHeat: { value: 0.2 }, uPower: { value: 0 } } }));
    this.halo.position.z = -0.8; this.scene.add(this.halo);
    this.aura = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: auraFragment, uniforms: { uRamp: { value: vec3s(DARK) }, uHeat: { value: 0.3 }, uRays: { value: 0 }, uSpin: { value: 0 }, uFlash: { value: 0 }, uRings: { value: new THREE.Vector3(1, 1, 1) } } }));
    this.aura.position.z = -1; this.aura.renderOrder = -1; this.aura.visible = false; this.scene.add(this.aura);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(EMBERS * 3), 3)); g.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(EMBERS), 1)); g.setAttribute('aLife', new THREE.BufferAttribute(new Float32Array(EMBERS), 1));
    const points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: emberVertex, fragmentShader: emberFragment, uniforms: { uRamp: { value: vec3s(DARK) }, uPx: { value: 1 }, uTop: { value: 1 } } }));
    points.frustumCulled = false; this.scene.add(points);
    this.embers = { points, v: new Float32Array(EMBERS * 4), lift: new Float32Array(EMBERS), next: 0 };
    const app = canvas.closest<HTMLElement>('.g-app');
    if (app && !wantsSolid()) this.host = app;
    this.resize();
    // A graphics card needs a moment to prepare the light and the metal. It does that on its own, so the page never stands still for it.
    // These samples are never shown. They only keep the finished programs for all the packs and cards that follow.
    const group = (...skins: THREE.Material[]) => new THREE.Group().add(...skins.map(m => new THREE.Mesh(this.flat, m))), [metal, open, card, rim] = this.samples = [this.metal(null, null, 0), this.metal(null, null, 0), this.face(null, 1.6), this.rim()];
    open!.side = THREE.DoubleSide; // An open pack shows its inside too, which the graphics card sees as another metal.
    this.metalReady = Promise.all([this.renderer.compileAsync(group(metal!, this.shadeSkin), this.camera, this.scene), this.press.prepare()]).then(() => { this.renderer.compile(group(open!, card!, rim!), this.camera, this.scene); }).catch(() => {});
    void Promise.all([this.renderer.compileAsync(this.backScene, this.backCamera), this.renderer.compileAsync(this.scene, this.camera)]).then(() => { this.ready = true; this.fresh = 120; }, () => { this.ready = true; });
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
    if (!resized) this.arena?.shift(dx, dy);
    if (!resized && this.phase === 'browse') for (const b of this.bodies) { const depth = (DEPTH - b.p.z) / DEPTH; b.p.x += dx * depth; b.p.y += dy * depth; }
  }
  /** Clears the stage for a battle. The packs that were floating here fly off. */
  enterArena(): Arena {
    if (this.arena) return this.arena;
    ++this.run; this.settle(); this.drag = null; this.hover = null; this.on.hover?.(false); this.picked = false; this.front = []; this.orbit = [];
    const old = this.bodies; this.bodies = []; old.forEach(b => this.leave(b)); this.pack = null; this.wanted = null;
    this.arena = new Arena(this.hands()); this.setPhase('lobby'); return this.arena;
  }
  leaveArena() { if (!this.arena) return; ++this.run; this.settle(); this.fast = false; this.quiet(); this.arena.dispose(); this.arena = null; this.mood.immersive = 0; this.setPhase('browse'); }
  /** What the arena may use of this scene. */
  private hands(): Hands {
    const me = this;
    return {
      calm: this.calm, sound: this.sound, scene: this.scene, backScene: this.backScene, mood: this.mood, look: this.look,
      get view() { return me.view; }, get time() { return me.time; }, get fast() { return me.fast; }, set fast(on) { me.fast = on; },
      toWorld: (x, y) => this.toWorld(x, y), unit: () => this.unit(), sweep: () => this.sweep(), phase: phase => this.setPhase(phase),
      press: pack => this.pressed(pack), body: (pack, art) => this.create(pack, art, 0), removeBody: b => this.remove(b), slab: images => this.makeSlab(images), dropSlab: slab => this.drop(slab), fade: (slab, show) => this.fade(slab, show),
      tween: (d, f, e) => this.tween(d, f, e), halo: () => { const h = new THREE.Mesh(this.halo.geometry, this.halo.material.clone()); this.scene.add(h); return h; },
      burst: (x, y, count, speed, heat) => { this.slabPose.x = x; this.slabPose.y = y; this.burst(count, speed, heat); }, ember: (...a) => this.ember(...a),
      shine: (x, y, tier, rays, rain) => { Object.assign(this.slabPose, { x, y }); this.show.tier = tier; this.show.toRays = rays; this.show.rain = rain; this.show.flash = Math.max(this.show.flash, rays * 0.6); if (rays) this.ripple(); }, quiet: () => this.quiet(),
    };
  }
  /** A picture of this pack as it stands on the stage, for places that show dozens of them at once. */
  portrait(pack: PackFace): Promise<string> {
    let job = this.portraits.get(pack.code); if (!job) { job = this.takePortrait(pack); this.portraits.set(pack.code, job); job.then(url => { if (!url) this.portraits.delete(pack.code); }, () => this.portraits.delete(pack.code)); } return job;
  }
  /** Everything a room needs of this pack, made while people are still coming in. Nothing has to be made once the count is running. */
  async prepare(pack: PackFace) {
    await this.portrait(pack).catch(() => ''); if (this.disposed || this.spare?.code === pack.code) return;
    const art = await this.pressed(pack); if (art) this.keep(pack.code, art);
  }
  /** A pack that was pressed ahead of time, for the next one who asks for it. */
  private spare: { code: string; art: Pressed } | null = null;
  private keep(code: string, art: Pressed) { this.spare?.art.dispose(); this.spare = { code, art }; }
  private async pressed(pack: Face): Promise<Pressed | null> {
    const plate = await loadPack(pack); if (this.disposed) return null;
    if (this.spare?.code === pack.code) { const { art } = this.spare; this.spare = null; return art; } return this.press.press(pack, plate, 768);
  }
  private async takePortrait(pack: PackFace): Promise<string> {
    await this.metalReady; const art = await this.pressed(pack); if (!art) return '';
    const r = this.renderer, w = 384, h = w * 1.5, skin = this.metal(art.front, pack, 0), body = new THREE.Mesh(this.shape, skin), room = new THREE.Scene(), eye = new THREE.PerspectiveCamera(20, w / h, 0.1, 40), to = new THREE.WebGLRenderTarget(w, h, { samples: 4 });
    body.rotation.set(-0.05, -0.16, 0); room.add(body); eye.position.z = PACK_H * 1.04 / 2 / Math.tan(Math.PI / 18); skin.uniforms.uAmbient.value = 0.2; skin.uniforms.uSweep.value = 0.1;
    r.setRenderTarget(to); const made = r.compileAsync(room, eye); r.setRenderTarget(null); await made.catch(() => undefined); if (this.disposed) return '';
    const clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha(), bytes = new Uint8Array(w * h * 4); r.setClearColor(0, 0); r.setRenderTarget(to); r.clear(); r.render(room, eye); r.setRenderTarget(null); r.setClearColor(clear, alpha);
    await r.readRenderTargetPixelsAsync(to, 0, 0, w, h, bytes).catch(() => undefined); to.dispose(); skin.dispose(); if (this.disposed) { art.dispose(); return ''; } this.keep(pack.code, art); this.fresh = 60;
    const page = document.createElement('canvas'); page.width = w; page.height = h; const ctx = page.getContext('2d')!, image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) image.data.set(bytes.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    ctx.putImageData(image, 0, 0);
    return new Promise(done => page.toBlob(blob => { if (!blob) { done(''); return; } const read = new FileReader(); read.onload = () => done(String(read.result)); read.onerror = () => done(''); read.readAsDataURL(blob); }, 'image/webp', 0.9));
  }
  private portraits = new Map<string, Promise<string>>();
  /** Something lies over the page while the packs keep floating, so the page's own glass goes away. */
  setCover(on: boolean) { this.covered = on ? 1 : 0; this.fresh = 60; }
  setTheme(look: Look, now = false) { this.fresh = 120; const m = this.mood; m.toDark = look === 'light' ? 0 : 1; m.toEmber = look === 'ember' ? 1 : 0; if (now) { m.dark = m.toDark; m.ember = m.toEmber; } }
  /** Fills the stage with packs of one kind; `count` of them stand in front, ready to be opened. `present`: even if it is only one. */
  async setPack(pack: PackFace, count: number, present = false) {
    this.wanted = { pack, count };
    const [plate] = await Promise.all([loadPack(pack), this.metalReady]);
    const late = () => this.disposed || !!this.arena || this.wanted?.pack !== pack || this.wanted.count !== count; if (late()) return;
    if (this.pack?.code !== pack.code) {
      // Pressing is heavy work for a slow phone, so the page gets a turn between the back and the front.
      if (this.press.pressBack(pack)) { await new Promise(next => setTimeout(next, 30)); if (late()) return; }
      this.drag = null; this.picked = false; this.orbit = []; this.bodies.forEach(b => this.leave(b));
      const art = this.press.press(pack, plate, this.view.w < 760 ? 896 : 1152); this.owned.add(art);
      this.bodies = Array.from({ length: this.view.w < 760 ? FLOATING.narrow : FLOATING.wide }, (_, i) => this.create(pack, art, i));
      if (this.pack) this.sound.whoosh(0.25);
      this.pack = pack;
    }
    if (present) this.picked = true; this.chosen = clamp(count, 1, Math.min(FAN, this.bodies.length)); this.layout();
  }
  /** Brings a pack to the front; the one that was there takes its place in the circle. */
  private choose(body: Body) {
    const old = this.front[0]; if (old === body) return;
    const at = this.bodies.indexOf(body), place = this.orbit.indexOf(body); [this.bodies[0], this.bodies[at]] = [body, this.bodies[0]]; this.picked = true;
    if (old && place >= 0) {
      this.orbit[place] = old; old.slot = body.slot;
      // They change places around each other, not through each other.
      const dx = old.p.x - body.p.x, dy = old.p.y - body.p.y, d = Math.hypot(dx, dy) || 1, turn = this.calm ? 0 : 5.5 * (dx * (body.p.y - this.track.y) > 0 ? -1 : 1);
      body.v.x -= dy / d * turn; body.v.y += dx / d * turn; old.v.x += dy / d * turn; old.v.y -= dx / d * turn;
    }
    this.layout();
  }
  private leave(body: Body) {
    if (this.calm) { this.remove(body); return; }
    const side = Math.sign(body.p.x - (this.hero?.p.x ?? 0)) || (body.seed % 1 > 0.5 ? 1 : -1);
    body.loose = 2; body.gone = 0.0001; body.v.set(side * (7 + body.seed % 5), 5 + body.seed % 4, -9); body.spin.set(-3, side * 6, side * 2); this.leaving.push(body);
  }

  private metal(side: Pressed['front'] | null, pack: Face | null, mirror: number) {
    return new THREE.ShaderMaterial({ side: THREE.FrontSide, alphaToCoverage: true, vertexShader: metalVertex, fragmentShader: metalFragment, uniforms: {
      uRamp: { value: vec3s(DARK) }, uSlopes: { value: side?.slopes ?? null }, uParts: { value: side?.parts ?? null }, uHeatMap: { value: this.coldMap }, uHeat: { value: pack ? priceHeat(pack.price) : 0 }, uSweep: { value: 0 }, uAmbient: { value: 0.1 },
      uMelt: { value: 0 }, uTime: { value: 0 }, uMirror: { value: mirror }, uInner: { value: 0 }, uPlain: { value: mirror || !pack || plain(pack) ? 1 : 0 } } });
  }
  private create(pack: Face, art: Pressed, index: number): Body {
    // Closed packs only show their outside; both skins meet at the rim, where drawing the insides too would leave a ragged edge.
    const skins = [this.metal(art.front, pack, 0), this.metal(art.back, pack, 1)], front = new THREE.Mesh(this.shape, skins[0]), back = new THREE.Mesh(this.shape, skins[1]);
    back.rotation.y = Math.PI;
    front.onBeforeRender = this.whole;
    const group = new THREE.Group(); group.add(front, back); const shade = new THREE.Mesh(this.flat, this.shadeSkin); this.scene.add(group, shade);
    const seed = Math.random() * 100, side = index % 2 ? 1 : -1;
    // Newcomers fly in from the side they will live on.
    return { group, front, shade, skins, art, gone: 0, p: new THREE.Vector3(side * (6 + index), (Math.random() - 0.5) * 5, -2), v: new THREE.Vector3(), home: new THREE.Vector3(), rot: new THREE.Vector3(0, side * 1.6, side * 0.6), spin: new THREE.Vector3(), lean: 0, scale: 0.4, toScale: 0.5, loose: 0, seed, radius: 1, slot: index / 9, toSlot: index / 9 };
  }
  private remove(body: Body) {
    this.scene.remove(body.group, body.shade); body.skins.forEach(s => s.dispose());
    // In a battle the arena keeps the art, because the same pack comes back in later rounds.
    if (this.owned.has(body.art) && ![...this.bodies, ...this.leaving].some(b => b !== body && b.art === body.art)) { this.owned.delete(body.art); body.art.dispose(); }
  }

  // ---- Layout ------------------------------------------------------------------------------------------------------

  private unit() { return VIEW / this.view.h; }
  private toWorld(x: number, y: number, z = 0) { const k = this.unit() * (DEPTH - z) / DEPTH; return { x: (x - this.view.w / 2) * k, y: (this.view.h / 2 - y) * k }; }
  private layout() {
    // The last strip of the stage belongs to the hint under the packs.
    const s = this.stage, k = this.unit(), tall = s.height - 54, centre = this.toWorld(s.left + s.width / 2, s.top + tall * 0.5), hw = s.width * k / 2, hh = tall * k / 2;
    const front = this.front = this.picked || this.chosen > 1 ? this.bodies.slice(0, this.chosen) : [], wide = hw > hh * 1.1, many = front.length > 1;
    const big = Math.min(hh * 1.86 / PACK_H, hw * (hw > hh * 1.5 ? 0.62 : 0.86) / PACK_W) * (many ? 0.84 : 0.88);
    front.forEach((b, i) => {
      // Several packs stand like a hand of cards, the next one to open in front.
      const side = i % 2 ? 1 : -1, rank = Math.ceil(i / 2), depth = (DEPTH - 0.7 + rank * 0.34) / (DEPTH - 0.7);
      b.home.set((centre.x + side * rank * big * (wide ? 0.62 : 0.42)) * depth, (centre.y - rank * rank * big * 0.07) * depth, 0.7 - rank * 0.34);
      b.lean = -side * rank * 0.13; b.toScale = big * 0.94; b.radius = big * 1.1;
    });
    // Everyone else circles the stage: the near half along the bottom, the far half along the top.
    const n = Math.max(1, this.bodies.length - front.length), size = Math.min(hh * 0.98 / PACK_H, (4 * hw + 2.3 * hh) * 0.75 / n * (hw > hh * 1.5 ? 0.86 : 0.7) / PACK_W), r = Math.max(0.2, hh - size * PACK_H * 0.5 - 0.06), a = Math.max(0.3, hw - size * PACK_W * 0.55 - 0.08);
    this.track = { x: centre.x, y: centre.y, r, line: Math.max(0, 2 * (a - r)), squeeze: Math.min(1, a / r), size };
    this.orbit = this.orbit.filter(b => this.bodies.includes(b) && !front.includes(b));
    for (const b of this.bodies) if (!front.includes(b) && !this.orbit.includes(b)) { if (this.pack && this.orbit.length) b.slot = this.nearest(b); this.orbit.push(b); }
    const lap = (v: number) => v - Math.floor(v); this.orbit.sort((p, q) => lap(p.slot) - lap(q.slot));
    // Even gaps, found by moving everyone as little as possible.
    let sx = 0, sy = 0; this.orbit.forEach((b, i) => { const d = (b.slot - i / this.orbit.length) * Math.PI * 2; sx += Math.cos(d); sy += Math.sin(d); });
    const shift = Math.atan2(sy, sx) / Math.PI / 2; this.orbit.forEach((b, i) => { b.toSlot = i / this.orbit.length + shift; b.lean = (b.seed % 1 - 0.5) * 0.42; });
    this.circle(0);
  }
  /** A point on the lap around the stage; `u` counts laps. */
  private along(u: number) {
    const { r, line, squeeze } = this.track, half = Math.PI * r; let d = (u - Math.floor(u)) * (2 * line + 2 * half), x: number, y: number;
    if (d < line) { x = line / 2 - d; y = -r; } else if ((d -= line) < half) { const a = -Math.PI / 2 - d / r; x = -line / 2 + r * Math.cos(a); y = r * Math.sin(a); } else if ((d -= half) < line) { x = -line / 2 + d; y = r; } else { const a = Math.PI / 2 - (d - line) / r; x = line / 2 + r * Math.cos(a); y = r * Math.sin(a); }
    return { x: x * squeeze, y, up: y / r };
  }
  private nearest(b: Body) {
    const depth = (DEPTH - b.p.z) / DEPTH; let best = 0, least = Infinity;
    for (let i = 0; i < 48; i++) { const p = this.along(i / 48), d = Math.hypot(this.track.x + p.x - b.p.x / depth, this.track.y + p.y - b.p.y / depth); if (d < least) { least = d; best = i / 48; } }
    return best - this.flow;
  }
  /** Moves the circle on and tells every pack in it where to be. */
  private circle(dt: number) {
    const { x, y, r, line, size } = this.track, t = this.calm ? 0 : this.time, near = 1 - Math.exp(-dt * 2.4);
    // It almost stops while the pointer rests on a pack, so any of them is easy to pick.
    this.pace += ((this.hover || this.drag?.body ? 0.08 : 1) - this.pace) * (1 - Math.exp(-dt * 5));
    if (!this.calm && this.phase === 'browse') this.flow = (this.flow + dt * this.pace * PACE / (2 * line + 2 * Math.PI * r)) % 1;
    for (const b of this.orbit) {
      b.slot += wrap(b.toSlot - b.slot) * near;
      const p = this.along(b.slot + this.flow), over = b === this.hover, z = -1.35 - p.up * 0.95 + (b.seed % 1 - 0.5) * 0.4 + (over ? 0.5 : 0), depth = (DEPTH - z) / DEPTH;
      b.home.set((x + p.x + Math.sin(t * 0.5 + b.seed) * 0.15) * depth, (y + p.y + (Math.sin(t * 0.62 + b.seed * 1.7) * 0.07 + Math.sin(p.x * 1.3 + b.seed * 3) * 0.05) * Math.min(1, r)) * depth, z);
      b.toScale = size * (1 - p.up * 0.13 + (b.seed * 7 % 1 - 0.5) * 0.08) * (over ? 1.13 : 1) * depth; b.radius = b.toScale * 1.15;
    }
  }
  /**
   * Decides which pack is in front of which. Each one is then drawn whole over the ones behind it, with a clean depth
   * buffer, so two packs can never cut into each other. In the circle two packs only change order while they are apart.
   */
  private stack() {
    const pile = this.pile = [...this.pile.filter(b => this.orbit.includes(b)), ...this.orbit.filter(b => !this.pile.includes(b))];
    const flat = (b: Body) => { const d = DEPTH / (DEPTH - b.p.z); return { x: b.p.x * d, y: b.p.y * d, s: b.scale * d }; };
    for (let i = 0; i + 1 < pile.length; i++) { if (pile[i].p.z <= pile[i + 1].p.z) continue; const a = flat(pile[i]), b = flat(pile[i + 1]); if (Math.abs(a.x - b.x) > (a.s + b.s) * 1.08 || Math.abs(a.y - b.y) > (a.s + b.s) * 1.55) [pile[i], pile[i + 1]] = [pile[i + 1], pile[i]]; }
    const held = this.drag?.body ?? null, top = this.phase === 'browse' ? held : this.hero, all = [...this.leaving, ...pile.filter(b => b !== this.hover), ...(this.hover && this.orbit.includes(this.hover) ? [this.hover] : []), ...[...this.front].reverse()];
    [...all.filter(b => b !== top), ...(top ? [top] : [])].forEach((b, i) => { b.shade.renderOrder = i * 3; b.front.renderOrder = i * 3 + 1; b.group.children[1].renderOrder = i * 3 + 2; });
  }
  private whole = (renderer: THREE.WebGLRenderer) => { renderer.state.buffers.depth.setMask(true); renderer.clearDepth(); };

  // ---- Pointer -----------------------------------------------------------------------------------------------------

  private aim(x: number, y: number) { this.ray.setFromCamera(new THREE.Vector2(x / this.view.w * 2 - 1, 1 - y / this.view.h * 2), this.camera); }
  private packAt(x: number, y: number): Body | null {
    this.aim(x, y); this.scene.updateMatrixWorld();
    const hit = new Set(this.ray.intersectObjects(this.bodies.map(b => b.front), false).map(h => h.object));
    return this.bodies.filter(b => hit.has(b.front)).sort((a, b) => b.front.renderOrder - a.front.renderOrder)[0] ?? null;
  }
  /** Packs move, so a press that only just misses one still counts. */
  private packNear(x: number, y: number): Body | null {
    let best: Body | null = null, least = 0.42;
    for (const b of this.bodies) { const at = this.toWorld(x, y, b.p.z), d = Math.hypot(Math.max(0, Math.abs(at.x - b.p.x) - b.scale), Math.max(0, Math.abs(at.y - b.p.y) - b.scale * 1.5)); if (d < least) { least = d; best = b; } }
    return best;
  }
  private packUv(x: number, y: number): { u: number; v: number } | null {
    if (!this.hero) return null;
    this.aim(x, y); this.hero.group.updateMatrixWorld();
    const inverse = this.hero.group.matrixWorld.clone().invert(), o = this.ray.ray.origin.clone().applyMatrix4(inverse), d = this.ray.ray.direction.clone().transformDirection(inverse), t = (0.12 - o.z) / d.z;
    return { u: (o.x + d.x * t) / PACK_W + 0.5, v: (o.y + d.y * t) / PACK_H + 0.5 };
  }
  down(x: number, y: number, id: number): boolean {
    const now = performance.now(), base = { id, x, y, at: now, sx: x, sy: y, st: now, moved: false, off: new THREE.Vector3(), u: 0, v: 0, torch: false, twice: false, body: null };
    if (this.phase === 'sealed') { const uv = this.packUv(x, y); this.auto = 0; this.drag = { ...base, torch: true, u: uv?.u ?? 0, v: uv?.v ?? 0 }; return true; }
    if (this.phase === 'facedown' || this.phase === 'shown') { this.drag = base; return true; }
    if (this.phase !== 'browse') return false;
    // A second press on the same spot opens the pack that was just picked, even though that pack is already on its way to the front.
    const t = this.tapped; this.tapped = null;
    if (t && now - t.at < 450 && Math.hypot(x - t.x, y - t.y) < 28) { this.drag = { ...base, twice: true }; return true; }
    const body = this.packAt(x, y) ?? this.packNear(x, y);
    // A press next to the packs puts the picked one back with the others.
    if (!body) { if (this.picked && this.chosen === 1) { this.picked = false; this.layout(); } return false; }
    const at = this.toWorld(x, y, body.p.z); this.drag = { ...base, body, off: new THREE.Vector3(body.p.x - at.x, body.p.y - at.y, 0) };
    body.loose = 1; this.sound.brush(); return true;
  }
  /** Where a mouse is while it is over the stage, or null. Fingers do not hover. */
  over(at: { x: number; y: number } | null) { this.mouse = at; }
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
    if (d.twice) { if (tap && this.phase === 'browse') this.on.open(); return; }
    if (d.body) {
      if (tap) { d.body.loose = 0; this.choose(d.body); this.tapped = { x: d.sx, y: d.sy, at: performance.now() }; return; }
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

  /** `must`: this card belongs to somebody now, so it is shown even when its picture does not load. */
  async loadCard(card: { front: string; back?: string | null }, must = false): Promise<{ front: HTMLImageElement; back: HTMLImageElement | null }> {
    // Now and then a single picture takes very long. After two seconds it is asked for once more, and the first answer counts.
    const load = (id: string) => new Promise<HTMLImageElement>((resolve, reject) => {
      let left = 2, twice = false, done = false; const fail = () => reject(new Error('The card picture did not load.'));
      const ask = (url: string) => { const i = new Image(); i.onload = () => { done = true; resolve(i); }; i.onerror = () => { if (--left) again(); else fail(); }; i.src = url; };
      const again = () => { if (twice || done) return; twice = true; ask(`/api/packs/image/${id}?again`); };
      ask(`/api/packs/image/${id}`); setTimeout(again, 2000); setTimeout(fail, 15_000);
    });
    const empty = () => new Promise<HTMLImageElement>((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error('The card picture did not load.')); i.src = NO_PICTURE; });
    const [front, back] = await Promise.all([!card.front && must ? empty() : must ? load(card.front).catch(empty) : load(card.front), card.back ? load(card.back).catch(() => null) : null]);
    await Promise.all([this.unpack(front), back && this.unpack(back)]); return { front, back };
  }
  /** Card pictures on their way to the graphics card. They are unpacked in the background and sent one per frame, as several at once would hold up the page. */
  private stock = new Map<HTMLImageElement, THREE.Texture>(); private queue: THREE.Texture[] = [];
  private async unpack(image: HTMLImageElement) {
    // Given the file instead of the picture, the browser unpacks it next to the page. The file is still in its cache from a moment ago.
    if (image.src.startsWith('data:') || !await turns()) return; const bitmap = await fetch(image.src, { signal: AbortSignal.timeout(4000) }).then(r => r.ok ? r.blob() : Promise.reject(new Error())).then(file => createImageBitmap(file, FLIPPED)).catch(() => null); if (!bitmap) return; if (this.disposed) { bitmap.close(); return; }
    const t = new THREE.Texture(bitmap as never); t.flipY = false; t.anisotropy = 8; t.needsUpdate = true; t.addEventListener('dispose', () => bitmap.close()); const twin = this.stock.get(image); if (twin) this.toss(twin);
    this.stock.set(image, t); this.queue.push(t); if (this.stock.size > 24) { const [old, unused] = this.stock.entries().next().value!; this.stock.delete(old); this.toss(unused); }
  }
  private toss(t: THREE.Texture) { const i = this.queue.indexOf(t); if (i >= 0) this.queue.splice(i, 1); t.dispose(); }
  private buildSlab(images: { front: HTMLImageElement; back: HTMLImageElement | null }) { this.clearSlab(); this.slab = this.makeSlab(images); }
  private face(map: THREE.Texture | null, aspect: number) { return new THREE.ShaderMaterial({ transparent: true, vertexShader: cardVertex, fragmentShader: cardFragment, uniforms: { uRamp: { value: vec3s(DARK) }, uMap: { value: map }, uHot: { value: 0 }, uHeat: { value: 0 }, uRim: { value: 0 }, uSweep: { value: 2 }, uAspect: { value: aspect }, uShow: { value: 1 } } }); }
  private rim() { return new THREE.MeshBasicMaterial({ color: '#b9cbe0', transparent: true, opacity: 1 }); }
  /** `images` is null when the picture did not load: the card is then the same on both sides. */
  private makeSlab(images: { front: HTMLImageElement; back: HTMLImageElement | null } | null): Slab {
    const aspect = images ? clamp(images.front.naturalHeight / Math.max(1, images.front.naturalWidth), 0.6, 2) : 1.6, width = Math.min(1.66, 2.7 / aspect), height = width * aspect;
    const texture = (source: TexImageSource) => { const sent = this.stock.get(source as HTMLImageElement); if (sent) { this.stock.delete(source as HTMLImageElement); return sent; } const t = new THREE.Texture(source as HTMLImageElement); t.anisotropy = 8; t.needsUpdate = true; return t; };
    const plain = cardBack(), textures = [texture(images?.front ?? plain), texture(images?.back ?? plain)];
    const front = this.face(textures[0], aspect), back = this.face(textures[1], aspect), plane = new THREE.PlaneGeometry(width, height), group = new THREE.Group();
    const a = new THREE.Mesh(plane, front), b = new THREE.Mesh(plane, back); a.position.z = 0.032; b.position.z = -0.032; b.rotation.y = Math.PI;
    const r = 0.07, w = width / 2 - 0.004, h = height / 2 - 0.004, shape = new THREE.Shape(); shape.moveTo(-w + r, -h); shape.lineTo(w - r, -h); shape.quadraticCurveTo(w, -h, w, -h + r); shape.lineTo(w, h - r); shape.quadraticCurveTo(w, h, w - r, h); shape.lineTo(-w + r, h); shape.quadraticCurveTo(-w, h, -w, h - r); shape.lineTo(-w, -h + r); shape.quadraticCurveTo(-w, -h, -w + r, -h);
    const edge = this.rim(), body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false }), edge); body.position.z = -0.03;
    group.add(body, a, b); this.scene.add(group);
    return { group, front, back, edge, textures, height };
  }
  private clearSlab() { if (this.slab) this.drop(this.slab); this.slab = null; this.retired.forEach(slab => this.drop(slab)); }
  private drop(slab: Slab) {
    this.retired.delete(slab); this.scene.remove(slab.group); slab.group.traverse(o => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    slab.textures.forEach(t => this.toss(t)); slab.front.dispose(); slab.back.dispose(); slab.edge.dispose();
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
    const following = this.phase === 'shown' || this.phase === 'tally';
    // Nobody picked one, so the pack nearest to the middle steps forward.
    if (!this.front.length && !following && this.bodies.length) { const far = (b: Body) => Math.hypot(b.p.x - this.track.x, b.p.y - this.track.y); this.choose([...this.bodies].sort((a, b) => far(a) - far(b))[0]); }
    const hero = this.hero; if (!hero || (!following && this.phase !== 'browse')) return; this.hover = null;
    const run = ++this.run, live = () => run === this.run && !this.disposed; this.settle(); this.fast = false; this.drag = null; this.cardArea = null; this.quiet(); this.show.tier = card.tier;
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
      if (!following) this.mood.immersive = Math.min(1, k * 1.3);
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
      this.cue(() => { this.sound.step(i, i === last ? card.tier : null); if (!this.calm) { this.burst(14 + i * 22, 1.2 + i * 0.7, steps[i]); if (i) this.ripple(); this.mood.shake = i * 0.16; } });
      await this.tween(this.calm ? 0.2 : 0.42 + i * 0.1, k => { this.mood.heat = h0 + (steps[i] - h0) * k; this.mood.rise = r0 + (0.46 + i * 0.17 - r0) * k; slab.back.uniforms.uRim.value = 0.35 + 0.5 * k; }, ease.out);
      if (!live()) return;
      // On the way to a rare card the pressure builds before every further step. It never builds and then stops short.
      if (i === last || i === 0) await this.hold(i === last ? 0.35 : 0.16);
      else { this.cue(() => this.sound.strain(i)); await this.tween(this.calm ? 0.2 : 0.26 + i * 0.2, k => { this.show.tremble = this.calm ? 0 : k * (0.35 + i * 0.3); }, ease.linear); this.show.tremble = 0; }
      if (!live()) return;
    }

    // 4. It hangs there, face down, until it is turned.
    this.setPhase('facedown'); await this.wait(); if (!live()) return;
    const show = SHOW[card.tier], drama = show.breath > 0 && !this.calm, f = this.show; let hit = false;
    const strike = () => {
      if (hit) return; hit = true; f.tremble = 0; f.toPush = 0; this.sound.hit(card.tier); if (this.calm) return;
      this.mood.shake = 0.3 + last * 0.4; f.flash = 0.22 + last * 0.24; f.toRays = show.rays; this.burst(130 + last * 180, 4 + last * 1.6, target);
      show.rings.forEach((at, n) => { const go = () => { if (!live()) return; this.ripple(); if (n) { this.mood.shake = Math.max(this.mood.shake, 0.45); f.flash = Math.max(f.flash, 0.3); this.burst(90, 4.4, target); } if (n === show.rings.length - 1) f.rain = show.rain; }; if (at && !this.fast) void this.hold(at).then(go); else go(); });
    };
    this.setPhase('turning'); slab.front.uniforms.uHot.value = 1;
    if (drama) {
      // A rare card stops on its edge and holds its breath before it swings round.
      this.cue(() => this.sound.breath(0.62 + show.breath)); f.toPush = show.push;
      await this.tween(0.62, k => { pose.turn = Math.PI * (1 - k * 0.45); pose.lift = k * 1.2; }, ease.inOut); if (!live()) return;
      await this.tween(show.breath, k => { pose.turn = Math.PI * (0.55 - k * 0.03); f.tremble = 0.3 + k * 0.9; }, ease.linear); if (!live()) return;
      strike(); const from = pose.turn, to = last === 3 ? -Math.PI * 2 : 0; // an epic one goes round once more
      await this.tween(last === 3 ? 0.95 : 0.42, k => { pose.turn = from + (to - from) * k; pose.lift = 1.2 * (1 - k); }, ease.out); pose.turn = 0;
    } else {
      this.cue(() => this.sound.turn());
      await this.tween(this.calm ? 0.25 : 0.85, k => { pose.turn = Math.PI * (1 - k); pose.lift = Math.sin(k * Math.PI) * 1.3; if (k > 0.5) strike(); }, ease.inOut);
    }
    if (!live()) return;
    this.setPhase('shown'); const r1 = this.mood.rise;
    await Promise.all([this.tween(this.calm ? 0.4 : 1.5, k => { slab.front.uniforms.uHot.value = 1 - k; }, ease.linear), this.tween(this.calm ? 0.2 : 0.9, k => { this.mood.rise = r1 * (1 - k * 0.22); }, ease.inOut)]);
  }

  /** Several packs were opened: the page lays the cards out itself, in front of a room as warm as the best of them. */
  tally(heat: number) {
    if (this.phase === 'tally') return;
    ++this.run; this.settle(); this.fast = false; this.drag = null; this.sound.torch(false); this.quiet();
    this.setPhase('tally'); this.on.tier(-1); this.retire(); if (this.hero) this.hero.group.visible = false;
    const h0 = this.mood.heat, r0 = this.mood.rise; void this.tween(this.calm ? 0.2 : 1.1, k => { this.mood.heat = h0 + (heat - h0) * k; this.mood.rise = r0 + (0.4 + heat * 0.35 - r0) * k; }, ease.out);
  }
  /** Lets everything that is still moving arrive at once. */
  private settle() { for (const t of [...this.tweens]) { t.f(1); t.done(); } this.tweens.clear(); this.released = null; this.auto = 0; }

  /** Puts the card away and brings the packs back. A sold card goes up in gold first. */
  async close(sold = false) {
    const mine = ++this.run; this.skipQuietly(); this.quiet();
    if (sold) { await this.cashOut(); if (mine !== this.run || this.disposed) return; }
    const hero = this.hero, slab = this.slab;
    this.sound.torch(false); this.setPhase('browse'); this.on.tier(-1); this.picked = false; this.layout();
    if (hero) {
      hero.skins.forEach(s => { s.uniforms.uHeatMap.value = this.coldMap; s.uniforms.uMelt.value = 0; s.uniforms.uInner.value = 0; s.side = THREE.FrontSide; s.needsUpdate = true; });
      hero.group.visible = true; hero.p.set(hero.home.x, hero.home.y - VIEW * 0.9, 0); hero.v.set(0, 0, 0); hero.loose = 0; hero.rot.set(0.6, -0.8, 0); hero.scale = hero.toScale;
    }
    for (const b of this.bodies) if (b !== hero) { b.loose = 0; const side = Math.sign(b.home.x - (hero?.home.x ?? 0)) || 1; b.p.set(b.home.x + side * 7, b.home.y, b.home.z); b.v.set(0, 0, 0); b.spin.set(0, 0, 0); b.rot.set(0, side * 1.4, side * 0.4); }
    const m = { ...this.mood }, run = this.run;
    await this.tween(this.calm ? 0.2 : 0.6, k => {
      this.mood.immersive = m.immersive * (1 - k);
      if (slab && !sold && this.slab === slab) { slab.group.scale.setScalar(this.slabSize() * (1 - k * 0.6)); this.slabPose.y += k * 0.5; this.fade(slab, 1 - k); }
    }, ease.inOut);
    if (run === this.run) this.clearSlab();
  }
  private skipQuietly() { this.fast = false; this.tweens.clear(); this.released = null; this.auto = 0; this.field.reset(); this.fieldMap.needsUpdate = true; }

  private slabSize() { const slab = this.slab; if (!slab) return 1;
    const area = this.phase === 'shown' || this.phase === 'selling' ? this.cardArea : null, room = area ? area.height * this.unit() * 0.92 : VIEW, wide = (area?.width ?? this.view.w) * this.unit();
    return Math.min(0.62 * VIEW / slab.height, room / slab.height, wide * 0.72 / 1.66); }

  // ---- Around the card ---------------------------------------------------------------------------------------------

  /** Ends the celebration of the last card: its light fades, no more gold falls, and its music makes room. */
  private quiet() { const f = this.show; f.toRays = f.toPush = f.rain = f.tremble = f.beat = 0; this.sound.hush(); }
  private ripple() { const r = this.aura.material.uniforms.uRings.value as THREE.Vector3, f = this.show; r.setComponent(f.ring, 0); f.ring = (f.ring + 1) % 3; }
  private moveShow(dt: number) {
    const f = this.show, u = this.aura.material.uniforms, r = u.uRings.value as THREE.Vector3, show = SHOW[f.tier], near = (v: number) => 1 - Math.exp(-dt * v);
    f.rays += (f.toRays - f.rays) * near(f.toRays ? 1.8 : 6); f.flash = Math.max(0, f.flash - dt * 1.5); f.kick *= Math.exp(-dt * 6); f.push += (f.toPush - f.push) * near(f.toPush ? 2.6 : 7);
    for (let i = 0; i < 3; i++) r.setComponent(i, Math.min(1, r.getComponent(i) + dt / 1.25));
    // Face down, a good card already has a pulse.
    if (this.phase === 'facedown' && show.beat && (f.beat -= dt) <= 0) { f.beat = show.beat; f.kick = 1; this.cue(() => this.sound.pulse(f.tier)); if (!this.calm) this.burst(f.tier === 'epic' ? 26 : f.tier === 'rare' ? 14 : 5, 1.5, this.mood.heat); }
    if (f.rain > 0 && !this.calm) {
      f.rain -= dt; f.drops += dt * (f.tier === 'epic' ? 80 : 45) * Math.min(1, f.rain); const wide = this.view.w * this.unit();
      for (; f.drops >= 1; f.drops--) this.ember((Math.random() - 0.5) * wide * 1.1, VIEW * 0.54, -1.5 + Math.random() * 4, (Math.random() - 0.5) * 0.5, -1.4 - Math.random() * 1.2, 0, 0.035 + Math.random() ** 3 * 0.12, 2.6 + Math.random() * 1.8, -1.7);
    }
    const open = !this.idle && this.phase !== 'clearing' && this.phase !== 'tally';
    this.aura.visible = open && (f.rays > 0.01 || f.flash > 0.01 || Math.min(r.x, r.y, r.z) < 0.99); this.aura.position.set(this.slabPose.x, this.slabPose.y + 0.12, -1);
    u.uRays.value = f.rays * (1 + f.kick * 0.2); u.uFlash.value = f.flash; u.uSpin.value = this.time * 0.11; u.uHeat.value = this.mood.heat;
  }

  // ---- Sparks ------------------------------------------------------------------------------------------------------

  private ember(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, lift = 1.1) {
    const e = this.embers, i = e.next; e.next = (i + 1) % EMBERS;
    const g = e.points.geometry; (g.attributes.position as THREE.BufferAttribute).setXYZ(i, x, y, z); (g.attributes.aSize as THREE.BufferAttribute).setX(i, size); (g.attributes.aLife as THREE.BufferAttribute).setX(i, 1);
    e.v.set([vx, vy, vz, 1 / life], i * 4); e.lift[i] = lift;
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
    const raw = (now - this.last) / 1000, dt = Math.min(0.05, raw); this.last = now; if (!this.ready) return;
    const next = this.queue.shift(); if (next) this.renderer.initTexture(next);
    // Phones use the browser's own glass on this page, so there it is never prepared at all.
    if (this.host && !this.glass && this.still.matches) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext, made = this.warm ??= warmGlass(gl);
      if (made.done()) { this.warm = null; this.fresh = 40; try { this.glass = new GlassLayer(gl, made); this.panes = new GlassField(this.host, this.calm); } catch (error) { this.glass = null; this.host = null; if (import.meta.env.DEV) console.error(error); } }
    }
    const visible = !this.idle || (this.stage.top < this.view.h + 80 && this.stage.top + this.stage.height > -160);
    // Scrolled past the stage only the light is left to see, so one last frame without packs stays up and nothing is drawn after it.
    if (visible || this.panes?.busy) this.fresh = 40; else if (this.fresh > 0) this.fresh--; else { if (this.glass && this.still.matches) this.panes?.panes(now, dt, 0, 0); return; }
    // If this device cannot keep up, draw fewer pixels rather than fewer frames.
    this.slow = raw > 0.026 && raw < 0.25 ? this.slow + 1 : Math.max(0, this.slow - 1);
    if (this.slow > 45 && this.view.dpr > 1) { this.view.dpr = Math.max(1, this.view.dpr * 0.75); this.slow = 0; this.applySize(); }
    this.time += dt; this.update(dt); this.draw(dt);
  };
  /** Nothing is being opened: the page is what matters and the stage is only a part of it. */
  private get idle() { return this.phase === 'browse' || this.phase === 'lobby'; }
  private update(dt: number) {
    for (const t of [...this.tweens]) { t.t += dt; const k = Math.min(1, t.t / t.d); t.f(t.e(k)); if (k >= 1) { this.tweens.delete(t); t.done(); } }
    const m = this.mood, near = 1 - Math.exp(-dt * 5);
    m.dark += (m.toDark - m.dark) * near; m.ember += (m.toEmber - m.ember) * near; m.shake = Math.max(0, m.shake - dt * 1.9);
    this.look.x += (this.look.tx - this.look.x) * near; this.look.y += (this.look.ty - this.look.y) * near;
    if (this.idle) { const price = this.arena ? this.arena.price : this.pack?.price, hot = price ? priceHeat(price) : 0.3; m.heat += (0.4 + hot * 0.4 - m.heat) * near * 0.5; m.rise += (1.16 + hot * 0.2 - m.rise) * near * 0.5; }
    const over = this.phase === 'browse' && this.mouse && !this.away && !this.drag ? this.packAt(this.mouse.x, this.mouse.y) : null; if (over !== this.hover) { this.hover = over; this.on.hover?.(!!over); }
    this.circle(dt); this.movePacks(dt); this.stack(); this.arena?.update(dt);
    if (this.phase === 'sealed' || this.phase === 'melting') this.meltStep(dt);
    this.moveSlab(dt); this.moveShow(dt); this.moveEmbers(dt);
  }
  private movePacks(dt: number) {
    const s = this.stage, k = this.unit(), c = this.toWorld(s.left + s.width / 2, s.top + s.height / 2), hw = s.width * k / 2, hh = s.height * k / 2, opening = !this.idle;
    for (const b of [...this.leaving]) { b.gone += dt; b.p.addScaledVector(b.v, dt); b.rot.addScaledVector(b.spin, dt); b.scale *= Math.exp(-dt * 2.6); this.pose(b); if (b.gone > 0.75) { this.leaving.splice(this.leaving.indexOf(b), 1); this.remove(b); } }
    for (const b of this.bodies) {
      const held = this.drag?.body === b && this.drag.moved, hero = b === this.hero;
      if (opening && hero) { const l = this.phase === 'sealed' || this.phase === 'melting'; if (l) { b.rot.x += (this.look.y * 0.16 - b.rot.x) * 0.1; b.rot.y += (this.look.x * 0.26 - b.rot.y) * 0.1; } this.pose(b); continue; }
      if (!held) {
        if (b.loose < 2) {
          const pull = 1 - clamp(b.loose, 0, 1), t = this.time, drift = this.calm || !this.front.includes(b) ? 0 : 0.06;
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
      const front = b === this.hover || this.front.includes(b), ry = front ? this.look.x * 0.42 : Math.sin(this.time * 0.36 + b.seed) * 0.42, rx = front ? this.look.y * 0.22 : Math.cos(this.time * 0.31 + b.seed) * 0.16, back = Math.exp(-dt * (b.loose > 0.4 ? 0.7 : 3));
      b.spin.multiplyScalar(back); b.rot.addScaledVector(b.spin, dt);
      if (b.loose < 1.5) { const g = (1 - Math.exp(-dt * 3.2)) * (1 - clamp(b.loose * 1.4, 0, 1)); b.rot.y -= Math.round(b.rot.y / (Math.PI * 2)) * Math.PI * 2 * (g > 0.001 ? 1 : 0); b.rot.x -= Math.round(b.rot.x / (Math.PI * 2)) * Math.PI * 2 * (g > 0.001 ? 1 : 0); b.rot.x += (rx - b.rot.x) * g; b.rot.y += (ry - b.rot.y) * g; b.rot.z += ((b === this.hover ? b.lean * 0.3 : b.lean) - b.rot.z) * g; }
      b.scale += (b.toScale * (held ? 1.06 : 1) - b.scale) * (1 - Math.exp(-dt * 6)); this.pose(b);
    }
    // Packs nudge each other apart when one is thrown into another.
    if (!opening) for (let i = 0; i < this.bodies.length; i++) for (let j = i + 1; j < this.bodies.length; j++) {
      const a = this.bodies[i], b = this.bodies[j]; if (a.loose < 0.1 && b.loose < 0.1) continue;
      const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y, d = Math.hypot(dx, dy) || 1, gap = (a.radius + b.radius) * 0.8 - d;
      if (gap > 0) { const f = gap * 9 * dt; for (const [q, w] of [[a, -1], [b, 1]] as const) if (this.drag?.body !== q) { q.v.x += dx / d * f * w * 3; q.v.y += dy / d * f * w * 3; q.loose = Math.max(q.loose, 0.25); } }
    }
  }
  private pose(b: Body) { b.group.position.copy(b.p); b.group.rotation.set(b.rot.x, b.rot.y, b.rot.z); b.group.scale.setScalar(b.scale); b.group.visible = (this.idle && !this.away) || (this.phase === 'clearing' && (b === this.hero || !this.solo)) || (b === this.hero && (this.phase === 'sealed' || this.phase === 'melting')); }

  private meltStep(dt: number) {
    const f = this.field, d = this.drag; let active = 0;
    if (this.phase === 'sealed') {
      if (this.auto > 0) {
        const a = stroke(this.auto), t = Math.min(1, this.auto + dt / 1.7), b = stroke(t);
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
    const inside = this.phase === 'sealed' || this.phase === 'melting' || this.phase === 'clearing', size = inside ? (this.hero?.scale ?? 1) * INSIDE : this.slabSize();
    if (this.phase !== 'browse') { const now = slab.group.scale.x || size; slab.group.scale.setScalar(now + (size - now) * (inside ? 1 : 1 - Math.exp(-dt * 6))); }
    if ((this.phase === 'shown' || this.phase === 'selling') && this.cardArea) {
      const a = this.cardArea, to = this.toWorld(a.left + a.width / 2, a.top + a.height / 2), g = this.calm ? 1 : 1 - Math.exp(-dt * 5);
      p.x += (to.x - p.x) * g; p.y += (to.y - 0.12 - p.y) * g;
    }
    const float = this.calm || inside ? 0 : Math.sin(this.time * 1.1) * 0.07, lean = inside ? 0.6 : 1;
    const f = this.show, jolt = () => (Math.random() - 0.5) * f.tremble;
    slab.group.position.set(p.x + jolt() * 0.09, p.y + 0.12 + float + jolt() * 0.07, p.lift + (inside ? 0 : 0.05) + f.kick * 0.22);
    slab.group.rotation.set(this.look.y * 0.22 * lean, p.turn + this.look.x * 0.36 * lean, jolt() * 0.06);
    const sweep = this.sweep() * 1.25; for (const s of [slab.front, slab.back]) { s.uniforms.uSweep.value = sweep; s.uniforms.uHeat.value = this.mood.heat; }
    slab.front.uniforms.uRim.value = 0.5 * slab.front.uniforms.uHot.value;
    h.position.x = p.x; h.position.y = p.y + 0.12; h.scale.set(9, 10, 1);
    const power = this.phase === 'sealed' ? this.field.melted * 1.5 : this.phase === 'melting' ? 0.6 : 0.3 + this.mood.heat * 0.3 + this.show.kick * 0.3 + this.show.tremble * 0.25;
    h.material.uniforms.uHeat.value = this.phase === 'sealed' || this.phase === 'melting' ? 0.86 : this.mood.heat; h.material.uniforms.uPower.value += (power - h.material.uniforms.uPower.value) * (1 - Math.exp(-dt * 7));
  }
  private moveEmbers(dt: number) {
    const e = this.embers, g = e.points.geometry, pos = g.attributes.position as THREE.BufferAttribute, life = g.attributes.aLife as THREE.BufferAttribute; let any = false;
    for (let i = 0; i < EMBERS; i++) {
      const l = life.getX(i); if (l <= 0) continue; any = true;
      const o = i * 4, drag = Math.exp(-dt * 1.5), x = pos.getX(i), y = pos.getY(i);
      e.v[o] = e.v[o] * drag + Math.sin(y * 2.1 + this.time * 2 + i) * dt * 1.5; e.v[o + 1] = e.v[o + 1] * drag + dt * e.lift[i]; e.v[o + 2] *= drag;
      pos.setXYZ(i, x + e.v[o] * dt, y + e.v[o + 1] * dt, pos.getZ(i) + e.v[o + 2] * dt); life.setX(i, Math.max(0, l - dt * e.v[o + 3]));
    }
    e.points.visible = any; if (any) { pos.needsUpdate = life.needsUpdate = true; g.attributes.aSize.needsUpdate = true; }
  }
  /** One light for the whole page: it slides across packs, lettering and card together, and leans towards the pointer. */
  private sweep() { return this.calm ? -0.12 : Math.sin(this.time * 0.42) * 0.62 + this.look.x * 0.3; }

  private draw(dt = 1 / 60) {
    const u = this.backdrop.uniforms, m = this.mood, { w, h } = this.view, s = this.stage, i = m.immersive, dark = Math.max(m.dark, i), ember = m.ember * (1 - i), mix = (a: number, b: number) => a + (b - a) * i;
    // During an opening the light tells how rare the card is, so there it runs from blue to gold in every look.
    const now = rampOf({ dark, ember }); (u.uRamp.value as THREE.Vector3[]).forEach((v, n) => v.set(...now[n]));
    u.uPage.value.set(...pageOf({ dark, ember })); u.uEmber.value = ember;
    u.uTime.value = this.calm ? 0 : this.time; u.uHeat.value = m.heat; u.uRise.value = m.rise; u.uGlow.value = m.glow; u.uClock.value = this.calm ? 40 : performance.now() / 1000 % 3600; u.uDark.value = dark; u.uShow.value = i;
    u.uStage.value.set(mix(s.left + s.width / 2, w / 2), -h * 0.06, w * 1.24, h * 0.9);
    const ambient = 0.1 + (1 - dark) * 0.34, sweep = this.sweep(), shade = (1 - dark) * 0.5; this.shadeSkin.uniforms.uPower.value = shade;
    const all = [...this.bodies, ...this.leaving, ...(this.arena?.bodies ?? [])];
    for (const b of all) {
      // Seen edge-on a turning pack throws a narrow shade. Nearer packs throw theirs a little further away.
      b.shade.visible = b.group.visible && shade > 0.01; b.shade.position.set(b.p.x + 0.05 * b.scale, b.p.y - (0.3 + (b.p.z + 3) * 0.03) * b.scale, b.p.z - 0.45); b.shade.rotation.z = b.rot.z; b.shade.scale.set(b.scale * Math.max(0.25, Math.abs(Math.cos(b.rot.y))), b.scale, 1);
    }
    for (const b of all) for (const skin of b.skins) { skin.uniforms.uSweep.value = sweep * 0.9; skin.uniforms.uAmbient.value += (ambient + (b === this.hover ? 0.16 : 0) - skin.uniforms.uAmbient.value) * 0.16; skin.uniforms.uTime.value = this.time; }
    const shake = m.shake * m.shake * 0.16; this.camera.position.set((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, DEPTH - this.show.push);
    this.renderer.clear(); this.renderer.render(this.backScene, this.backCamera); this.renderer.clearDepth(); this.renderer.render(this.scene, this.camera);
    const live = !!this.glass && this.still.matches;
    if (live) {
      this.glass!.resize(w, h, this.view.dpr, 1, false); this.glass!.capture(); this.glass!.soften();
      this.glass!.panes(this.panes!.panes(performance.now(), dt, 0, 0, Math.max(0, 1 - i * 1.6) * (1 - (this.cover += (this.covered - this.cover) * (this.calm ? 1 : 1 - Math.exp(-dt * 12))))), u.uClock.value, { dark, ember }); this.renderer.resetState();
    }
    if ((live !== this.drawn || !this.told) && !(this.warm && !this.told)) { this.drawn = live; this.told = true; setGlass(wantsSolid() ? 'solid' : live ? 'live' : 'css'); }
  }
  private told = false;
  /** Draws one frame immediately. Used by checks that run without a visible window. */
  advance(seconds: number) { for (let t = 0; t < seconds; t += 1 / 60) { this.time += 1 / 60; this.update(1 / 60); } this.draw(); }

  dispose() {
    this.arena?.dispose(); this.arena = null; this.disposed = true; cancelAnimationFrame(this.frame); document.removeEventListener('visibilitychange', this.visibility); ++this.run; this.tweens.clear();
    this.stock.forEach(t => this.toss(t)); this.stock.clear(); this.spare?.art.dispose(); this.spare = null;
    this.clearSlab(); const all = [...this.bodies, ...this.leaving]; this.bodies = []; this.leaving = []; all.forEach(b => this.remove(b)); this.press.dispose(); this.shape.dispose(); this.flat.dispose(); this.shadeSkin.dispose(); this.samples.forEach(m => m.dispose()); this.fieldMap.dispose(); this.coldMap.dispose(); this.backdrop.dispose(); this.embers.points.geometry.dispose(); this.embers.points.material.dispose(); this.halo.geometry.dispose(); this.halo.material.dispose(); this.aura.geometry.dispose(); this.aura.material.dispose();
    this.panes?.dispose(); this.glass?.dispose(); this.warm?.drop(); this.panes = this.glass = this.warm = null; setGlass(wantsSolid() ? 'solid' : 'css');
    this.renderer.dispose(); this.renderer.forceContextLoss(); // browsers allow only a few 3D canvases at a time
  }
}
