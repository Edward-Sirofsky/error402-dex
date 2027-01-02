// The questions of our website, for the wallet's own window. Only this window decides, and it answers each question once.
import { store } from '../../../wallet/src/state/store';
import type { Reply } from '../../../../packages/pair/src/pair';
import { allAsked, ASKED, closedReply, LATE, listOf, NO, numberOf, tell, there, type Asked } from './asked';
import { SITES_KEY, type Sites } from './keep';
import { session } from './session';
export { LATE, there, type Asked };
export const asks = store<{ list: Asked[]; ready: boolean }>({ list: [], ready: false });
const all = new Map<string, Asked>(), mine = new Set<string>();
const show = () => asks.set({ list: listOf(Object.fromEntries(all)), ready: true });
/** Taken back by the website. When the owner already said yes, it goes on and is answered as usual. */
const back = (a: Asked) => { if (mine.has(a.key)) return; all.delete(a.key); void chrome.storage.session.remove(a.key); void tell(a, { do: 'no', n: numberOf(a), say: 'Nobody answered in 402 in time.', closed: true }); };
export async function listen(): Promise<void> {
  chrome.storage.session.onChanged.addListener(c => { let changed = false; for (const [key, { newValue }] of Object.entries(c)) if (key.startsWith(ASKED)) { changed = true; const a = newValue as Asked | undefined; if (!a) all.delete(key); else { all.set(key, a); if (a.dropped) back(a); } } if (changed) show(); });
  for (const a of await allAsked()) { all.set(a.key, a); if (a.dropped) back(a); } show();
}
/** The owner said yes. False when the website took the question back a moment earlier. */
export function take(key: string): boolean { if (mine.has(key)) return true; const a = all.get(key); if (!a || a.dropped) return false; mine.add(key); void chrome.storage.session.set({ [key]: { ...a, taken: true } satisfies Asked }); return true; }
export function answer(a: Asked, reply: Exclude<Reply, { do: 'hello' }>): void { void tell(a, reply); if (reply.do === 'sent') { const now = all.get(a.key); if (now) void chrome.storage.session.set({ [a.key]: { ...now, taken: true, sent: reply.id ?? now.sent ?? true } satisfies Asked }); return; } all.delete(a.key); mine.delete(a.key); void chrome.storage.session.remove(a.key); show(); }
export const refuse = (a: Asked): void => { if (all.has(a.key) && !mine.has(a.key)) answer(a, { do: 'no', n: numberOf(a), say: NO, closed: true }); };
export async function allow(a: Asked): Promise<void> {
  const { me } = session.get(); if (!me) throw new Error('The wallet is locked.'); const old = ((await chrome.storage.local.get(SITES_KEY))[SITES_KEY] as Sites | undefined) ?? {};
  await chrome.storage.local.set({ [SITES_KEY]: { ...old, [a.origin]: { evm: me.evm, solana: me.solana, at: Date.now() } } satisfies Sites }); await tell(a, { do: 'hello', evm: me.evm, solana: me.solana }); all.delete(a.key); await chrome.storage.session.remove(a.key); show();
}
/** The websites that may see the addresses. */
export const sites = store<{ list: Sites }>({ list: {} });
export async function listenSites(): Promise<void> { const read = (v: unknown) => sites.set({ list: (v as Sites | undefined) ?? {} }); chrome.storage.local.onChanged.addListener(c => { if (SITES_KEY in c) read(c[SITES_KEY]!.newValue); }); read((await chrome.storage.local.get(SITES_KEY))[SITES_KEY]); }
export const leave = async (origin: string): Promise<void> => { const list = { ...sites.get().list }; delete list[origin]; await chrome.storage.local.set({ [SITES_KEY]: list }); };
export { closedReply };
