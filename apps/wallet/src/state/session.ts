// Who is in front of the phone. While the app is open it only knows the public addresses. The key that opens the phrase is
// asked for again for every payment, is used once, and is erased straight afterwards.
import { AppState } from 'react-native';
import { WalletError, wipe, type Bio } from '../core/device';
import type { Addresses, Keys } from '../core/keys';
import { createVault, pauseAfter } from '../core/vault';
import type { Saved } from '../net/address';
import { isNet } from '../net/networks';
import { phone, shield } from './phone';
import { kept, store } from './store';

export const vault = createVault(phone);
/** Ember has to be earned, see spent.ts. */
export type Look = 'dark' | 'light' | 'ember';
export type Ask = { why: string; /** Payments show the 402 moment, everything else just asks who is there. */ pay: boolean; done: (key: Uint8Array) => void; closed: () => void };
type State = { phase: 'loading' | 'welcome' | 'locked' | 'open'; me: Addresses | null; bio: Bio; bioOn: boolean; look: Look; lockAfter: number; written: boolean; /** Just made: the words should be written down now. */ fresh: boolean; saved: Saved[]; ask: Ask | null; covered: boolean; broken: string | null };
export const LOCK_CHOICES = [0, 60_000, 300_000] as const;
const isSaved = (v: unknown) => Array.isArray(v) && v.every(s => typeof s?.name === 'string' && typeof s?.address === 'string' && isNet(s?.chain));
export const session = store<State>({ phase: 'loading', me: null, bio: null, bioOn: kept.read('bioOn', false), look: kept.read<Look>('look', 'dark', v => v === 'dark' || v === 'light' || v === 'ember'), lockAfter: kept.read<number>('lockAfter', 60_000, v => (LOCK_CHOICES as readonly unknown[]).includes(v)), written: kept.read('written', false), fresh: false, saved: kept.read<Saved[]>('saved', [], isSaved), ask: null, covered: false, broken: null });

export async function start(): Promise<void> {
  shield();
  try { const [there, bio] = await Promise.all([vault.exists(), vault.bio.kind().catch(() => null)]); session.set({ phase: there ? 'locked' : 'welcome', bio }); }
  catch (error) { session.set({ broken: error instanceof Error ? error.message : 'Your wallet did not open.' }); }
}
const enter = async (key: Uint8Array) => { try { session.set({ me: await vault.addresses(key), phase: 'open' }); } finally { wipe(key); } };
export const unlockByPin = async (pin: string): Promise<void> => enter(await vault.keyByPin(pin));
export const unlockByBio = async (): Promise<void> => enter(await vault.keyByBio('Open your wallet'));
export function lock(): void { session.get().ask?.closed(); if (session.get().phase === 'open') session.set({ phase: 'locked', me: null, ask: null }); }
/** Makes a new or restored wallet and opens it. The caller wipes the entropy. */
export async function make(entropy: Uint8Array, pin: string, written: boolean, bio: boolean): Promise<void> {
  const me = await vault.create(entropy, pin); kept.write('written', written); for (const old of ['saved', 'log', 'added', 'nfts', 'nfts.from']) kept.drop(old); setBioOn(false);
  // Turning on the face or finger can be refused by the phone or its owner. The wallet is already safe then, and the PIN works.
  if (bio) await turnOnBio(() => vault.keyByPin(pin)).catch(() => {}); session.set({ me, written, fresh: !written, saved: [], phase: 'open' });
}
export async function turnOnBio(open: () => Promise<Uint8Array>): Promise<void> { const key = await open(); try { await vault.bio.on(key); setBioOn(true); } finally { wipe(key); } }
export async function turnOffBio(): Promise<void> { await vault.bio.off(); setBioOn(false); }
export async function remove(): Promise<void> { await vault.remove(); for (const old of ['saved', 'log', 'added', 'nfts', 'nfts.from', 'written', 'bioOn']) kept.drop(old); try { localStorage.removeItem('error402-open-swaps'); } catch { /* nothing there */ } session.set({ phase: 'welcome', me: null, saved: [], written: false, bioOn: false, ask: null }); }

/** Asks for the owner's face, finger or PIN and gives the key to `use`. It is erased whatever happens. */
export async function withOwner<T>(why: string, pay: boolean, use: (key: Uint8Array) => Promise<T>): Promise<T> {
  if (session.get().ask) throw new WalletError('Finish the open request first.', 'closed');
  const key = await new Promise<Uint8Array>((ok, no) => session.set({ ask: { why, pay, done: k => { session.set({ ask: null }); ok(k); }, closed: () => { session.set({ ask: null }); no(new WalletError('You closed this, so nothing was signed.', 'closed')); } } }));
  try { return await use(key); } finally { wipe(key); }
}
export const withKeys = <T,>(key: Uint8Array, use: (keys: Keys) => Promise<T>): Promise<T> => vault.withKeys(key, use);
export function setBioOn(on: boolean): void { kept.write('bioOn', on); session.set({ bioOn: on }); }
export function setLook(look: Look): void { kept.write('look', look); session.set({ look }); }
export function setLockAfter(ms: number): void { kept.write('lockAfter', ms); session.set({ lockAfter: ms }); }
export function setWritten(): void { kept.write('written', true); session.set({ written: true }); }
export function save(entry: Saved): void { const saved = [...session.get().saved.filter(s => !(s.chain === entry.chain && s.address === entry.address)), entry].slice(-60); kept.write('saved', saved); session.set({ saved }); }
export function forget(entry: Saved): void { const saved = session.get().saved.filter(s => s !== entry); kept.write('saved', saved); session.set({ saved }); }
export { pauseAfter };

/** Locks the wallet after some time in the background, and covers it while other apps are chosen. */
let left: number | null = null;
AppState.addEventListener('change', state => {
  if (state === 'active') { const away = left === null ? 0 : phone.uptime() - left; if (left !== null && (away < 0 || away >= session.get().lockAfter)) lock(); left = null; session.set({ covered: false }); void vault.bio.kind().then(bio => { if (bio !== session.get().bio) session.set({ bio }); }, () => {}); }
  else { if (state === 'background') left ??= phone.uptime(); session.set({ covered: true }); }
});
