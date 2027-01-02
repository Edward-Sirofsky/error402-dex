// Which price history belongs to a coin, and where it is loaded from. Used by the phone app and by the browser extension.
import { loadHistory, type History, type Period } from '../../../../packages/markets/src/charts';
import { AVALANCHE_COINS } from '../../../../packages/markets/src/kyber';
import type { ChainId, Coin } from '../../../../packages/markets/src/types';
import type { Net } from './networks';
import { SITE } from './site';

/** How far back to look, with the candles that fit: enough points for a fine line, and no more. */
export const SPANS = { '1D': ['15m', 96], '1W': ['1h', 168], '1M': ['4h', 180], '6M': ['1D', 180] } as const satisfies Record<string, readonly [Period, number]>;
export type Span = keyof typeof SPANS;
/** Bitcoin and Ether trade everywhere, so their history is read from the busy pools on Avalanche. */
export function charted(net: Net, coin: Coin): { chain: ChainId; id: string } | null {
  const same = (symbol: string) => { const c = AVALANCHE_COINS.find(x => x.symbol === symbol); return c ? { chain: 'avalanche' as const, id: c.id } : null; };
  if (net === 'avalanche') return coin.native ? same('WAVAX') : { chain: net, id: coin.id }; if (net === 'solana') return { chain: net, id: coin.id };
  return !coin.native ? null : net === 'bitcoin' ? same('BTC.b') : net === 'ethereum' ? same('WETH.e') : null;
}
const saved = new Map<string, { at: number; value: History }>();
export async function load(chain: ChainId, coin: string, period: Period, wanted: () => boolean): Promise<History> {
  const key = `${chain}|${coin}|${period}`, had = saved.get(key); if (had && Date.now() - had.at < 45_000) return had.value;
  // Our own server keeps every chart for a while, so many phones do not each have to ask for it.
  const value = await loadHistory(chain, coin, period, fetch, { site: SITE, wanted }); saved.set(key, { at: Date.now(), value }); return value;
}
