// Keeps the windows of the extension in step, and remembers the last balances in memory so that the small window, which the
// browser throws away every time it closes, has something to show at once.
import type { Coin } from '../../../../packages/markets/src/types';
import { NETS, type Net } from '../../../wallet/src/net/networks';
import { log, type Entry } from '../../../wallet/src/state/log';
import { money, type Holding, type Side } from '../../../wallet/src/state/money';
import { kept } from '../../../wallet/src/state/store';
import { NFT_NETS, type NftNet } from '../../../wallet/src/net/nfts';
import { nfts, type NftSide } from '../../../wallet/src/state/nfts';
import { heard, session } from './session';
const LAST = 'money', PIECES = 'nfts'; type Flat = { owner: string; sides: Partial<Record<Net, { list: (Omit<Holding, 'amount'> & { amount: string })[]; hidden: number; at: number }>>; coins: Record<'avalanche' | 'solana', Coin[]> };
const ofList = (list: Holding[]) => (coin: Coin): bigint => list.find(h => h.coin.id === coin.id)?.amount ?? 0n;
export async function recall(): Promise<void> {
  const had = await chrome.storage.session.get([LAST, PIECES]), last = had[LAST] as Flat | undefined, me = session.get().me, pieces = had[PIECES] as { owner: string; sides: Partial<Record<NftNet, NftSide>> } | undefined;
  if (pieces && me && pieces.owner === me.evm && !NFT_NETS.some(n => nfts.get()[n].at)) nfts.set(pieces.sides);
  if (!last || !me || last.owner !== me.evm || NETS.some(n => money.get()[n].at)) return;
  const sides = Object.fromEntries(NETS.flatMap(n => { const s = last.sides[n]; if (!s) return []; const list = s.list.map(h => ({ ...h, amount: BigInt(h.amount) })); return [[n, { list, of: ofList(list), hidden: s.hidden, at: s.at, error: null, busy: false } satisfies Side]]; })); money.set({ ...sides, coins: last.coins });
}
let timer: ReturnType<typeof setTimeout> | undefined, later: ReturnType<typeof setTimeout> | undefined;
export function keepInStep(): void {
  // Another window of the extension wrote something down. Payments are never forgotten because two windows were open.
  addEventListener('storage', e => { if (!e.key) return; if (e.key === '402.log') log.set({ list: kept.read<Entry[]>('log', [], Array.isArray) }); if (e.key === '402.nfts') nfts.set({ choice: kept.read<Record<string, boolean>>('nfts', {}, v => typeof v === 'object' && !Array.isArray(v)) }); heard(e.key); });
  money.listen(() => { clearTimeout(timer); timer = setTimeout(() => { const m = money.get(), me = session.get().me; if (!me || !NETS.some(n => m[n].at)) return; void chrome.storage.session.set({ [LAST]: { owner: me.evm, sides: Object.fromEntries(NETS.filter(n => m[n].at).map(n => [n, { list: m[n].list.map(h => ({ ...h, amount: String(h.amount) })), hidden: m[n].hidden, at: m[n].at }])), coins: m.coins } satisfies Flat }); }, 250); });
  // Pictures that are kept in the NFT itself can be large, and come back with the next look.
  nfts.listen(() => { clearTimeout(later); later = setTimeout(() => { const s = nfts.get(), me = session.get().me; if (!me || !NFT_NETS.some(n => s[n].at)) return; void chrome.storage.session.set({ [PIECES]: { owner: me.evm, sides: Object.fromEntries(NFT_NETS.filter(n => s[n].at).map(n => [n, { list: s[n].list.map(x => ({ ...x, art: x.art.filter(a => a.length < 2000) })), cut: s[n].cut, at: s[n].at, error: null, busy: false } satisfies NftSide])) } }).catch(() => {}); }, 400); });
  session.listen(() => { if (['locked', 'welcome'].includes(session.get().phase)) void chrome.storage.session.remove([LAST, PIECES]); });
}
