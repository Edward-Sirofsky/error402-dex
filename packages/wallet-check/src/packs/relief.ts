// The body of every pack, pressed once on the graphics card before it is shown: the ridges of its kind, the raised
// lettering, and the crimped ends. Heights go in, slopes come out, together with how uneven each spot is. That last number
// survives when a pack is drawn small, so ridges finer than a pixel turn into an even sheen instead of flickering.
import * as THREE from 'three';
import { loadDisplayFont, packArt } from './art';
import type { Face } from './common';
import allStar from './relief/all-star.webp';
import arches from './relief/arches.webp';
import baseball from './relief/baseball.webp';
import basketball from './relief/basketball.webp';
import dragonBall from './relief/dragon-ball.webp';
import football from './relief/football.webp';
import lorcana from './relief/lorcana.webp';
import onePiece from './relief/one-piece.webp';
import riftbound from './relief/riftbound.webp';
import soccer from './relief/soccer.webp';
import watches from './relief/watches.webp';

/** The engraving on each kind of pack. Ornaments only: nothing on them belongs to a card maker. */
export const PLATES: Record<string, string> = { 'Pokémon': arches, 'One Piece': onePiece, Sports: allStar, Watches: watches, 'Dragon Ball': dragonBall, Lorcana: lorcana, Riftbound: riftbound };
/** Sports packs show the ball of their own sport; mixed ones a star. */
export const SPORT_PLATES: Record<string, string> = { Soccer: soccer, Baseball: baseball, Basketball: basketball, Football: football };
export const plateFor = (pack: Pick<Face, 'category' | 'edition'>): string | undefined => (pack.category === 'Sports' && SPORT_PLATES[pack.edition]) || PLATES[pack.category];
/** Packs of plain ridges have no motif in the middle for the colour to gather around, so there it rises from the foot. */
export const plain = (pack: Pick<Face, 'category' | 'edition'>) => { const plate = plateFor(pack); return !plate || plate === arches; };
/** The ends of a pack: where the seal begins, how many ribs it has, and how deep its teeth are cut. All as shares of the pack. */
export const SEAL = { at: 0.068, ribs: 40, teeth: 32, bite: 0.0105 };
/** Height of the lettering over the plate, in pack units (a pack is 2 wide and 3 high). */
export const RAISED = 0.052;

const plates = new Map<string, Promise<THREE.Texture | null>>();
/** The picture for a pack, or null when it has none or it does not arrive. Then the pack has ridges alone. */
function loadPlate(pack: Face): Promise<THREE.Texture | null> {
  const src = plateFor(pack); if (!src) return Promise.resolve(null);
  let plate = plates.get(src);
  if (!plate) {
    const image = new Image(); image.src = src;
    plate = image.decode().then(() => {
      const t = new THREE.Texture(image); t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t;
    }).catch(() => { plates.delete(src); return null; });
    plates.set(src, plate);
  }
  return Promise.race([plate, new Promise<null>(done => { setTimeout(done, 5000, null); })]);
}
/** Everything a pack is pressed from, fetched before it is needed. */
export const loadPack = (pack: Face) => Promise.all([loadPlate(pack), loadDisplayFont()]).then(([plate]) => plate);

const quad = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const head = 'precision highp float; varying vec2 vUv; ';
const blurFragment = `${head} uniform sampler2D uFrom; uniform vec2 uStep; void main(){ vec4 sum=vec4(0.); float all=0.; for(int i=-12;i<=12;i++){ float x=float(i)/12.*2.5, w=exp(-.5*x*x); sum+=texture2D(uFrom,vUv+uStep*float(i)/12.*2.5)*w; all+=w; } gl_FragColor=sum/all; }`;
const heightFragment = `${head}
uniform sampler2D uPlate, uSoft, uMask, uEdge, uWide; uniform float uHas;
const float TAU=6.2831853;
float bump(float x,float c,float w){ x=(x-c)/w; return exp(-x*x); }
float hash(float n){ return fract(sin(n*91.345)*47453.5453); }
float grain(float x){ float i=floor(x), f=fract(x); return mix(hash(i),hash(i+1.),f*f*(3.-2.*f)); }
// Which ridge a point lies on; every whole number is one crest. They rise like arches from below the pack.
float lines(vec2 p){ return length(p-vec2(0.,-2.05))*15.; }
// One ridge in section: a round back with a fine double line engraved along its crest, a thin wire in the groove beside it,
// and the marks of the tool that cut it. Every sixth stands a little prouder, so the whole plate rises and falls.
vec2 ridge(float f){
  float d=abs(fract(f)-.5)*2., back=sqrt(max(0.,1.-pow(1.-d,2.6))), swell=.5+.5*cos(f/6.*TAU);
  float line=bump(d,.80,.055), wire=bump(d,.0,.085), marks=(grain(f*17.)-.5)*.6+(grain(f*41.+7.)-.5)*.4;
  return vec2(back*(.80+.2*swell)-line*.17+wire*.30+marks*.055,swell);
}
// The picture sits a little below the middle, clear of the name.
vec2 onPlate(vec2 v){ return (v-vec2(.5,.455))/1.05+.5; }
float plate(vec2 v){
  vec2 at=onPlate(v), t=1./vec2(1152.,1728.); float sum=texture2D(uPlate,at).r*4.;
  sum+=(texture2D(uPlate,at+vec2(t.x,0.)).r+texture2D(uPlate,at-vec2(t.x,0.)).r+texture2D(uPlate,at+vec2(0.,t.y)).r+texture2D(uPlate,at-vec2(0.,t.y)).r)*2.;
  sum+=texture2D(uPlate,at+t).r+texture2D(uPlate,at-t).r+texture2D(uPlate,at+vec2(t.x,-t.y)).r+texture2D(uPlate,at+vec2(-t.x,t.y)).r; return sum/16.;
}
void main(){
  float mask=texture2D(uMask,vUv).r, edge=texture2D(uEdge,vUv).r, wide=texture2D(uWide,vUv).r, end=min(vUv.y,1.-vUv.y);
  float body=smoothstep(${SEAL.at.toFixed(4)}+.012,${SEAL.at.toFixed(4)}+.022,end), pad=clamp(wide*4.2,0.,1.), calm=1.-.96*pad;
  float h, cavity;
  if(uHas>.5){
    // Fine lines keep their depth; the large shapes are lifted much further, so a ball looks round.
    float fine=plate(vUv), broad=texture2D(uSoft,onPlate(vUv)).r;
    h=(fine*.0235+(broad-.45)*.17*(1.-.8*pad))*body*calm; cavity=clamp(.62+(fine-broad)*1.25,0.,1.);
  } else {
    vec2 r=ridge(lines((vUv-.5)*vec2(2.,3.)));
    h=(r.x*.0215+r.y*.011)*body*calm; cavity=clamp(r.x*1.02+.04,0.,1.);
  }
  // Lettering: a wall and a broad chamfer on top of it.
  float wall=smoothstep(.04,.96,mask), chamfer=clamp((edge-.46)*2.05,0.,1.);
  h=mix(h,.012,pad*.55*body); h+=wall*.026+chamfer*(2.-chamfer)*.026;
  // The seal: a rounded bead where the body ends, then pressed ribs up to the cut.
  h+=bump(end,${SEAL.at.toFixed(4)}+.011,.0058)*.024;
  float seal=smoothstep(${SEAL.at.toFixed(4)}+.004,${SEAL.at.toFixed(4)}-.002,end), rib=.5+.5*cos(vUv.x*${SEAL.ribs}.*TAU);
  h+=seal*(pow(rib,.8)*.0125-.004)*smoothstep(.0,.012,min(vUv.x,1.-vUv.x));
  gl_FragColor=vec4(h*10.,mix(1.,cavity,body*calm)*mix(1.,.42+.58*rib,seal),pad,wall);
}`;
const slopeFragment = `${head}
uniform sampler2D uHeight, uMask; uniform vec2 uTexel; uniform float uMode;
float at(float x,float y){ return texture2D(uHeight,vUv+uTexel*vec2(x,y)).r*.1; }
void main(){
  vec4 here=texture2D(uHeight,vUv);
  if(uMode>.5){ vec3 ink=texture2D(uMask,vUv).rgb; gl_FragColor=vec4(here.a,here.g,here.b,.5+.5*(ink.g-ink.b)); return; }
  float gx=(at(1.,1.)+2.*at(1.,0.)+at(1.,-1.)-at(-1.,1.)-2.*at(-1.,0.)-at(-1.,-1.))/8., gy=(at(1.,1.)+2.*at(0.,1.)+at(-1.,1.)-at(1.,-1.)-2.*at(0.,-1.)-at(-1.,-1.))/8.;
  vec2 s=vec2(gx/(2.*uTexel.x),gy/(3.*uTexel.y)); s*=min(1.,2.4/max(length(s),1e-4));
  gl_FragColor=vec4(s,here.r*.1,dot(s,s));
}`;

/** What the metal shader reads: slopes, height and unevenness in one picture; lettering, shade and the smooth pad around the letters in another. */
export type Side = { slopes: THREE.Texture; parts: THREE.Texture; dispose: () => void };
/** The reverse is the same for every pack and belongs to the press. */
export type Pressed = { front: Side; back: Side; dispose: () => void };

export class Press {
  private scene = new THREE.Scene(); private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private blur = this.material(blurFragment, { uFrom: null, uStep: new THREE.Vector2() });
  private height = this.material(heightFragment, { uPlate: null, uSoft: null, uMask: null, uEdge: null, uWide: null, uHas: 0 });
  private slope = this.material(slopeFragment, { uHeight: null, uMask: null, uTexel: new THREE.Vector2(), uMode: 0 });
  private fine: boolean; private exact: boolean; private reverse: Side | null = null;
  constructor(private renderer: THREE.WebGLRenderer) { this.scene.add(this.quad); this.quad.frustumCulled = false; this.exact = renderer.extensions.has('EXT_color_buffer_float'); this.fine = this.exact || renderer.extensions.has('EXT_color_buffer_half_float'); }

  private material(fragmentShader: string, uniforms: Record<string, unknown>) { return new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: quad, fragmentShader, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, value]) => [k, { value }])) }); }
  private target(w: number, h: number, exact: boolean, keep = false) {
    return new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, type: exact && this.fine ? THREE.HalfFloatType : THREE.UnsignedByteType, generateMipmaps: keep, minFilter: keep ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, magFilter: THREE.LinearFilter, anisotropy: keep ? Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) : 1 });
  }
  private draw(material: THREE.ShaderMaterial, values: Record<string, unknown>, to: THREE.WebGLRenderTarget) {
    for (const [k, v] of Object.entries(values)) material.uniforms[k].value = v;
    this.quad.material = material; this.renderer.setRenderTarget(to); this.renderer.render(this.scene, this.camera);
  }
  /** `spread`: how far the blur reaches, as a share of the pack's width. */
  private soften(from: THREE.Texture, spread: number, w: number, bin: THREE.WebGLRenderTarget[]) {
    const h = w * 1.5, a = this.target(w, h, true), b = this.target(w, h, true); bin.push(a, b);
    this.draw(this.blur, { uFrom: from, uStep: new THREE.Vector2(spread, 0) }, a); this.draw(this.blur, { uFrom: a.texture, uStep: new THREE.Vector2(0, spread / 1.5) }, b); return b.texture;
  }
  /** Lets the graphics card get ready for the pressing by itself. Drawing before that works too, but then the page waits for it. */
  prepare(): Promise<void> {
    const paper = this.target(4, 4, true), all = new THREE.Group().add(...[this.blur, this.height, this.slope].map(m => new THREE.Mesh(this.quad.geometry, m)));
    this.renderer.setRenderTarget(paper); const done = this.renderer.compileAsync(all, this.camera); this.renderer.setRenderTarget(null);
    return done.then(() => paper.dispose(), () => paper.dispose());
  }
  /** Every pack has the same back, so it is pressed once. True if that was now. */
  pressBack(pack: Face): boolean { if (this.reverse) return false; this.reverse = this.side(pack, null, 768, true); return true; }
  /** `width` in pixels: as large as the pack will ever be drawn. */
  press(pack: Face, plate: THREE.Texture | null, width: number): Pressed {
    this.pressBack(pack);
    const front = this.side(pack, plate, width, false); plate?.dispose(); // frees its copy on the graphics card; the picture itself stays ready
    return { front, back: this.reverse!, dispose: front.dispose };
  }
  private side(pack: Face, plate: THREE.Texture | null, w: number, behind: boolean): Side {
    const h = w * 1.5, texel = new THREE.Vector2(1 / w, 1 / h), bin: THREE.WebGLRenderTarget[] = [], r = this.renderer;
    const ink = new THREE.CanvasTexture(packArt(pack, w, behind)); ink.generateMipmaps = false; ink.minFilter = THREE.LinearFilter;
    r.resetState();
    const mask = this.soften(ink, 0.0017, w, bin), edge = this.soften(ink, 0.0062, w, bin), wide = this.soften(ink, 0.022, w / 4, bin), soft = plate && this.soften(plate, 0.0165, w / 4, bin);
    const high = this.target(w, h, true); bin.push(high);
    if (this.exact) { high.texture.type = THREE.FloatType; high.texture.minFilter = high.texture.magFilter = THREE.NearestFilter; }
    this.draw(this.height, { uPlate: plate, uSoft: soft, uMask: mask, uEdge: edge, uWide: wide, uHas: plate ? 1 : 0 }, high);
    const slopes = this.target(w, h, true, true), parts = this.target(w, h, false, true);
    this.draw(this.slope, { uHeight: high.texture, uTexel: texel, uMode: 0 }, slopes); this.draw(this.slope, { uMask: mask, uMode: 1 }, parts);
    r.setRenderTarget(null); r.resetState(); bin.forEach(t => t.dispose()); ink.dispose();
    return { slopes: slopes.texture, parts: parts.texture, dispose: () => { slopes.dispose(); parts.dispose(); } };
  }
  dispose() { this.reverse?.dispose(); this.reverse = null; this.quad.geometry.dispose(); [this.blur, this.height, this.slope].forEach(m => m.dispose()); }
}
