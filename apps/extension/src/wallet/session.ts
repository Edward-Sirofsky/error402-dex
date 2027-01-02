// Who is in front of the browser. Stands in for the phone's session.ts and offers the same things to the shared code. The
// password opens the vault; until it locks again, the key to it is only kept in the browser's memory, never on the disk. With
// "ask every time" switched on not even that: then only the public addresses stay, and each payment needs the password.
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import { WalletError, wipe } from '../../../wallet/src/core/device';
import type { Addresses, Keys } from '../../../wallet/src/core/keys';
import { createVault, pauseAfter } from '../../../wallet/src/core/vault';
import type { Saved } from '../../../wallet/src/net/address';
import { isNet } from '../../../wallet/src/net/networks';
import { kept, store } from '../../../wallet/src/state/store';
import { phone, shut } from './device';
import { clean, LOCK_ALARM, OPEN, SITES_KEY, type Open } from './keep';
import { BY_PASSWORD } from './password';

export const vault = createVault(phone, BY_PASSWORD);
export type Look = 'dark' | 'light' | 'ember';
export type Ask = { why: string; pay: boolean; done: (key: Uint8Array) => void; closed: () => void };
type State = { phase: 'loading' | 'welcome' | 'locked' | 'open'; me: Addresses | null; bio: null; bioOn: false; look: Look; lockAfter: number; /** The password for every payment. */ strict: boolean; written: boolean; fresh: boolean; saved: Saved[]; ask: Ask | null; covered: boolean; broken: string | null };
export const LOCK_CHOICES = [5 * 60_000, 15 * 60_000, 60 * 60_000] as const;
const isSaved = (v: unknown) => Array.isArray(v) && v.every(s => typeof s?.name === 'string' && typeof s?.address === 'string' && isNet(s?.chain)), isLook = (v: unknown) => v === 'dark' || v === 'light' || v === 'ember';
export const session = store<State>({ phase: 'loading', me: null, bio: null, bioOn: false, look: kept.read<Look>('look', 'dark', isLook), lockAfter: kept.read<number>('lockAfter', LOCK_CHOICES[1], v => (LOCK_CHOICES as readonly unknown[]).includes(v)), strict: kept.read('strict', false, v => typeof v === 'boolean'), written: kept.read('written', false), fresh: false, saved: kept.read<Saved[]>('saved', [], isSaved), ask: null, covered: false, broken: null });

const memory = () => chrome.storage.session, read = async (): Promise<Open | null> => clean((await memory().get(OPEN))[OPEN]);
/** The key while the wallet is open, if it may be kept at all. */
let held: string | null = null, until = 0, told = 0;
const hold = async (o: Open | null) => { held = o?.key ?? null; until = o?.until ?? 0; if (o) { told = Date.now(); await memory().set({ [OPEN]: o }); await chrome.alarms.create(LOCK_ALARM, { when: o.until + 500 }); } else { await memory().remove(OPEN); await chrome.alarms.clear(LOCK_ALARM); } };
const show = (o: Open | null) => { const s = session.get(); if (o) { held = o.key; until = o.until; if (s.phase !== 'open' || s.me?.evm !== o.me.evm) session.set({ phase: 'open', me: o.me }); } else { held = null; until = 0; if (s.phase === 'open') { s.ask?.closed(); session.set({ phase: 'locked', me: null, ask: null }); } } };

export async function start(): Promise<void> {
  void shut();
  try { const there = await vault.exists(), open = there ? await read() : null; if (open) { show(open); await hold({ ...open, until: Date.now() + session.get().lockAfter }); } else session.set({ phase: there ? 'locked' : 'welcome' }); }
  catch (error) { session.set({ broken: error instanceof Error ? error.message : 'Your wallet did not open.' }); }
}
const enter = async (key: Uint8Array, strict = session.get().strict) => { try { const me = await vault.addresses(key), o: Open = { key: strict ? null : bytesToHex(key), me, until: Date.now() + session.get().lockAfter }; await hold(o); show(o); } finally { wipe(key); } };
export const unlock = async (password: string): Promise<void> => enter(await vault.keyByPin(password));
export function lock(): void { void hold(null); show(null); }
/** Somebody is using the wallet, so it stays open a little longer. */
export function touch(): void { const { phase, me, lockAfter } = session.get(); if (phase !== 'open' || !me) return; if (Date.now() >= until) { lock(); return; } until = Date.now() + lockAfter; if (Date.now() - told > 15_000) void hold({ key: held, me, until }); }
export const late = (): void => { if (session.get().phase === 'open' && Date.now() >= until) lock(); };
/** Another window of the extension opened or locked it, or the alarm did. */
export function follow(): void { chrome.storage.session.onChanged.addListener(c => { if (OPEN in c) show(clean(c[OPEN]!.newValue)); }); chrome.storage.local.onChanged.addListener(c => { if ('402.vault' in c) { if (c['402.vault']!.newValue === undefined) { void hold(null); session.set({ phase: 'welcome', me: null, ask: null, saved: [], written: false }); } else if (session.get().phase === 'welcome') void start(); } }); }

/** Makes a new or restored wallet and opens it. The caller wipes the entropy. */
export async function make(entropy: Uint8Array, password: string, written: boolean): Promise<void> {
  const me = await vault.create(entropy, password); kept.write('written', written); for (const old of ['saved', 'log', 'added', 'nfts', 'nfts.from']) kept.drop(old); await chrome.storage.local.remove(SITES_KEY);
  const key = await vault.keyByPin(password); session.set({ written, fresh: !written, saved: [] }); await enter(key); if (session.get().me?.evm !== me.evm) throw new WalletError('The wallet was not stored correctly. Remove it and try again.');
}
export async function remove(): Promise<void> { await vault.remove(); await hold(null); await chrome.storage.local.remove(SITES_KEY); for (const old of ['saved', 'log', 'added', 'nfts', 'nfts.from', 'written']) kept.drop(old); try { localStorage.removeItem('error402-open-swaps'); } catch { /* nothing there */ } session.set({ phase: 'welcome', me: null, saved: [], written: false, fresh: false, ask: null }); }

const byPassword = (why: string, pay: boolean) => new Promise<Uint8Array>((ok, no) => session.set({ ask: { why, pay, done: k => { session.set({ ask: null }); ok(k); }, closed: () => { session.set({ ask: null }); no(new WalletError('You closed this, so nothing was signed.', 'closed')); } } }));
/** Gives the key to `use` and erases it whatever happens. A payment was confirmed on the screen before this is called; everything that could give the wallet away asks for the password every time. */
export async function withOwner<T>(why: string, pay: boolean, use: (key: Uint8Array) => Promise<T>): Promise<T> {
  if (session.get().ask) throw new WalletError('Finish the open request first.', 'closed'); late(); if (session.get().phase !== 'open') throw new WalletError('The wallet is locked. Nothing was signed.', 'closed');
  const key = pay && held && !session.get().strict ? hexToBytes(held) : await byPassword(why, pay); touch(); try { return await use(key); } finally { wipe(key); }
}
export const withKeys = <T,>(key: Uint8Array, use: (keys: Keys) => Promise<T>): Promise<T> => vault.withKeys(key, use);
/** Switching it on forgets the key at once. Switching it off needs the password, because it makes paying easier. */
export async function setStrict(on: boolean): Promise<void> { const { me } = session.get(); if (!me) return; if (on) { kept.write('strict', true); session.set({ strict: true }); await hold({ key: null, me, until }); } else await withOwner('Pay without the password', false, async key => { kept.write('strict', false); session.set({ strict: false }); await enter(key.slice(), false); }); }
export function setLook(look: Look): void { kept.write('look', look); session.set({ look }); }
export function setLockAfter(ms: number): void { kept.write('lockAfter', ms); session.set({ lockAfter: ms }); const { me, phase } = session.get(); if (me && phase === 'open') void hold({ key: held, me, until: Date.now() + ms }); }
export function setWritten(): void { kept.write('written', true); session.set({ written: true }); }
export function save(entry: Saved): void { const saved = [...session.get().saved.filter(s => !(s.chain === entry.chain && s.address === entry.address)), entry].slice(-60); kept.write('saved', saved); session.set({ saved }); }
export function forget(entry: Saved): void { const saved = session.get().saved.filter(s => s !== entry); kept.write('saved', saved); session.set({ saved }); }
export { pauseAfter };
/** Settings that another window of the extension changed. */
export function heard(key: string): void { if (key === '402.look') session.set({ look: kept.read<Look>('look', 'dark', isLook) }); if (key === '402.saved') session.set({ saved: kept.read<Saved[]>('saved', [], isSaved) }); if (key === '402.written') session.set({ written: kept.read('written', false) }); if (key === '402.strict') session.set({ strict: kept.read('strict', false, v => typeof v === 'boolean') }); if (key === '402.lockAfter') session.set({ lockAfter: kept.read<number>('lockAfter', LOCK_CHOICES[1], v => (LOCK_CHOICES as readonly unknown[]).includes(v)) }); }
