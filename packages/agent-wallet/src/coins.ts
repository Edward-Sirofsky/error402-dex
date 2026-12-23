// The coins an agent can swap in the practice wallet, and their live prices. Two public sources are compared, so one wrong
// number cannot hand out money. USDC is the wallet's dollar balance itself.
import { Refusal } from './types.js';

type Info = { name: string; llama: string; on: readonly ('solana' | 'evm')[] };
/** `on`: the kinds of saved wallet that can hold it. The others have to be swapped before they are sent. */
export const COINS = {
  USDC: { name: 'USD Coin', llama: 'usd-coin', on: ['solana', 'evm'] }, USDT: { name: 'Tether', llama: 'tether', on: ['solana', 'evm'] },
  BTC: { name: 'Bitcoin', llama: 'bitcoin', on: [] }, ETH: { name: 'Ethereum', llama: 'ethereum', on: ['evm'] }, SOL: { name: 'Solana', llama: 'solana', on: ['solana'] },
  AVAX: { name: 'Avalanche', llama: 'avalanche-2', on: ['evm'] }, BNB: { name: 'BNB', llama: 'binancecoin', on: ['evm'] }, XRP: { name: 'XRP', llama: 'ripple', on: [] },
  DOGE: { name: 'Dogecoin', llama: 'dogecoin', on: [] }, LINK: { name: 'Chainlink', llama: 'chainlink', on: ['evm'] }, ADA: { name: 'Cardano', llama: 'cardano', on: [] }, LTC: { name: 'Litecoin', llama: 'litecoin', on: [] },
} as const satisfies Record<string, Info>;
export type Coin = keyof typeof COINS;
export type Prices = Partial<Record<Coin, number>>;
export const COIN_LIST = Object.keys(COINS) as Coin[];
/** Amounts are whole numbers of hundred-millionths, so nothing is lost to rounding on the way. */
export const UNIT = 100_000_000, COIN_API = '/api/coins';
export const coinAmount = (coin: Coin, units: number) => `${(units / UNIT).toLocaleString('en-US', { maximumFractionDigits: coin === 'USDC' || coin === 'USDT' ? 2 : 6 })} ${coin}`;

const FRESH_MS = 20_000, KEEP_MS = 120_000, APART = 0.05;
export function createPrices({ load = (...a) => fetch(...a), now = Date.now, share = true }: { load?: typeof fetch; now?: () => number; /** False where one visitor may not wait for another one's call. */ share?: boolean } = {}) {
  let last: { at: number; prices: Prices } | null = null, asked = -Infinity, running: Promise<void> | null = null;
  const json = async (url: string) => { const r = await load(url, { signal: AbortSignal.timeout(4000) }); if (!r.ok) throw new Error(`${r.status}`); return r.json() as Promise<unknown>; };
  async function refresh() {
    const good = (n: number) => Number.isFinite(n) && n > 0 ? n : undefined;
    const [a, b] = await Promise.all([
      json('https://api.coinbase.com/v2/exchange-rates?currency=USD').then(x => { const rates = (x as { data: { rates: Record<string, string> } }).data.rates; return (c: Coin) => good(1 / Number(rates[c])); }).catch(() => null),
      json(`https://coins.llama.fi/prices/current/${COIN_LIST.map(c => `coingecko:${COINS[c].llama}`).join()}`).then(x => { const coins = (x as { coins: Record<string, { price: number }> }).coins; return (c: Coin) => good(Number(coins[`coingecko:${COINS[c].llama}`]?.price)); }).catch(() => null),
    ]);
    const prices: Prices = {};
    for (const c of COIN_LIST) { const x = a?.(c), y = b?.(c); if (x && y && Math.abs(x - y) / Math.min(x, y) > APART) continue; const price = x ?? y; if (price) prices[c] = price; }
    if (Object.keys(prices).length) last = { at: now(), prices };
  }
  /** Prices of the last two minutes at most, or null when neither source answers. */
  return async function prices(): Promise<Prices | null> {
    if (now() - (last?.at ?? -Infinity) > FRESH_MS && now() - asked > FRESH_MS / 4) { const mine = (share && running) || refresh().catch(() => undefined).finally(() => { asked = now(); running = null; }); running = mine; await mine; }
    return last && now() - last.at < KEEP_MS ? last.prices : null;
  };
}
export type PriceSource = ReturnType<typeof createPrices>;
export function priceOf(prices: Prices | null, coin: Coin): number {
  const price = prices?.[coin]; if (!price) throw new Refusal(prices ? `There is no reliable price for ${coin} right now. Nothing was changed. Try again in a moment.` : 'Live prices did not load. Nothing was changed. Try again in a moment.'); return price;
}
/** Public prices for the page. */
export const coinsApi = (prices: PriceSource) => async (request: Request): Promise<Response | null> => {
  if (new URL(request.url).pathname !== COIN_API) return null;
  if (request.method !== 'GET') return Response.json({ error: 'This address is read-only.' }, { status: 405 });
  const now = await prices(); return Response.json(now ? { prices: now } : { error: 'Live prices did not load.' }, { status: now ? 200 : 502, headers: { 'cache-control': now ? 'public, max-age=15' : 'no-store' } });
};
