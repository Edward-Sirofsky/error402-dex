// The browser behind core/device.ts of the phone wallet. Everything is kept in the extension's own storage, which no website
// can read. A browser has no security chip, so the vault rests on the password alone (see password.ts).
import type { Device } from '../../../wallet/src/core/device';
const box = { get: async (name: string) => { const v = (await chrome.storage.local.get(name))[name] as unknown; return typeof v === 'string' ? v : null; }, set: (name: string, value: string) => chrome.storage.local.set({ [name]: value }), drop: (name: string) => chrome.storage.local.remove(name) };
export const phone: Device = {
  random: length => crypto.getRandomValues(new Uint8Array(length)), uptime: () => Date.now(),
  async stretch(password, salt, rounds, length) { const key = await crypto.subtle.importKey('raw', password.slice(), 'PBKDF2', false, ['deriveBits']); return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-512', salt: salt.slice(), iterations: rounds }, key, length * 8)); },
  secret: box, guarded: { kind: async () => null, get: async () => null, set: async () => { throw new Error('Not in a browser.'); }, drop: async () => {} },
};
export const shield = (): void => {};
/** By default the script on our website could read the extension's storage too. It never needs to, so it is shut out. */
export const shut = (): Promise<unknown> => Promise.all([chrome.storage.local, chrome.storage.session].map(s => s.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' }))).catch(() => {});
