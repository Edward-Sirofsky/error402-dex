// What this app sent. Written down before anything leaves the phone, so a payment can never be forgotten halfway.
import { ENGINES } from '../../../../packages/wallet-check/src/live/engines';
import { isEvm, isNet, type Net } from '../net/networks';
import { bitcoinPay, evmPay } from './pays';
import { kept, store } from './store';
export type Entry = { id: string; chain: Net; kind: 'send' | 'swap'; title: string; detail: string; at: number; state: 'waiting' | 'done' | 'failed' | 'never' | 'unclear'; wallet: string; to?: string; nonce?: number; blockhash?: string };
const fits = (v: unknown) => Array.isArray(v) && v.every(e => typeof e?.id === 'string' && typeof e?.title === 'string' && typeof e?.at === 'number' && isNet(e?.chain));
export const log = store<{ list: Entry[] }>({ list: kept.read<Entry[]>('log', [], fits) });
const write = (list: Entry[]) => { const short = list.slice(0, 200); kept.write('log', short); log.set({ list: short }); };
export const note = (entry: Entry): void => write([entry, ...log.get().list.filter(e => e.id !== entry.id)]);
export const update = (id: string, change: Partial<Entry>): void => write(log.get().list.map(e => e.id === id ? { ...e, ...change } : e));
export const clearLog = (): void => { kept.drop('log'); log.set({ list: [] }); };
export const partners = (): string[] => [...new Set(log.get().list.map(e => e.to).filter(t => t !== undefined))];
let busy = false;
/** Asks the network what became of everything that had no clear answer yet. */
export async function settleOpen(): Promise<boolean> {
  if (busy) return false; busy = true; let changed = false;
  try { for (const e of log.get().list.filter(x => x.state === 'waiting' || x.state === 'unclear' && Date.now() - x.at < 86_400_000)) try { const state = e.chain === 'bitcoin' ? await bitcoinPay.state(e.id).then(s => s !== 'unknown' ? s : Date.now() - e.at > 900_000 ? 'unclear' : 'waiting') : isEvm(e.chain) ? await evmPay[e.chain].settle(e) : await ENGINES.solana.settle({ key: e.id, chain: e.chain, wallet: e.wallet, label: e.title, at: e.at, id: e.id, ...(e.nonce === undefined ? {} : { nonce: e.nonce }), ...(e.blockhash ? { blockhash: e.blockhash } : {}) }); if (state !== e.state) { update(e.id, { state }); changed = true; } } catch { /* asked again later */ } }
  finally { busy = false; } return changed;
}
