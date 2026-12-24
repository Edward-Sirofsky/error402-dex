// What the pack scene and the battle arena share: sizes, easing and the shapes of the things they move.
import * as THREE from 'three';
import type { Pressed } from './relief';
import type { Pack } from '../../../packs/src/types';
import type { Vec3 } from './heat';

export type Phase = 'browse' | 'clearing' | 'sealed' | 'melting' | 'climbing' | 'facedown' | 'turning' | 'shown' | 'selling' | 'tally' | 'lobby' | 'battle';
export type Rect = { left: number; top: number; width: number; height: number };
export type Body = {
  group: THREE.Group; front: THREE.Mesh; shade: THREE.Mesh; skins: THREE.ShaderMaterial[]; art: Pressed; gone: number;
  p: THREE.Vector3; v: THREE.Vector3; home: THREE.Vector3; rot: THREE.Vector3; spin: THREE.Vector3; lean: number;
  scale: number; toScale: number; loose: number; seed: number; radius: number;
  /** Its place in the circle, as a share of one lap, and the place it is moving to. */
  slot: number; toSlot: number;
};
export type Slab = { group: THREE.Group; front: THREE.ShaderMaterial; back: THREE.ShaderMaterial; edge: THREE.MeshBasicMaterial; textures: THREE.Texture[]; height: number };
/** The parts of a pack that can be seen on it. */
export type Face = Pick<Pack, 'code' | 'category' | 'edition' | 'price'>;

export const FOV = 30, VIEW = 10, DEPTH = VIEW / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
export const PACK_W = 2, PACK_H = 3;
/** A card inside its pack is this much smaller than the pack, so that no corner looks out before the metal is gone. */
export const INSIDE = 0.92;
export const ease = { out: (t: number) => 1 - (1 - t) ** 3, inOut: (t: number) => t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2, back: (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2, linear: (t: number) => t };
/** Stands in for a card whose picture is missing. */
export const NO_PICTURE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="960"><rect width="600" height="960" rx="24" fill="#17202c"/><rect x="28" y="28" width="544" height="904" rx="16" fill="none" stroke="#4d6076" stroke-width="3"/><text x="300" y="490" font-family="sans-serif" font-size="36" fill="#d5dee9" text-anchor="middle">No picture yet</text></svg>')}`;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const vec3s = (ramp: Vec3[]) => ramp.map(c => new THREE.Vector3(...c));
