// Keeps the windows of the extension in step, and remembers the last balances in memory so that the small window, which the
// browser throws away every time it closes, has something to show at once.
import type { Coin } from '../../../../packages/markets/src/types';
import { NETS, type Net } from '../../../wallet/src/net/networks';
import { log, type Entry } from '../../../wallet/src/state/log';
import { money, type Holding, type Side } from '../../../wallet/src/state/money';
import { kept } from '../../../wallet/src/state/store';
import { heard, session } from './session';
const LAST = 'money'; type Flat = { owner: string; sides: Partial<Record<Net, { list: (Omit<Holding, 'amount'> & { amount: string })[]; hidden: number; at: number }>>; coins: Record<'avalanche' | 'solana', Coin[]> };
const ofList = (list: Holding[]) => (coin: Coin): bigint => list.find(h => h.coin.id === coin.id)?.amount ?? 0n;
export async function recall(): Promise<void> {
  const last = (await chrome.storage.session.get(LAST))[LAST] as Flat | undefined, me = session.get().me; if (!last || !me || last.owner !== me.evm || NETS.some(n => money.get()[n].at)) return;
  const sides = Object.fromEntries(NETS.flatMap(n => { const s = last.sides[n]; if (!s) return []; const list = s.list.map(h => ({ ...h, amount: BigInt(h.amount) })); return [[n, { list, of: ofList(list), hidden: s.hidden, at: s.at, error: null, busy: false } satisfies Side]]; })); money.set({ ...sides, coins: last.coins });
}
let timer: ReturnType<typeof setTimeout> | undefined;
export function keepInStep(): void {
  // Another window of the extension wrote something down. Payments are never forgotten because two windows were open.
  addEventListener('storage', e => { if (!e.key) return; if (e.key === '402.log') log.set({ list: kept.read<Entry[]>('log', [], Array.isArray) }); heard(e.key); });
  money.listen(() => { clearTimeout(timer); timer = setTimeout(() => { const m = money.get(), me = session.get().me; if (!me || !NETS.some(n => m[n].at)) return; void chrome.storage.session.set({ [LAST]: { owner: me.evm, sides: Object.fromEntries(NETS.filter(n => m[n].at).map(n => [n, { list: m[n].list.map(h => ({ ...h, amount: String(h.amount) })), hidden: m[n].hidden, at: m[n].at }])), coins: m.coins } satisfies Flat }); }, 250); });
  session.listen(() => { if (['locked', 'welcome'].includes(session.get().phase)) void chrome.storage.session.remove(LAST); });
}
