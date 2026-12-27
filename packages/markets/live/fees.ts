// Compares the coin lists in src/fees.ts with today's market, on both networks. Only reads.
//   npx tsx packages/markets/live/fees.ts
import { createPublicClient, erc20Abi, http, type Address } from 'viem';
import { SOLANA_STABLECOINS, SOLANA_TOP_COINS, STABLECOINS, TOP_COINS } from '../src/fees.js';
import { known } from '../src/jupiter.js';
import { NATIVE } from '../src/kyber.js';

const load = async <T>(path: string): Promise<T> => { const r = await fetch(`https://api.coingecko.com/api/v3/${path}`); if (!r.ok) throw new Error(`CoinGecko answered ${r.status}. Wait a minute and try again.`); return r.json() as Promise<T>; };
type Row = { id: string; symbol: string; current_price: number }; type Place = { id: string; platforms?: Record<string, string> };
const top = await load<Row[]>('coins/markets?vs_currency=usd&order=market_cap_desc&per_page=50&page=1'), stables = await load<Row[]>('coins/markets?vs_currency=usd&category=stablecoins&order=market_cap_desc&per_page=150&page=1'), places = await load<Place[]>('coins/list?include_platform=true');
const where = new Map(places.map(p => [p.id, p.platforms?.avalanche?.toLowerCase()])), named = new Map(places.flatMap(p => p.platforms?.avalanche ? [[p.platforms.avalanche.toLowerCase(), p.id]] : [])), chain = createPublicClient({ transport: http('https://api.avax.network/ext/bc/C/rpc') });
const all = { ...STABLECOINS, ...TOP_COINS }, listed = new Set(Object.values(all).map(a => a.toLowerCase()));
for (const [name, address] of Object.entries(all)) { const symbol = address === NATIVE ? 'the network coin' : await chain.readContract({ address: address as Address, abi: erc20Abi, functionName: 'symbol' }), id = named.get(address.toLowerCase()) ?? '', price = stables.find(s => s.id === id)?.current_price; console.log(name.padEnd(8), String(symbol).padEnd(18), id.padEnd(34), name in STABLECOINS ? price ?? '' : (n => n ? `place ${n}` : 'another form of a coin, or no longer in the top 50')(top.findIndex(t => t.id === id) + 1)); }
console.log('In the top 50 and on Avalanche, but on neither list:', top.filter(t => { const a = where.get(t.id); return a && !listed.has(a); }).map(t => t.id).join(', ') || 'none');
const onSolana = new Map(places.flatMap(p => p.platforms?.solana ? [[p.platforms.solana, p.id]] : [])), sol = { ...SOLANA_STABLECOINS, ...SOLANA_TOP_COINS }, coins = await known(Object.values(sol)), mints = new Set(Object.values(sol));
for (const [name, mint] of Object.entries(sol)) { const c = coins.find(x => x.id === mint), id = onSolana.get(mint) ?? ''; console.log(name.padEnd(8), (c ? `${c.symbol}${c.verified ? '' : ' NOT CHECKED'}` : 'UNKNOWN').padEnd(18), id.padEnd(34), name in SOLANA_STABLECOINS ? c?.price ?? '' : (n => n ? `place ${n}` : 'another form of a coin, or no longer in the top 50')(top.findIndex(t => t.id === id) + 1)); }
console.log('In the top 50 and on Solana, but on neither list:', top.filter(t => { const a = places.find(p => p.id === t.id)?.platforms?.solana; return a && !mints.has(a); }).map(t => t.id).join(', ') || 'none');
