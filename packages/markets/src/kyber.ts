// Swaps on Avalanche's main network through KyberSwap, which compares its exchanges. error402 supplies no liquidity.
// Only one contract may ever be called, and the call data is decoded and compared with what the visitor agreed to.
import { decodeFunctionData, getAddress, isAddress, parseAbi, type Address, type Hex } from 'viem';
import { isAmount, label, MAX_FEE_BPS, MAX_SLIPPAGE_BPS, number, readJson, SwapError, type Coin, type Fee, type Quote } from './types.js';

export const AVALANCHE = { id: 43114, hex: '0xa86a', name: 'Avalanche C-Chain', rpc: 'https://api.avax.network/ext/bc/C/rpc', explorer: 'https://snowtrace.io' } as const;
/** KyberSwap's MetaAggregationRouterV2, the same address on every chain. Nothing else is ever approved or called. */
export const KYBER_ROUTER: Address = '0x6131B5fae19EA4f9D964eAc0408E4408b66337b5';
export const NATIVE: Address = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE';
/** KyberSwap's public address. With a partner key, kyber-relay.ts takes another road. */
export const KYBER_API = 'https://aggregator-api.kyberswap.com/avalanche/api/v1', CLIENT_HEADER = 'x-client-id';
const TOKENS = 'https://ks-setting.kyberswap.com/api/v1/tokens', CLIENT = 'error402', TIMEOUT = 12_000;
/** Coin pictures are only loaded from the places KyberSwap's own list uses. public/_headers names the same ones. */
export const ICON_PLACES = ['https://storage.googleapis.com/ks-setting-1d682dca/', 'https://raw.githubusercontent.com/ava-labs/', 'https://assets.coingecko.com/coins/', 'https://coin-images.coingecko.com/coins/'];
const picture = (url: unknown): string | null => typeof url === 'string' && url.length < 300 && /^https:\/\/[\w./?=&%+-]+$/.test(url) && !url.includes('..') && ICON_PLACES.some(p => url.startsWith(p)) ? url : null;
const at = (id: string, symbol: string, name: string, decimals: number, icon = ''): Coin => ({ id: getAddress(id), symbol, name, decimals, icon: picture(/^[0-9a-f-]+$/.test(icon) ? `${ICON_PLACES[0]}${icon}.png` : icon), verified: true, native: false, price: null, change: null, liquidity: null, volume: null });
export const AVAX: Coin = { ...at(NATIVE, 'AVAX', 'Avalanche', 18, 'https://raw.githubusercontent.com/ava-labs/bridge-tokens/main/avalanche-tokens/0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7/logo.png'), native: true };
/** Shown first. Addresses are fixed here so that a search result can never replace them. */
export const AVALANCHE_COINS: Coin[] = [AVAX, at('0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', 'USDC', 'USD Coin', 6, 'b55ee3a5-f970-480f-855a-75466e7366a2'), at('0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7', 'USDT', 'Tether USD', 6, 'b090dff1-afb9-42c8-8e8b-e6eae553553a'), at('0x49D5c2BdFfac6CE2BFdB6640F4F80f226bc10bAB', 'WETH.e', 'Wrapped Ether', 18, 'ac05f3f9-1cef-49e7-9de7-f7f10876ed281699110555359'),
  at('0x152b9d0FdC40C096757F570A51E494bd4b943E50', 'BTC.b', 'Bitcoin', 8, 'de03fa56-238b-4e0d-880c-d64bba4233e5'), at('0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE', 'sAVAX', 'Staked AVAX', 18, '36f8979b-5920-4528-af29-ae8edd385192'), at('0x5947BB275c521040051D82396192181b413227A3', 'LINK.e', 'Chainlink', 18, 'dfb90e2c-f8b4-47f6-837e-ade038cbfd21'), at('0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7', 'WAVAX', 'Wrapped AVAX', 18, 'https://raw.githubusercontent.com/ava-labs/bridge-tokens/main/avalanche-tokens/0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7/logo.png')];
export const routerAbi = parseAbi([
  'struct Description { address srcToken; address dstToken; address[] srcReceivers; uint256[] srcAmounts; address[] feeReceivers; uint256[] feeAmounts; address dstReceiver; uint256 amount; uint256 minReturnAmount; uint256 flags; bytes permit; }',
  'struct Execution { address callTarget; address approveTarget; bytes targetData; Description desc; bytes clientData; }',
  'function swap(Execution execution) payable returns (uint256 returnAmount, uint256 gasUsed)',
  'function swapSimpleMode(address caller, Description desc, bytes executorData, bytes clientData) returns (uint256 returnAmount, uint256 gasUsed)',
]);
type Get = typeof fetch;
export function listed(raw: unknown): Coin | null {
  const t = raw as Record<string, any> | null, decimals = number(t?.decimals);
  if (!t || typeof t.address !== 'string' || !isAddress(t.address, { strict: false }) || decimals === null || !Number.isInteger(decimals) || decimals < 0 || decimals > 36) return null;
  const id = getAddress(t.address), known = AVALANCHE_COINS.find(c => c.id === id); if (known) return known;
  const symbol = label(t.symbol, 14) || 'Unknown'; return { ...at(id, symbol, label(t.name, 40) || symbol, decimals), icon: picture(t.logoURI), verified: t.isWhitelisted === true && t.isHoneypot !== true && t.isFOT !== true };
}
export async function searchAvalanche(text: string, get: Get = fetch): Promise<Coin[]> {
  const query = text.trim().slice(0, 60); if (!query) return AVALANCHE_COINS;
  const mine = AVALANCHE_COINS.filter(c => c.id.toLowerCase() === query.toLowerCase() || `${c.symbol} ${c.name}`.toLowerCase().includes(query.toLowerCase()));
  let found: Coin[] = [];
  try {
    const response = await get(`${TOKENS}?${new URLSearchParams({ chainIds: '43114', query, pageSize: '30', page: '1' })}`, { signal: AbortSignal.timeout(TIMEOUT) }), body = await readJson(response, 'KyberSwap') as { data?: { tokens?: unknown[] } };
    found = (body.data?.tokens ?? []).map(listed).filter(c => c !== null);
  } catch (error) { if (!mine.length) throw error instanceof SwapError ? error : new SwapError('The coin list did not load. Check your connection.'); }
  // A stranger's coin may not pass itself off as one of the well-known ones.
  const names = new Set(AVALANCHE_COINS.map(c => c.symbol.toLowerCase()));
  return [...mine, ...found.filter(c => !AVALANCHE_COINS.includes(c)).map(c => names.has(c.symbol.toLowerCase()) ? { ...c, verified: false } : c).sort((a, b) => Number(b.verified) - Number(a.verified))].slice(0, 30);
}
type Summary = Record<string, unknown>;
const headers = { [CLIENT_HEADER]: CLIENT };
const feeQuery = (fee: Fee | null): Record<string, string> => fee && fee.bps > 0 ? { feeAmount: String(Math.min(MAX_FEE_BPS, fee.bps)), chargeFeeBy: 'currency_in', isInBps: 'true', feeReceiver: fee.receiver } : {};
export async function quoteAvalanche({ from, to, input, wallet, slippageBps = 50, fee = null, get = fetch, now = Date.now }: { from: Coin; to: Coin; input: bigint; wallet?: string; slippageBps?: number; fee?: Fee | null; get?: Get; now?: () => number }): Promise<Quote> {
  if (from.id === to.id) throw new SwapError('Choose two different coins.');
  if (input <= 0n) throw new SwapError('Enter an amount.');
  const slip = BigInt(Math.min(MAX_SLIPPAGE_BPS, Math.max(1, Math.round(slippageBps))));
  let response: Response; try { response = await get(`${KYBER_API}/routes?${new URLSearchParams({ tokenIn: from.id, tokenOut: to.id, amountIn: input.toString(), gasInclude: 'true', ...(wallet ? { origin: wallet } : {}), ...feeQuery(fee) })}`, { headers, signal: AbortSignal.timeout(TIMEOUT) }); } catch { throw new SwapError('No price right now. Check your connection.'); }
  const body = await readJson(response, 'KyberSwap') as { data?: { routeSummary?: Summary; routerAddress?: string } }, s = body.data?.routeSummary;
  if (!s || !isAmount(s.amountOut) || BigInt(s.amountOut) <= 0n) throw new SwapError('Nobody trades this pair at this size right now. Try another amount or coin.');
  if (String(s.tokenIn).toLowerCase() !== from.id.toLowerCase() || String(s.tokenOut).toLowerCase() !== to.id.toLowerCase() || s.amountIn !== input.toString()) throw new SwapError('KyberSwap answered for a different swap, so nothing was prepared. Try again.');
  if (body.data?.routerAddress?.toLowerCase() !== KYBER_ROUTER.toLowerCase()) throw new SwapError('KyberSwap named a contract this page does not know, so swaps are paused. Nothing was sent.');
  // KyberSwap keeps the last unit of rounding, so the minimum is counted from one unit less, exactly as in its own call data.
  const output = BigInt(s.amountOut), inputUsd = number(s.amountInUsd), outputUsd = number(s.amountOutUsd), gas = number(s.gas), price = number(s.gasPrice);
  const steps = Array.isArray(s.route) ? s.route.flat() as { exchange?: unknown }[] : [], names = [...new Set(steps.map(p => label(p.exchange, 24)).filter(Boolean))];
  return { chain: 'avalanche', from, to, input, output, minimum: (output - 1n) * (10_000n - slip) / 10_000n, slippageBps: Number(slip), impact: inputUsd && outputUsd ? Math.max(0, 1 - outputUsd / inputUsd) : null, inputUsd, outputUsd, feeBps: fee && fee.bps > 0 ? Math.min(MAX_FEE_BPS, fee.bps) : 0, ourFeeBps: fee && fee.bps > 0 ? Math.min(MAX_FEE_BPS, fee.bps) : 0,
    networkFee: gas && price ? gas * price / 1e18 : null, via: names.length ? `KyberSwap, ${names.length === 1 ? names[0] : `${names.length} exchanges`}` : 'KyberSwap', at: now(), problem: null, order: s };
}
/** A fresher price for a swap that was already agreed to: the minimum the visitor saw stays, or it is refused. */
export function keepMinimum(fresh: Quote, agreed: bigint): Quote {
  if (fresh.minimum >= agreed) return fresh;
  const base = fresh.output - 1n, bps = base > agreed ? Number((base - agreed) * 10_000n / base) : 0;
  if (bps < 5) throw new SwapError('The price moved past your limit, so nothing was sent. Check the new amount and try again.');
  return { ...fresh, slippageBps: bps, minimum: base * BigInt(10_000 - bps) / 10_000n };
}
export type Call = { to: Address; data: Hex; value: bigint };
/** Asks for the call and refuses it unless every important field is exactly what was agreed. */
export async function buildAvalanche({ quote, wallet, fee = null, get = fetch, now = Date.now }: { quote: Quote; wallet: Address; fee?: Fee | null; get?: Get; now?: () => number }): Promise<Call> {
  let response: Response;
  try { response = await get(`${KYBER_API}/route/build`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, signal: AbortSignal.timeout(TIMEOUT), body: JSON.stringify({ routeSummary: quote.order, sender: wallet, recipient: wallet, origin: wallet, slippageTolerance: quote.slippageBps, deadline: Math.floor(now() / 1000) + 600, source: CLIENT }) }); }
  catch { throw new SwapError('The swap could not be prepared. Check your connection.'); }
  const body = await readJson(response, 'KyberSwap') as { data?: { data?: string; routerAddress?: string } }, data = body.data?.data;
  if (typeof data !== 'string' || !/^0x[0-9a-f]+$/i.test(data)) throw new SwapError('The price moved while this swap was prepared. Try again with a fresh price.');
  const call: Call = { to: getAddress(body.data?.routerAddress ?? NATIVE), data: data as Hex, value: quote.from.native ? quote.input : 0n };
  checkCall(call, { quote, wallet, fee }); return call;
}
export function checkCall(call: Call, { quote, wallet, fee = null }: { quote: Pick<Quote, 'from' | 'to' | 'input' | 'minimum'>; wallet: Address; fee?: Fee | null }): void {
  const stop = (why: string): never => { throw new SwapError(`${why}, so it was stopped. Nothing was sent.`); };
  if (call.to !== KYBER_ROUTER) stop('This swap names a contract this page does not know');
  if (call.value !== (quote.from.native ? quote.input : 0n)) stop('This swap would send a different amount of AVAX');
  let decoded; try { decoded = decodeFunctionData({ abi: routerAbi, data: call.data }); } catch { return stop('This swap could not be read'); }
  const desc = decoded.functionName === 'swap' ? decoded.args[0].desc : decoded.args[1], same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  if (!same(desc.srcToken, quote.from.id) || !same(desc.dstToken, quote.to.id)) stop('This swap is for different coins');
  if (!same(desc.dstReceiver, wallet)) stop('This swap would pay somebody else');
  if (desc.amount !== quote.input) stop('This swap is for a different amount');
  if (desc.minReturnAmount < quote.minimum) stop('This swap allows a worse price than you agreed to');
  // Bits 1, 8 and 16 of the router: fill only a part, or burn coins of the sender. No normal route uses them.
  if (desc.flags & 0x19n) stop('This swap uses an option this page does not allow');
  if (desc.permit !== '0x') stop('This swap also asks for a spending permission');
  if (desc.feeReceivers.length !== desc.feeAmounts.length || desc.feeReceivers.some((receiver, i) => desc.feeAmounts[i]! > 0n && !(fee && fee.bps > 0 && same(receiver, fee.receiver)))) stop('This swap charges a fee we did not ask for');
}
