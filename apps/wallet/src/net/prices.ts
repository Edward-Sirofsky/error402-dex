// Prices of Bitcoin and of coins on Ethereum, from DefiLlama. It only learns which coins are asked about, never whose they are.
import { number, type Coin } from '../../../../packages/markets/src/types';
const BASE = 'https://coins.llama.fi';
const keyOf = (net: 'bitcoin' | 'ethereum', c: Coin) => net === 'bitcoin' ? 'coingecko:bitcoin' : c.native ? 'coingecko:ethereum' : `ethereum:${c.id}`;
export async function withPrices(net: 'bitcoin' | 'ethereum', coins: Coin[], get: typeof fetch = (...a) => fetch(...a)): Promise<Coin[]> {
  if (!coins.length) return coins; const keys = coins.map(c => keyOf(net, c)), list = encodeURIComponent(keys.join(','));
  const ask = async (path: string) => { try { const r = await get(`${BASE}/${path}`, { signal: AbortSignal.timeout(9000) }); return r.ok ? (await r.json() as { coins?: Record<string, unknown> }).coins ?? {} : {}; } catch { return {}; } }, [now, day] = await Promise.all([ask(`prices/current/${list}`), ask(`percentage/${list}`)]);
  const lower = (o: Record<string, unknown>) => new Map(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v])), a = lower(now), b = lower(day);
  // A price nobody is sure about is worse than none.
  return coins.map((c, i) => { const p = a.get(keys[i]!.toLowerCase()) as { price?: unknown; confidence?: unknown } | undefined, price = number(p?.price); return { ...c, price: price !== null && price > 0 && (number(p?.confidence) ?? 0) >= .8 ? price : null, change: number(b.get(keys[i]!.toLowerCase())) }; });
}
