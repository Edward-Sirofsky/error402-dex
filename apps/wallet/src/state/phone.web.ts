// A stand-in for looking at the screens in a browser while building the app. A browser cannot keep a secret the way a phone
// can, so this never becomes part of a release: it refuses to start outside development.
import type { Device } from '../core/device';
if (!__DEV__) throw new Error('The 402 wallet only runs on a phone.');
const box = (start: string) => ({ get: async (n: string) => localStorage.getItem(start + n), set: async (n: string, v: string) => localStorage.setItem(start + n, v), drop: async (n: string) => localStorage.removeItem(start + n) });
export const phone: Device = {
  random: n => crypto.getRandomValues(new Uint8Array(n)), uptime: () => performance.timeOrigin % 1e9 + performance.now(),
  async stretch(p, s, rounds, length) { const key = await crypto.subtle.importKey('raw', p.slice(), 'PBKDF2', false, ['deriveBits']); return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt: s.slice(), iterations: rounds }, key, length * 8)); },
  secret: box('preview.'), guarded: { kind: async () => 'finger', ...box('preview.owner.') },
};
export const shield = (): void => {};
