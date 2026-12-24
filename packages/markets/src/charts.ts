// Price history from GeckoTerminal's free public service. Used for the chart only, never for a swap.
import { number, readJson, SwapError, type ChainId } from './types.js';
export const CHART_API = 'https://api.geckoterminal.com/api/v2';
export const CHART_NETWORK: Record<ChainId, string> = { solana: 'solana', avalanche: 'avax' };
export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number };
export const PERIODS = { '15m': ['minute', 15], '1h': ['hour', 1], '4h': ['hour', 4], '1D': ['day', 1] } as const;
export type Period = keyof typeof PERIODS;
export type History = { candles: Candle[]; pool: string; pair: string };
type Get = typeof fetch;
async function ask(path: string, get: Get): Promise<Record<string, any>> {
  let response: Response; try { response = await get(CHART_API + path, { headers: { accept: 'application/json;version=20230302' }, signal: AbortSignal.timeout(12_000) }); } catch { throw new SwapError('The chart did not load.'); }
  const body = await readJson(response, 'GeckoTerminal'); if (!response.ok) throw new SwapError(response.status === 404 ? 'There is no chart for this coin yet.' : 'The chart did not load.');
  return body as Record<string, any>;
}
const pools = new Map<string, { pool: string; pair: string }>();
export async function history(chain: ChainId, coin: string, period: Period, get: Get = fetch): Promise<History> {
  const network = CHART_NETWORK[chain], key = `${network}/${coin}`; let found = pools.get(key);
  if (!found) {
    const list = (await ask(`/networks/${network}/tokens/${coin}/pools?page=1`, get)).data;
    // The busiest exchange pool has the fewest gaps and is the hardest one to distort.
    const best = (Array.isArray(list) ? list : []).map(p => ({ pool: String(p?.attributes?.address ?? ''), pair: String(p?.attributes?.name ?? '').slice(0, 40), volume: number(p?.attributes?.volume_usd?.h24) ?? 0, depth: number(p?.attributes?.reserve_in_usd) ?? 0 })).filter(p => /^[A-Za-z0-9]{32,66}$/.test(p.pool)).sort((a, b) => Math.min(b.volume, b.depth * 5) - Math.min(a.volume, a.depth * 5))[0];
    if (!best) throw new SwapError('There is no chart for this coin yet.'); found = { pool: best.pool, pair: best.pair }; pools.set(key, found);
  }
  const [unit, size] = PERIODS[period], body = await ask(`/networks/${network}/pools/${found.pool}/ohlcv/${unit}?${new URLSearchParams({ aggregate: String(size), limit: '300', currency: 'usd', token: coin })}`, get);
  const rows = body.data?.attributes?.ohlcv_list, seen = new Map<number, Candle>();
  for (const row of Array.isArray(rows) ? rows : []) {
    const [time, open, high, low, close, volume] = (Array.isArray(row) ? row : []).map(number);
    if (time && open && high && low && close && open > 0 && high > 0 && low > 0 && close > 0) seen.set(time, { time, open, high: Math.max(high, open, close), low: Math.min(low, open, close), close, volume: Math.max(0, volume ?? 0) });
  }
  if (!seen.size) throw new SwapError('There is no chart for this coin yet.');
  return { candles: [...seen.values()].sort((a, b) => a.time - b.time), ...found };
}
export type Market = { price: number | null; change: number | null; volume: number | null; liquidity: number | null };
/** Prices of several Avalanche coins at once, by lower-case address. DefiLlama gives the price, GeckoTerminal what is traded; either may fail. */
export const PRICE_API = 'https://coins.llama.fi';
export async function markets(chain: ChainId, coins: string[], get: Get = fetch): Promise<Map<string, Market>> {
  const network = CHART_NETWORK[chain], ids = coins.slice(0, 30), names = ids.map(id => `${network}:${id}`).join(',');
  const llama = async (path: string) => { const r = await get(PRICE_API + path, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new SwapError('Prices did not load.'); return ((await readJson(r, 'DefiLlama')).coins ?? {}) as Record<string, any>; };
  const [now, day, pools] = await Promise.all([llama(`/prices/current/${names}`).catch(() => null), llama(`/percentage/${names}?period=24h`).catch(() => null),
    ask(`/simple/networks/${network}/token_price/${ids.join(',')}?include_24hr_price_change=true&include_24hr_vol=true&include_total_reserve_in_usd=true`, get).then(b => b.data?.attributes ?? {}, () => null)]);
  if (!now && !pools) throw new SwapError('Prices did not load.');
  const from = (list: unknown, id: string) => { const l = (list ?? {}) as Record<string, unknown>; return l[id] ?? l[id.toLowerCase()]; };
  return new Map(ids.map(id => { const own = from(now, `${network}:${id}`) as { price?: unknown; confidence?: unknown } | undefined, sure = own && (number(own.confidence) ?? 0) >= 0.8 ? number(own.price) : null;
    return [id.toLowerCase(), { price: sure ?? number(from(pools?.token_prices, id)), change: sure !== null ? number(from(day, `${network}:${id}`)) ?? number(from(pools?.h24_price_change_percentage, id)) : number(from(pools?.h24_price_change_percentage, id)), volume: number(from(pools?.h24_volume_usd, id)), liquidity: number(from(pools?.total_reserve_in_usd, id)) }]; }));
}

/** GeckoTerminal answers one address only a few times a minute. Our server keeps every chart for a while, so visitors share them. */
export const CHARTS_API = '/api/charts';
const COIN: Record<ChainId, RegExp> = { solana: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/, avalanche: /^0x[0-9a-fA-F]{40}$/ }, FRESH = 60_000, OLD = 6 * 3600_000;
export function createCharts({ fetch: get = fetch, now = Date.now }: { fetch?: Get; now?: () => number } = {}) {
  const kept = new Map<string, { at: number; value: History }>();
  return async (request: Request): Promise<Response | null> => {
    const url = new URL(request.url); if (url.pathname !== CHARTS_API) return null;
    const say = (body: unknown, status: number, age = 0) => Response.json(body, { status, headers: { 'cache-control': age ? `public, max-age=${age}` : 'no-store', 'x-content-type-options': 'nosniff' } });
    const chain = url.searchParams.get('chain') as ChainId, coin = url.searchParams.get('coin') ?? '', period = url.searchParams.get('period') as Period;
    if (request.method !== 'GET' || !Object.hasOwn(COIN, chain) || !COIN[chain].test(coin) || !Object.hasOwn(PERIODS, period)) return say({ error: 'Unknown chart.' }, 400);
    const key = `${chain}|${coin}|${period}`, had = kept.get(key); if (had && now() - had.at < FRESH) return say(had.value, 200, 45);
    try {
      const value = await history(chain, coin, period, get); kept.delete(key); if (kept.size > 300) kept.delete(kept.keys().next().value!); kept.set(key, { at: now(), value }); return say(value, 200, 45);
    } catch (error) { return had && now() - had.at < OLD ? say(had.value, 200, 15) : say({ error: error instanceof SwapError ? error.message : 'The chart did not load.' }, 502); }
  };
}
/** The chart for the page: from our server, or directly from GeckoTerminal when that does not work. */
export async function loadHistory(chain: ChainId, coin: string, period: Period, get: Get = fetch): Promise<History> {
  try {
    const response = await get(`${CHARTS_API}?${new URLSearchParams({ chain, coin, period })}`, { signal: AbortSignal.timeout(14_000) }), body = await response.json() as History;
    if (response.ok && Array.isArray(body.candles) && body.candles.length) return body;
  } catch { /* asked directly below */ }
  return history(chain, coin, period, get);
}
