// The arena of a pack battle: one lane per player, everyone opens in the same moment, and a wall of light between them that
// is pushed towards whoever is behind. It moves the same packs, cards and sparks as the rest of the page. The cards are
// dealt before anything starts and are only handed in; nothing here can influence them.
import * as THREE from 'three';
import type { Tier } from '../../../packs/src/types';
import { GLOW_GLSL } from '../glow-shader';
import type { Pressed } from './relief';
import { clamp, ease, INSIDE, PACK_H, PACK_W, vec3s, VIEW, type Body, type Face, type Phase, type Rect, type Slab } from './common';
import { DARK, PAGE, RAMP_GLSL, TIER_HEAT, toLab } from './heat';
import { GRID_H, GRID_W, HeatField, stroke } from './heat-field';
import type { PackSound } from './sound';

export type Pictures = { front: HTMLImageElement; back: HTMLImageElement | null } | null;
/** What the arena uses of the pack scene. */
export type Hands = {
  calm: boolean; sound: PackSound; scene: THREE.Scene; backScene: THREE.Scene; mood: { heat: number; rise: number; immersive: number; shake: number }; look: { x: number; y: number };
  readonly view: { w: number; h: number; dpr: number }; readonly time: number; fast: boolean;
  toWorld(x: number, y: number): { x: number; y: number }; unit(): number; sweep(): number; phase(phase: Phase): void;
  press(pack: Face): Promise<Pressed | null>; body(pack: Face, art: Pressed): Body; removeBody(body: Body): void;
  slab(images: Pictures): Slab; dropSlab(slab: Slab): void; fade(slab: Slab, show: number): void;
  tween(seconds: number, f: (k: number) => void, e?: (t: number) => number): Promise<void>;
  halo(): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  burst(x: number, y: number, count: number, speed: number, heat: number): void;
  ember(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, lift?: number): void;
  shine(x: number, y: number, tier: Tier, rays: number, rain: number): void; quiet(): void;
};
type Lane = {
  /** Its place in page pixels and the middle of it in the scene. */
  area: Rect; x: number; y: number;
  /** Packs lying ready before the battle; the first one is opened first. */
  fan: Body[]; code: string; pack: Body | null; from: { p: THREE.Vector3; rot: THREE.Vector3; scale: number };
  field: HeatField; map: THREE.DataTexture; melting: boolean;
  slab: Slab | null; turn: number; lift: number; shrink: number; drop: number; rim: number; tremble: number;
  heat: number; weight: number; halo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
};
const TIERS = Object.keys(TIER_HEAT) as Tier[], STEPS = Object.values(TIER_HEAT), COLD = 0.2, FAN = 3;

// Every lane is lit from its own middle. Where two lights are equally strong they meet in a burning edge, and a lane that is
// ahead simply reaches further.
const wallFragment = `
precision highp float;
uniform vec2 uView, uCell; uniform float uDpr, uTime, uMix, uClash, uCount; uniform vec4 uLane[4]; uniform vec3 uPage;
${RAMP_GLSL}${GLOW_GLSL}
void main(){
  vec2 p=gl_FragCoord.xy/uDpr, q=p/uCell; float near=1e5, next=1e5, h=0., other=0.; vec2 mid=uLane[0].xy;
  for(int i=0;i<4;i++){
    if(float(i)>=uCount) break; float id=float(i)*19.7; vec2 d=(p-uLane[i].xy)/uCell;
    float lick=(fbm(q*2.1+vec2(id,-uTime*.42))-.5)*.2+(noise(q*7.+vec2(id,-uTime*1.7))-.5)*(.035+.06*uClash);
    float f=dot(d,d)-uLane[i].z+lick;
    if(f<near){ next=near; other=h; near=f; h=uLane[i].w; mid=uLane[i].xy; } else if(f<next){ next=f; other=uLane[i].w; }
  }
  vec2 d=(p-mid)/uCell; d.y*=.62; float lobe=exp(-dot(d,d)*1.5), low=exp(-dot(d+vec2(0.,.62),d+vec2(0.,.62))*1.9);
  // The colour says how hot a lane is and never passes through the others on its way down to dark, so names stay readable on it.
  float light=1.-(1.-lobe*(.34+.3*h))*(1.-low*(.4+.3*h)); light*=1.-.5*smoothstep(.62,1.,gl_FragCoord.y/uDpr/uView.y);
  float gold=smoothstep(.52,.64,h); vec3 warm=heatLab(.95); warm.x=.62; vec3 lab=mix(uPage,mix(heatLab(.2+.32*min(h,.5)),warm,gold),light*mix(1.05,.74,gold));
  float gap=max(0.,next-near), hot=max(h,other), core=exp(-gap*gap*3800.), glow=exp(-gap*17.), wide=exp(-gap*4.5);
  vec3 col=labToRgb(lab), edge=ramp(.45+.5*hot);
  col+=edge*(wide*.10+glow*(.26+.5*uClash))*(.55+.45*hot)+mix(edge,vec3(1.),.6)*core*(.6+.6*uClash);
  gl_FragColor=vec4(dither(col,gl_FragCoord.xy,uTime),uMix);
}`;

export class Arena {
  private lanes: Lane[] = []; private arts = new Map<string, Pressed>(); private pressing = new Map<string, Promise<void>>(); private leaving: { b: Body; v: THREE.Vector3; age: number }[] = [];
  private wall: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>; private clash = 0; private sparks = 0; private wish = 0; private gone = false; private fighting = false; private measure: (() => Rect[]) | null = null; private looked = 0; private pace = 1;
  /** The dearest pack in play sets the warmth of the page behind the stage. */
  price = 0;

  /** Nobody is playing on the stage itself, so the lights between the players are out. */
  private veiled = false;
  /** Whoever plays looks at the whole room instead of their own pack: this round goes on without being seen or heard. */
  veil() { this.veiled = true; this.hands.fast = true; this.hands.quiet(); }
  private alone = false; private seen = 1; private tide = 0; private base: { heat: number; rise: number } | null = null;
  constructor(private hands: Hands) {
    this.wall = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: wallFragment, uniforms: {
      uRamp: { value: vec3s(DARK) }, uView: { value: new THREE.Vector2() }, uCell: { value: new THREE.Vector2(1, 1) }, uDpr: { value: 1 }, uTime: { value: 0 }, uMix: { value: 0 }, uClash: { value: 0 }, uCount: { value: 2 }, uLane: { value: [0, 1, 2, 3].map(() => new THREE.Vector4()) }, uPage: { value: new THREE.Vector3(...toLab(PAGE.dark)) } } }));
    this.wall.renderOrder = 1; this.wall.visible = false; hands.backScene.add(this.wall);
  }
  /** Every pack that is on show right now, for the light and the shadows. */
  get bodies(): Body[] { return this.veiled ? [] : [...this.lanes.flatMap(l => l.pack ? [l.pack, ...l.fan] : l.fan), ...this.leaving.map(x => x.b)]; }

  private lane(): Lane {
    const field = new HeatField(), map = new THREE.DataTexture(field.bytes, GRID_W, GRID_H); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
    const halo = this.hands.halo(); halo.visible = false; halo.position.z = -0.8;
    return { area: { left: 0, top: 0, width: 1, height: 1 }, x: 0, y: 0, fan: [], code: '', pack: null, from: { p: new THREE.Vector3(), rot: new THREE.Vector3(), scale: 1 }, field, map, melting: false, slab: null, turn: Math.PI, lift: 0, shrink: 0, drop: 0, rim: 0, tremble: 0, heat: COLD, weight: 0, halo };
  }
  private free(lane: Lane) { for (const b of [...lane.fan, ...(lane.pack ? [lane.pack] : [])]) this.hands.removeBody(b); if (lane.slab) this.hands.dropSlab(lane.slab); this.hands.scene.remove(lane.halo); lane.halo.material.dispose(); lane.map.dispose(); }
  private count(n: number) { while (this.lanes.length > n) { const lane = this.lanes.pop()!; lane.fan.forEach(b => this.throwOff(b)); lane.fan = []; this.free(lane); } while (this.lanes.length < n) this.lanes.push(this.lane()); }
  private place(areas: Rect[]) { areas.forEach((area, i) => { const l = this.lanes[i]; if (!l) return; const at = this.hands.toWorld(area.left + area.width / 2, area.top + area.height / 2); l.area = area; l.x = at.x; l.y = at.y; }); }
  private art(pack: Face) { return this.arts.get(pack.code)!; }
  /** Presses the packs that are needed next. The same pack is only ever made once. */
  private async ready(packs: Face[]) {
    await Promise.all(packs.map(pack => { let job = this.pressing.get(pack.code); if (!job) this.pressing.set(pack.code, job = this.hands.press(pack).then(art => { if (!art) return; if (this.gone) art.dispose(); else this.arts.set(pack.code, art); })); return job; }));
  }
  private throwOff(b: Body) { if (this.hands.calm) { this.hands.removeBody(b); return; } this.leaving.push({ b, v: new THREE.Vector3((Math.random() - 0.5) * 9, 11 + Math.random() * 5, -6), age: 0 }); }
  /** A pack of `scale` 1 fills the lane. */
  private packSize(l: Lane) { const k = this.hands.unit(); return Math.min(l.area.height * k * 0.96 / PACK_H, l.area.width * k * 0.88 / PACK_W); }
  private slabSize(l: Lane) { const k = this.hands.unit(); return l.slab ? Math.min(l.area.height * k * 0.95 / l.slab.height, l.area.width * k * 0.9 / 1.66) : 1; }

  // ---- Before the battle -------------------------------------------------------------------------------------------

  /** Lays the packs of the first rounds in front of every seat that is taken. */
  async lobby(rounds: Face[], measure: () => Rect[], taken: boolean[]) {
    const wish = ++this.wish; await this.ready(rounds.slice(0, FAN)); if (this.gone || wish !== this.wish || this.fighting) return;
    const areas = measure(); if (!areas.length || areas[0].height < 20) return; this.measure = measure;
    this.price = Math.max(0, ...rounds.map(r => r.price)); this.count(areas.length); this.place(areas); let landed = false;
    this.lanes.forEach((l, i) => {
      const show = taken[i] ? rounds.slice(0, FAN) : [], code = show.map(r => r.code).join();
      if (code !== l.code) {
        // Packs that stay in the hand keep their place; only what changed flies out or in.
        const keep = [...l.fan]; l.code = code;
        l.fan = show.map((pack, n) => {
          const same = keep.findIndex(b => b.art === this.arts.get(pack.code)); if (same >= 0) return keep.splice(same, 1)[0];
          const b = this.hands.body(pack, this.art(pack)); b.p.set(l.x + (n - 1) * 0.4, l.y + VIEW * (this.hands.calm ? 0 : 0.95), 0); b.rot.set(-0.5, (i % 2 ? -1 : 1) * 1.4, 0.3); b.scale = this.packSize(l) * 0.8; landed = true; return b;
        });
        keep.forEach(b => this.throwOff(b));
      }
      this.hand(l);
    });
    if (landed) this.hands.sound.whoosh(0.3);
  }
  private hand(l: Lane) {
    const n = l.fan.length, size = this.packSize(l) * (n > 1 ? 0.8 : 0.92);
    // The first pack stands in front; the next ones look out from behind it on either side.
    l.fan.forEach((b, i) => { const side = i === 0 ? 0 : i % 2 ? 1 : -1; b.home.set(l.x + side * size * 0.52 - (n === 2 ? size * 0.2 : 0), l.y + (i ? size * 0.1 : -size * 0.06), i ? -0.7 : 0); b.lean = -side * 0.17; b.toScale = size * (i ? 0.92 : 1); b.front.renderOrder = 200 + (n - i) * 3; b.shade.renderOrder = b.front.renderOrder - 1; b.group.children[1].renderOrder = b.front.renderOrder + 1; });
  }
  /** The page was scrolled: everything on the stage goes along with it. */
  shift(dx: number, dy: number) { if (this.fighting) return; for (const l of this.lanes) { l.x += dx; l.y += dy; for (const b of l.fan) { b.p.x += dx; b.p.y += dy; b.home.x += dx; b.home.y += dy; } } }

  // ---- The battle --------------------------------------------------------------------------------------------------

  /** The page makes way. The packs that lie ready glide to their places in round one. */
  async begin(areas: Rect[], first: Face) {
    // One player alone has nobody to push against: their pack burns over the same light as a single rip.
    ++this.wish; this.fighting = true; this.veiled = false; this.alone = areas.length < 2; if (this.alone) { this.base ??= { heat: this.hands.mood.heat, rise: this.hands.mood.rise }; this.horizon(0.24, 0.42); } if (!this.arts.has(first.code)) { await this.ready([first]); if (this.gone || !this.fighting) return; }
    this.hands.fast = false; this.hands.phase('battle'); this.count(areas.length); this.place(areas);
    for (const l of this.lanes) { l.heat = COLD; l.weight = 0; l.fan.forEach((b, i) => { if (i) this.throwOff(b); }); l.pack = l.fan[0] ?? null; l.fan = []; l.code = ''; if (!l.pack) { l.pack = this.hands.body(first, this.art(first)); l.pack.p.set(l.x, l.y + VIEW, 0); l.pack.rot.set(-0.7, 1.6, 0.35); l.pack.scale = this.packSize(l); } l.from = { p: l.pack.p.clone(), rot: l.pack.rot.clone(), scale: l.pack.scale }; }
    this.hands.sound.clear(); const from = this.hands.mood.immersive;
    void this.hands.tween(this.hands.calm ? 0.2 : 0.7, k => { this.hands.mood.immersive = from + (1 - from) * k; this.glide(k); }, ease.linear);
  }
  /** The same dark room without any players in it: the page lays every card out itself, over the light that also burns under a single pack. */
  dim(price: number) {
    ++this.wish; this.fighting = true; this.alone = true; this.veiled = false; const h = this.hands; h.fast = false; h.phase('battle'); this.count(0); this.base ??= { heat: h.mood.heat, rise: h.mood.rise }; const from = h.mood.immersive;
    void h.tween(h.calm ? 0.2 : 0.7, k => { h.mood.immersive = from + (1 - from) * k; }, ease.linear); this.horizon(0.2 + 0.24 * price, 0.42);
  }
  /** How hot the light at the foot of the room is, and how far up it reaches. */
  horizon(heat: number, rise: number) { const h = this.hands, m = h.mood, a = m.heat, b = m.rise, tide = ++this.tide; void h.tween(h.calm ? 0.2 : 0.7, k => { if (tide !== this.tide) return; m.heat = a + (heat - a) * k; m.rise = b + (rise - b) * k; }, ease.out); }
  /** One card in the middle of everybody's attention: the best one of whoever won. */
  async crown(area: Rect, images: Pictures, tier: Tier, gold: boolean) {
    const h = this.hands, i = TIERS.indexOf(tier); this.dim(0); h.quiet(); this.sweepSlabs(); this.count(1); this.place([area]); const l = this.lanes[0], live = () => !this.gone && this.lanes[0] === l && !!l.slab; let hit = false;
    l.slab = h.slab(images); Object.assign(l, { melting: false, turn: Math.PI, lift: 0, shrink: 0, drop: 0, rim: 0.7, tremble: 0, weight: 0, heat: gold ? 1 : Math.max(0.62, STEPS[i]) }); this.horizon(gold ? 1 : 0.62, gold ? 0.8 : 0.6);
    if (!h.calm) h.sound.breath(0.6);
    await h.tween(h.calm ? 0.3 : 1.25, k => { if (!live()) return; l.turn = Math.PI * 3 * (1 - k); l.lift = Math.sin(k * Math.PI) * 1.1; if (k > 0.72 && !hit) { hit = true; h.sound.hit(gold ? 'epic' : 'rare'); if (!h.calm) { h.mood.shake = gold ? 1 : 0.5; h.burst(l.x, l.y, gold ? 460 : 240, gold ? 7 : 5, gold ? 1 : 0.7); h.shine(l.x, l.y, gold ? 'epic' : 'rare', gold ? 0.9 : 0.55, gold ? 5 : 0.8); } } }, ease.out);
  }
  private glide(k: number) { this.lanes.forEach((l, i) => { const b = l.pack; if (!b) return; const q = ease.inOut(clamp(k * 1.25 - i * 0.25 / this.lanes.length, 0, 1)), f = l.from, size = this.packSize(l); b.p.set(f.p.x + (l.x - f.p.x) * q, f.p.y + (l.y - f.p.y) * q, f.p.z * (1 - q) + (this.hands.calm ? 0 : Math.sin(q * Math.PI) * 0.8)); b.rot.set(f.rot.x * (1 - q), f.rot.y * (1 - q), f.rot.z * (1 - q)); b.scale = f.scale + (size - f.scale) * q; }); }
  resize(areas: Rect[]) { this.place(areas); if (!this.fighting) this.lanes.forEach(l => this.hand(l)); }

  /** One round. `pace` above 1 plays it faster. Resolves when every card lies face up. */
  async round(pack: Face, images: Pictures[], tiers: Tier[], level: number, pace: number, on: { step: (seat: number, tier: number) => void; reveal: (seat: number) => void }) {
    const h = this.hands, { sound, calm } = h, last = tiers.map(t => TIERS.indexOf(t)), top = Math.max(...last), live = () => !this.gone && this.fighting;
    const time = (s: number) => calm ? s * 0.4 : s / pace; this.pace = calm ? 2.5 : pace;
    await this.ready([pack]); if (!live()) return;
    // 1. A pack lands in front of everybody. After the count of three it already lies there.
    const ready = this.lanes.every(l => l.pack && Math.hypot(l.pack.p.x - l.x, l.pack.p.y - l.y) < 0.05);
    this.lanes.forEach((l, i) => {
      if (l.slab) h.dropSlab(l.slab); l.slab = h.slab(images[i]); l.slab.group.visible = false; Object.assign(l, { turn: Math.PI, lift: 0, shrink: 0, drop: 0, rim: 0, tremble: 0, melting: false }); l.field.reset(); l.map.needsUpdate = true;
      if (!l.pack) { l.pack = h.body(pack, this.art(pack)); l.pack.p.set(l.x, l.y + VIEW, 0); l.pack.rot.set(-0.7, (i % 2 ? -1 : 1) * 1.6, 0.35); l.pack.scale = this.packSize(l); }
      const b = l.pack; b.front.onBeforeRender = () => undefined; b.front.renderOrder = b.group.children[1].renderOrder = b.shade.renderOrder = 0; b.v.set(0, 0, 0); l.from = { p: b.p.clone(), rot: b.rot.clone(), scale: b.scale };
      b.skins.forEach(s => { s.uniforms.uHeatMap.value = l.map; s.uniforms.uMelt.value = 1; s.uniforms.uInner.value = 0; s.side = THREE.DoubleSide; s.needsUpdate = true; });
    });
    if (!h.fast) sound.war(level);
    await h.tween(time(ready ? 0.12 : 0.72), k => this.glide(k), ease.linear);
    if (!live()) return; if (!h.fast) { sound.land(); if (!calm) { h.mood.shake = 0.4 + level * 0.2; this.clash = Math.max(this.clash, 0.4); } }
    // 2. They all burn open together, with the same stroke that opens a single pack.
    this.lanes.forEach(l => { l.slab!.group.visible = true; l.melting = true; }); let was = 0; if (!h.fast) sound.torch(true);
    await h.tween(time(1.3), k => { const a = stroke(was), b = stroke(k); this.lanes.forEach(l => l.field.torch(a.u, a.v, b.u, b.v, 0.02)); was = k; sound.torchLevel(1, this.lanes[0]?.field.melted ?? 0); }, ease.linear);
    sound.torch(false); if (!live()) return; if (!h.fast) { sound.catch(); if (!calm) h.mood.shake = 0.5; } this.lanes.forEach(l => { l.field.fire = 1; });
    await h.tween(time(1.1), k => this.lanes.forEach(l => { l.rim = 0.35 * k; }), ease.linear); if (!live()) return;
    this.lanes.forEach(l => { l.melting = false; if (l.pack) h.removeBody(l.pack); l.pack = null; });
    // 3. All of them warm up at once. Whoever stops climbing turns over; the others go on.
    const turning: Promise<void>[] = [];
    for (let i = 0; i <= top; i++) {
      const up = this.lanes.filter((_, n) => last[n] >= i), from = up.map(l => l.heat); this.lanes.forEach((_, n) => { if (last[n] >= i) on.step(n, i); });
      if (!h.fast) { sound.step(i, i === top && last.length ? TIERS[i] : null); if (!calm) { up.forEach(l => h.burst(l.x, l.y, 6 + i * 14, 1 + i * 0.7, STEPS[i])); h.mood.shake = i * 0.18; } }
      await h.tween(time(0.36 + i * 0.1), k => up.forEach((l, n) => { l.heat = from[n] + (STEPS[i] - from[n]) * k; l.rim = 0.4 + 0.45 * k; }), ease.out); if (!live()) return;
      const stop = last.flatMap((t, n) => t === i ? [n] : []); if (stop.length) await h.tween(time(0.16), () => undefined);
      stop.forEach(n => turning.push(this.turnOver(this.lanes[n], TIERS[i], i === top && n === stop[0], time, () => on.reveal(n))));
      if (i < top) { if (!h.fast) sound.strain(i); await h.tween(time(0.4 + i * 0.22 + (stop.length ? 0.35 : 0)), k => this.lanes.forEach((l, n) => { l.tremble = last[n] > i && !calm ? k * (0.4 + i * 0.35) : 0; }), ease.linear); this.lanes.forEach(l => { l.tremble = 0; }); if (!live()) return; }
    }
    await Promise.all(turning);
  }
  private async turnOver(l: Lane, tier: Tier, loud: boolean, time: (s: number) => number, shown: () => void) {
    const h = this.hands, i = TIERS.indexOf(tier), drama = i >= 2 && !h.calm; let hit = false;
    const strike = () => {
      if (hit) return; hit = true; shown(); if (h.fast) return;
      if (loud && i) h.sound.hit(tier); else h.sound.card(tier); if (h.calm) return;
      // The stage has light for one: the best card of the round gets it, and any other rare one still gets its sparks.
      h.mood.shake = 0.25 + i * 0.35; this.clash = Math.max(this.clash, 0.25 + i * 0.25); h.burst(l.x, l.y, 90 + i * 150, 3.4 + i * 1.5, STEPS[i]); if (loud || i >= 2) h.shine(l.x, l.y, tier, [0.26, 0.4, 0.6, 1][i], [0, 0.3, 0.8, 2.4][i]);
    };
    if (l.slab) l.slab.front.uniforms.uHot.value = 1;
    if (drama) { if (!h.fast) h.sound.breath(0.5 + i * 0.1); await h.tween(time(0.5 + i * 0.1), k => { l.turn = Math.PI * (1 - k * 0.48); l.lift = k * 0.9; l.tremble = k; }, ease.inOut); l.tremble = 0; strike(); const from = Math.PI * 0.52, to = i === 3 ? -Math.PI * 2 : 0; await h.tween(time(i === 3 ? 0.95 : 0.42), k => { l.turn = from + (to - from) * k; l.lift = 0.9 * (1 - k); }, ease.out); l.turn = 0; }
    else await h.tween(time(0.75), k => { l.turn = Math.PI * (1 - k); l.lift = Math.sin(k * Math.PI) * 0.8; if (k > 0.5) strike(); }, ease.inOut);
    strike(); void h.tween(time(1), k => { if (l.slab) l.slab.front.uniforms.uHot.value = 1 - k; }, ease.linear);
  }
  /** Pushes the walls. `share`: how much of the pot lies in front of each player. */
  async weigh(share: number[], lead: number, changed: boolean) {
    const h = this.hands, from = this.lanes.map(l => [l.weight, l.heat]), to = share.map(s => 0.62 * Math.tanh(1.7 * (s * share.length - 1)));
    if (!h.fast) { h.sound.push(changed ? 1 : 0.5); if (!h.calm) h.mood.shake = Math.max(h.mood.shake, changed ? 0.6 : 0.3); } this.clash = Math.max(this.clash, changed ? 1 : 0.6);
    await h.tween(h.calm ? 0.2 : 0.62, k => this.lanes.forEach((l, i) => { l.weight = from[i][0] + (to[i] - from[i][0]) * k; l.heat = from[i][1] + ((i === lead ? 0.86 : 0.26) - from[i][1]) * clamp(k, 0, 1); }), ease.back);
  }
  /** The cards of this round go down to the others. */
  async collect(pace: number) { const h = this.hands; h.quiet(); await h.tween(h.calm ? 0.15 : 0.34 / pace, k => this.lanes.forEach(l => { l.drop = k; l.shrink = k; if (l.slab) h.fade(l.slab, 1 - Math.max(0, k - 0.45) / 0.55); }), ease.inOut); this.sweepSlabs(); }
  private sweepSlabs() { for (const l of this.lanes) { if (l.slab) this.hands.dropSlab(l.slab); l.slab = null; l.halo.visible = false; } }
  /** The winner's light takes the whole room. */
  async flood(winner: number, mine: boolean) {
    const h = this.hands; h.fast = false; this.lanes.forEach(l => { if (l.pack) h.removeBody(l.pack); l.pack = null; l.melting = false; }); this.sweepSlabs(); const w = this.lanes[winner]; if (!w) return;
    const from = this.lanes.map(l => [l.weight, l.heat]), x = w.x, y = w.y, heat = mine ? 1 : 0.42; this.clash = 1;
    if (mine) h.sound.hit('epic'); else h.sound.fall(); if (!h.calm) h.mood.shake = mine ? 1 : 0.35;
    if (mine && !h.calm) { h.burst(x, y, 420, 7, 1); h.shine(0, 0.6, 'epic', 0.5, 7); }
    await h.tween(h.calm ? 0.3 : 1.15, k => { this.lanes.forEach((l, i) => { l.weight = i === winner ? from[i][0] + k * k * 9 : from[i][0]; l.heat = from[i][1] + ((i === winner ? heat : 0.2) - from[i][1]) * k; }); w.x = x * (1 - k); w.y = y + (-1.1 - y) * k; }, ease.inOut);
  }
  /** Back to the page. */
  async end() {
    const h = this.hands; h.fast = false; h.quiet(); this.sweepSlabs(); this.lanes.forEach(l => { if (l.pack) h.removeBody(l.pack); l.pack = null; }); const from = h.mood.immersive; this.fighting = false; h.phase('lobby');
    await h.tween(h.calm ? 0.15 : 0.5, k => { if (!this.fighting) h.mood.immersive = from * (1 - k); }, ease.inOut); if (!this.fighting) for (const l of this.lanes) { l.weight = 0; l.heat = COLD; }
  }

  // ---- Frame -------------------------------------------------------------------------------------------------------

  update(dt: number) {
    const h = this.hands, t = h.time, near = 1 - Math.exp(-dt * 6), sweep = h.sweep() * 1.25;
    for (const x of [...this.leaving]) { x.age += dt; x.v.y -= dt * 9; x.b.p.addScaledVector(x.v, dt); x.b.rot.x -= dt * 3; x.b.rot.z += dt * x.v.x * 0.4; x.b.scale *= Math.exp(-dt * 2.4); this.pose(x.b); if (x.age > 0.8) { this.leaving.splice(this.leaving.indexOf(x), 1); h.removeBody(x.b); } }
    this.lanes.forEach((l, n) => {
      for (const b of l.fan) {
        const drift = h.calm ? 0 : 0.05; b.p.x += (b.home.x + Math.sin(t * 0.5 + b.seed) * drift - b.p.x) * near; b.p.y += (b.home.y + Math.cos(t * 0.6 + b.seed) * drift - b.p.y) * near; b.p.z += (b.home.z - b.p.z) * near; b.scale += (b.toScale - b.scale) * near;
        b.rot.x += (h.look.y * 0.18 - b.rot.x) * near; b.rot.y += (h.look.x * 0.32 + (n % 2 ? -0.14 : 0.14) - b.rot.y) * near; b.rot.z += (b.lean - b.rot.z) * near; this.pose(b);
      }
      if (l.pack) { this.pose(l.pack); if (this.veiled) l.pack.group.visible = false; }
      if (l.melting) {
        for (let n = Math.max(1, Math.round(this.pace)); n > 0; n--) l.field.step(dt); l.map.needsUpdate = true; l.pack?.skins.forEach(s => { s.uniforms.uInner.value = Math.min(1, 0.25 + l.field.melted * 2); });
        if (!h.calm && l.pack && !this.veiled) for (let i = l.field.fire ? Math.round(24 / this.lanes.length) : 3; i > 0; i--) { const e = l.field.edge(); if (!e) break; h.ember(l.x + (e.u - 0.5) * PACK_W * l.pack.scale, l.y + (e.v - 0.5) * PACK_H * l.pack.scale, 0.2, (Math.random() - 0.5) * 2, 0.6 + Math.random() * 2.2, Math.random(), 0.03 + Math.random() ** 4 * 0.12, 0.4 + Math.random() * 1.1); }
      }
      const s = l.slab; if (s && this.veiled) s.group.visible = false; l.halo.visible = !!s && s.group.visible;
      if (s) {
        const inside = !!l.pack, size = (inside ? l.pack!.scale * INSIDE : this.slabSize(l)) * (1 - l.shrink * 0.72), old = s.group.scale.x, jolt = () => (Math.random() - 0.5) * l.tremble, float = h.calm || inside ? 0 : Math.sin(t * 1.1 + n * 1.7) * 0.05;
        s.group.scale.setScalar(inside || l.shrink ? size : old + (size - old) * near);
        s.group.position.set(l.x + jolt() * 0.08, l.y + float + jolt() * 0.06 - l.drop * l.area.height * h.unit() * 0.62, l.lift); const lean = inside ? 0 : 1; s.group.rotation.set(h.look.y * 0.14 * lean, l.turn + h.look.x * 0.2 * lean, jolt() * 0.05);
        for (const m of [s.front, s.back]) { m.uniforms.uSweep.value = sweep; m.uniforms.uHeat.value = l.heat; m.uniforms.uRim.value = m === s.back ? l.rim : 0.5 * s.front.uniforms.uHot.value; }
        const scale = Math.max(0.3, s.group.scale.x); l.halo.position.set(l.x, l.y, -0.8); l.halo.scale.set(6.4 * scale, 7.4 * scale, 1); const u = l.halo.material.uniforms, power = (l.melting ? 0.5 : 0.24 + l.heat * 0.34 + l.tremble * 0.25) * (1 - l.shrink); u.uHeat.value = l.melting ? 0.86 : l.heat; u.uPower.value += (power - u.uPower.value) * near;
      }
    });
    // The page can still move while it loads, without anything on the stage changing size.
    if (!this.fighting && this.measure && t - this.looked > 0.25) { this.looked = t; const now = this.measure(); if (now.length === this.lanes.length && now.some((r, i) => { const a = this.lanes[i].area, at = h.toWorld(r.left + r.width / 2, r.top + r.height / 2); return Math.abs(r.width - a.width) + Math.abs(r.height - a.height) > 1 || Math.hypot(at.x - this.lanes[i].x, at.y - this.lanes[i].y) > 0.02; })) this.resize(now); }
    this.light(dt);
  }
  private pose(b: Body) { b.group.position.copy(b.p); b.group.rotation.set(b.rot.x, b.rot.y, b.rot.z); b.group.scale.setScalar(b.scale); b.group.visible = true; }
  private light(dt: number) {
    const h = this.hands, u = this.wall.material.uniforms, { w, h: tall, dpr } = h.view, n = this.lanes.length; this.seen += ((this.alone ? 0 : 1) - this.seen) * (h.calm ? 1 : 1 - Math.exp(-dt * 5)); const mix = h.mood.immersive * this.seen, k = 1 / h.unit(); this.wall.visible = mix > 0.003; if (!this.wall.visible) return;
    this.clash = Math.max(0, this.clash - dt * 1.1); u.uMix.value = mix; if (!n || this.alone) return;
    // Neighbours decide how wide a lane is; with two rows the rows count as well.
    const gap = (axis: 'x' | 'y') => { let d = Infinity; for (const a of this.lanes) for (const b of this.lanes) { const v = Math.abs(a.area[axis === 'x' ? 'left' : 'top'] - b.area[axis === 'x' ? 'left' : 'top']); if (v > 40) d = Math.min(d, v); } return d; }, cx = gap('x'), cy = gap('y');
    u.uCell.value.set(Number.isFinite(cx) ? cx : w, Number.isFinite(cy) ? cy : Number.isFinite(cx) ? cx : tall); u.uView.value.set(w, tall); u.uDpr.value = dpr; u.uTime.value = h.calm ? 0 : h.time; u.uMix.value = mix; u.uClash.value = this.clash; u.uCount.value = n;
    this.lanes.forEach((l, i) => (u.uLane.value as THREE.Vector4[])[i].set(w / 2 + l.x * k, tall / 2 + l.y * k, l.weight, l.heat));
    // Sparks fly off the wall between two neighbours while it is being pushed.
    if (h.calm || !this.fighting || n < 2 || Number.isFinite(cy)) return;
    this.sparks += dt * (5 + this.clash * 110);
    for (; this.sparks >= 1; this.sparks--) { const i = Math.floor(Math.random() * (n - 1)), a = this.lanes[i], b = this.lanes[i + 1], cell = b.x - a.x, x = (a.x + b.x) / 2 + (a.weight - b.weight) / 2 * cell; if (Math.abs(x) > w / k) continue; h.ember(x + (Math.random() - 0.5) * 0.16, (Math.random() - 0.5) * VIEW, -0.3, (Math.random() - 0.5) * (1 + this.clash * 5), 0.4 + Math.random() * 1.4, Math.random(), 0.02 + Math.random() ** 4 * 0.1, 0.4 + Math.random()); }
  }
  dispose() { if (this.base) Object.assign(this.hands.mood, this.base); this.gone = true; this.fighting = false; this.hands.sound.torch(false); ++this.wish; this.leaving.forEach(x => this.hands.removeBody(x.b)); this.leaving = []; this.lanes.forEach(l => this.free(l)); this.lanes = []; this.arts.forEach(t => t.dispose()); this.arts.clear(); this.hands.backScene.remove(this.wall); this.wall.geometry.dispose(); this.wall.material.dispose(); }
}
