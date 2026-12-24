// The site's third colour is heat, and it runs from the brand blue to its exact opposite, a warm gold: night -> blue -> ice
// -> cream -> gold. The same scale lights every page, colours each pack by price, and tells rarity during an opening.
// It passes through cream on purpose, because a straight blue-to-gold blend turns grey in the middle. Colours are mixed in
// OKLab along a smooth curve instead of from stop to stop, so no edge shows anywhere in a large, slow gradient.
import type { Tier } from '../../../packs/src/types';

export type Vec3 = [number, number, number];
const linear = (v: number) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
const gamma = (v: number) => v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055;
export function toLab(hex: string): Vec3 {
  const [r, g, b] = [1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as Vec3;
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export function fromLab([L, a, b]: Vec3): Vec3 {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(v => gamma(Math.min(1, Math.max(0, v)))) as Vec3;
}

/** Nine evenly spaced colours, cold to hot. The first is close to the page, so the glow has no visible border. */
export const DARK = ['#070a12', '#0d2850', '#1c5aa6', '#4c95e4', '#b4d6f6', '#fbead0', '#f3cb8e', '#e2a552', '#cd8a2c'].map(toLab);
// On white the light works like dyed silk: it takes colour away instead of adding brightness, so the middle is a full blue.
export const LIGHT = ['#d9ecfe', '#9ccdfd', '#3795f5', '#0056d8', '#3d9af8', '#fdebc8', '#f3c876', '#e2a03a', '#c97e14'].map(toLab);
/** The wooden look: dark walnut, embers and amber, and a cream edge where the light is hottest. */
export const EMBER = ['#0c0705', '#321108', '#6e240b', '#b2470f', '#e07b2b', '#f4ad6c', '#fbd3a6', '#feebd3', '#fff7ec'].map(toLab);
export const PAGE = { dark: '#070709', light: '#f6fafe', ember: '#0a0605' };
/** Which look is showing, as numbers that can move smoothly from one to another. ember only counts while dark is 1. */
export type Shade = { dark: number; ember: number };
const mixed = (a: Vec3[], b: Vec3[], t: number) => t <= 0 ? a : t >= 1 ? b : a.map((v, n) => v.map((c, k) => c + (b[n][k] - c) * t) as Vec3);
export const rampOf = ({ dark, ember }: Shade): Vec3[] => mixed(LIGHT, mixed(DARK, EMBER, ember), dark);
const pages = { dark: [toLab(PAGE.dark)], light: [toLab(PAGE.light)], ember: [toLab(PAGE.ember)] };
export const pageOf = ({ dark, ember }: Shade): Vec3 => mixed(pages.light, mixed(pages.dark, pages.ember, ember), dark)[0];

export function heatColour(heat: number, ramp: Vec3[] = DARK): string {
  const last = ramp.length - 1, x = Math.min(1, Math.max(0, heat)) * last, i = Math.min(last - 1, Math.floor(x)), f = x - i;
  const p = [ramp[Math.max(0, i - 1)], ramp[i], ramp[i + 1], ramp[Math.min(last, i + 2)]];
  const w = [(1 - f) ** 3, 3 * f ** 3 - 6 * f * f + 4, -3 * f ** 3 + 3 * f * f + 3 * f + 1, f ** 3];
  return `rgb(${fromLab([0, 1, 2].map(c => p.reduce((sum, v, n) => sum + v[c] * w[n], 0) / 6) as Vec3).map(v => Math.round(v * 255)).join(' ')})`;
}
export const TIER_HEAT: Record<Tier, number> = { common: 0.3, uncommon: 0.5, rare: 0.74, epic: 1 };
export const TIER_NAME: Record<Tier, string> = { common: 'Common', uncommon: 'Uncommon', rare: 'Rare', epic: 'Epic' };
/** $25 is cold and $5,000 is white-hot, evenly spaced by ratio because prices roughly double from pack to pack. */
export const priceHeat = (price: number) => Math.min(1, Math.max(0, Math.log(Math.max(1, price) / 25) / Math.log(200)));

/** Glowing steel, from char over ember red and orange to white. Light, not paint: the caller turns it into screen colours. */
export const FORGE_GLSL = `
vec3 forge(float t){
  vec3 c=mix(vec3(.016,.005,.003),vec3(.42,.050,.004),smoothstep(.10,.34,t)); c=mix(c,vec3(1.10,.27,.018),smoothstep(.30,.58,t));
  c=mix(c,vec3(1.55,.74,.14),smoothstep(.56,.82,t)); return mix(c,vec3(2.1,1.55,.86),smoothstep(.82,1.,t));
}`;
export const RAMP_GLSL = `
uniform vec3 uRamp[9];
vec3 heatLab(float t){
  float x=clamp(t,0.,1.)*8.; int i=int(min(floor(x),7.)); float f=x-float(i), g=1.-f;
  return (uRamp[max(i-1,0)]*g*g*g+uRamp[i]*(3.*f*f*f-6.*f*f+4.)+uRamp[i+1]*(-3.*f*f*f+3.*f*f+3.*f+1.)+uRamp[min(i+2,8)]*f*f*f)/6.;
}
vec3 labToRgb(vec3 c){
  float l=c.x+.3963377774*c.y+.2158037573*c.z, m=c.x-.1055613458*c.y-.0638541728*c.z, s=c.x-.0894841775*c.y-1.291485548*c.z;
  l=l*l*l; m=m*m*m; s=s*s*s;
  vec3 v=clamp(vec3(4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s),0.,1.);
  return mix(v*12.92,1.055*pow(max(v,vec3(1e-5)),vec3(1./2.4))-.055,step(vec3(.0031308),v));
}
vec3 ramp(float t){ return labToRgb(heatLab(t)); }
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return noise(p)*.55+noise(p*2.1+7.)*.3+noise(p*4.3+3.)*.15;}
`;
