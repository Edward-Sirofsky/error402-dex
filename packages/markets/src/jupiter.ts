// Swaps on Solana through Jupiter, which compares every large exchange and market maker. error402 supplies no liquidity.
// The visitor's browser talks to Jupiter directly, so each visitor has their own allowance and nobody shares ours.
import { encode58, isSolanaAddress } from './base58.js';
import { buildTransaction, MAX_UNITS, unitLimit, unitPrice, unitPriceOf, type Part, type Tables } from './sol-build.js';
import { readHolding } from './sol-guard.js';
import { PROGRAM, tokenAccount, WRAPPED_SOL } from './sol-message.js';
import type { SolanaNode } from './sol-rpc.js';
import { isAmount, label, MAX_FEE_BPS, MAX_SLIPPAGE_BPS, number, readJson, BusyError, SwapError, type Coin, type Fee, type Quote } from './types.js';

const SWAP = 'https://api.jup.ag/swap/v2', DATA = 'https://lite-api.jup.ag', TIMEOUT = 12_000;
export const ICON_HOST = 'https://static.datapi.jup.ag/';
/** The logos of the three coins everybody starts with, so they are there even when Jupiter's list is slow. */
const logo = (file: string) => `${ICON_HOST}token-icons/${file}.webp`;
export const SOL: Coin = { id: WRAPPED_SOL, symbol: 'SOL', name: 'Solana', decimals: 9, icon: logo('79a96c7b893fd899512411dd07a8adf6f9e26dd135989f51d46ddb50f0b8bb6c'), verified: true, native: true, price: null, change: null, liquidity: null, volume: null, program: PROGRAM.token };
export const USDC: Coin = { id: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', symbol: 'USDC', name: 'USD Coin', decimals: 6, icon: logo('6c4e5669d2a438653105399865445682e4a6cb51e19e1e61dc97578cd27bb9b2'), verified: true, native: false, price: null, change: null, liquidity: null, volume: null, program: PROGRAM.token };
export const USDT: Coin = { ...USDC, id: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', symbol: 'USDT', name: 'USDT', icon: logo('36574a5ee2cd469e059d070180985e59fbd57c82a54ea95763fab39973174100') };
/** The coins in the list. Every other coin is found by searching for it. Prices come from Jupiter. */
export const POPULAR = [SOL, USDC, USDT].map(c => c.id);

type Get = typeof fetch;
export function coin(raw: unknown): Coin | null {
  const t = raw as Record<string, any> | null, decimals = number(t?.decimals);
  if (!t || !isSolanaAddress(t.id) || decimals === null || !Number.isInteger(decimals) || decimals < 0 || decimals > 18) return null;
  if (t.tokenProgram !== PROGRAM.token && t.tokenProgram !== PROGRAM.token2022) return null;
  const native = t.id === WRAPPED_SOL, symbol = label(t.symbol, 14) || 'Unknown';
  return { id: t.id, symbol: native ? 'SOL' : symbol, name: native ? 'Solana' : label(t.name, 40) || symbol, decimals, native, program: t.tokenProgram, verified: t.isVerified === true,
    icon: typeof t.icon === 'string' && t.icon.startsWith(ICON_HOST) ? t.icon : null, price: number(t.usdPrice), change: number(t.stats24h?.priceChange), liquidity: number(t.liquidity), volume: number(t.stats24h?.buyVolume) === null ? null : number(t.stats24h.buyVolume)! + (number(t.stats24h?.sellVolume) ?? 0) };
}
async function coins(path: string, get: Get): Promise<Coin[]> {
  let response: Response; try { response = await get(DATA + path, { signal: AbortSignal.timeout(TIMEOUT) }); } catch { throw new SwapError('The coin list did not load. Check your connection.'); }
  const body = await readJson(response, 'Jupiter'); if (!response.ok || !Array.isArray(body)) throw new SwapError('The coin list did not load. Try again in a moment.');
  return (body as unknown[]).map(coin).filter(c => c !== null);
}
export const popular = async (get: Get = fetch): Promise<Coin[]> => { const found = await coins(`/tokens/v2/search?query=${POPULAR.join(',')}`, get); return POPULAR.map(id => found.find(c => c.id === id)).filter(c => !!c); };
/** What is known about these exact coins, at most a hundred at a time. */
export const known = async (ids: string[], get: Get = fetch): Promise<Coin[]> => ids.length ? (await coins(`/tokens/v2/search?query=${ids.slice(0, 100).join(',')}`, get)).filter(c => ids.includes(c.id)) : [];
/** By name, symbol or address. Checked coins first, among them the one with exactly this symbol, then the ones that are easiest to trade. */
export async function search(text: string, get: Get = fetch): Promise<Coin[]> {
  const query = text.trim().slice(0, 60); if (!query) return [];
  const named = (c: Coin) => Number(c.verified && c.symbol.toLowerCase() === query.toLowerCase());
  return (await coins(`/tokens/v2/search?query=${encodeURIComponent(query)}`, get)).sort((a, b) => Number(b.verified) - Number(a.verified) || named(b) - named(a) || (b.liquidity ?? 0) - (a.liquidity ?? 0)).slice(0, 30);
}
export type Holdings = { sol: bigint; tokens: Map<string, bigint>; accounts: { address: string; mint: string }[] };
export async function holdings(wallet: string, get: Get = fetch): Promise<Holdings> {
  let response: Response; try { response = await get(`${DATA}/ultra/v1/holdings/${wallet}`, { signal: AbortSignal.timeout(TIMEOUT) }); } catch { throw new SwapError('Your balances did not load.'); }
  const body = await readJson(response, 'Jupiter'); if (!response.ok || !isAmount(body.amount)) throw new SwapError('Your balances did not load.');
  const tokens = new Map<string, bigint>(), accounts: Holdings['accounts'] = [];
  for (const [mint, list] of Object.entries((body.tokens ?? {}) as Record<string, unknown>)) for (const entry of Array.isArray(list) ? list : []) {
    if (!isSolanaAddress(entry?.account) || !isAmount(entry?.amount)) continue;
    accounts.push({ address: entry.account, mint }); tokens.set(mint, (tokens.get(mint) ?? 0n) + BigInt(entry.amount));
  }
  return { sol: BigInt(body.amount as string), tokens, accounts };
}

/** `requestId`: Jupiter sends it. Null: we put it together from `route`, and send it to the network ourselves. */
export type Order = { transaction: string; requestId: string | null; router: string; route?: Route };
export type Route = { payer: string; parts: Part[]; tables: Tables; blockhash: string; /** Millionths of a lamport per unit of work. */ price: bigint };
const NAMES: Record<string, string> = { metis: 'Jupiter', iris: 'Jupiter', jupiterz: 'JupiterZ', dflow: 'DFlow', okx: 'OKX' };
/** `slippageBps` null lets Jupiter choose it for this pair and moment, which is what most people should use. */
export type Question = { from: Coin; to: Coin; input: bigint; wallet?: string; slippageBps?: number | null; get?: Get; now?: () => number };
const slippage = (bps: number) => String(Math.min(MAX_SLIPPAGE_BPS, Math.max(1, Math.round(bps))));
const wide = `The price of this pair moves too much right now: you could get over ${MAX_SLIPPAGE_BPS / 100}% less than shown. Set the slippage yourself or try later.`;
/** The part both of Jupiter's ways have in common. */
function readAmounts(o: Record<string, unknown>, { from, to, input }: Question) {
  if (!isAmount(o.outAmount) || BigInt(o.outAmount) <= 0n) throw new SwapError(/route|liquidity|tradable/i.test(String(o.error ?? o.errorMessage ?? o.message ?? '')) ? 'Nobody trades this pair at this size right now. Try another amount or coin.' : 'No price for this pair right now.');
  if (o.inputMint !== from.id || o.outputMint !== to.id || o.inAmount !== input.toString()) throw new SwapError('Jupiter answered for a different swap, so nothing was prepared. Try again.');
  const output = BigInt(o.outAmount), slip = number(o.slippageBps) ?? 0, minimum = isAmount(o.otherAmountThreshold) && BigInt(o.otherAmountThreshold) > 0n ? BigInt(o.otherAmountThreshold) : output * BigInt(10_000 - Math.min(10_000, Math.max(0, Math.round(slip)))) / 10_000n;
  // However the slippage was chosen, nobody is asked to agree to less than this.
  return { output, slip, minimum, loose: minimum * 10_000n < output * BigInt(10_000 - MAX_SLIPPAGE_BPS) };
}
const sensible = ({ from, to, input }: Question) => { if (from.id === to.id) throw new SwapError('Choose two different coins.'); if (input <= 0n) throw new SwapError('Enter an amount.'); };
export async function quote({ from, to, input, wallet, slippageBps = null, without = [], get = fetch, now = Date.now }: Question & { without?: string[] }): Promise<Quote> {
  sensible({ from, to, input });
  const ask = new URLSearchParams({ inputMint: from.id, outputMint: to.id, amount: input.toString() });
  if (wallet) ask.set('taker', wallet);
  if (slippageBps !== null) ask.set('slippageBps', slippage(slippageBps));
  if (without.length) ask.set('excludeRouters', without.join(','));
  let response: Response; try { response = await get(`${SWAP}/order?${ask}`, { signal: AbortSignal.timeout(TIMEOUT) }); } catch { throw new SwapError('No price right now. Check your connection.'); }
  const o = await readJson(response, 'Jupiter'), { output, slip, minimum, loose } = readAmounts(o, { from, to, input });
  const inputUsd = number(o.inUsdValue), outputUsd = number(o.outUsdValue), impact = number(o.priceImpact) ?? number(o.priceImpactPct);
  const lamports = [o.signatureFeeLamports, o.prioritizationFeeLamports, o.rentFeeLamports].map(number);
  const code = number(o.errorCode), said = String(o.errorMessage ?? '');
  const problem = loose ? wide : !wallet ? null : typeof o.transaction === 'string' && o.transaction ? null : /insufficient funds/i.test(said) || code === 1 ? `Not enough ${from.symbol} in this wallet.` : /gas|sol/i.test(said) || code === 2 ? 'You need a little more SOL for the network fee.' : 'This swap cannot be prepared right now. Try another amount.';
  return { chain: 'solana', from, to, input, output, minimum, slippageBps: slip, impact: impact === null ? null : Math.max(0, -impact / (o.priceImpact === undefined ? 1 : 100)), inputUsd, outputUsd,
    feeBps: number(o.feeBps) ?? 0, ourFeeBps: 0, networkFee: wallet && lamports.some(l => l !== null) ? lamports.reduce<number>((sum, l) => sum + (l ?? 0), 0) / 1e9 : null, via: NAMES[String(o.router)] ?? 'Jupiter', at: now(), problem,
    order: !loose && typeof o.transaction === 'string' && o.transaction && typeof o.requestId === 'string' ? { transaction: o.transaction, requestId: o.requestId, router: String(o.router) } satisfies Order : null };
}

/** Coins in which our fee is collected, the best one first. One side of a swap has to be one of them, otherwise the swap has no fee of ours. */
export const FEE_COINS = [USDC.id, 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', SOL.id];
/** Finds the account that our fee of a swap goes to. It has to be ready: a swap that pays into a missing or frozen account would fail. */
export function feeDesk(node: Pick<SolanaNode, 'accounts'>, now = Date.now) {
  const seen = new Map<string, { there: boolean; until: number }>();
  const open = async (address: string, owner: string, mint: string): Promise<boolean> => {
    const known = seen.get(address); if (known && known.until > now()) return known.there;
    const held = readHolding((await node.accounts([address]))[0] ?? null), there = held?.owner === owner && held.mint === mint && !held.frozen; seen.set(address, { there, until: now() + (there ? 600_000 : 60_000) }); return there;
  };
  return async (receiver: string, from: string, to: string): Promise<string | null> => {
    for (const mint of FEE_COINS) if (mint === from || mint === to) { const address = tokenAccount(receiver, mint); if (await open(address, receiver, mint).catch(() => false)) return address; }
    return null;
  };
}
/** Jupiter gives every visitor five prices with a fee of ours in ten seconds. Somebody who types an amount asks for more than that,
 *  so questions queue up here, and only the newest one is still waiting. The more were asked just before, the longer it first waits
 *  for somebody to finish typing, so that there is always a place left for the final amount. `onWait` runs once when there is no place right away. */
export function turns(limit = 5, span = 10_500, now = () => Date.now(), wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms))) {
  let used: number[] = [], newest = 0;
  return { clear: () => { used = []; },
    take: (onWait?: () => void) => { const mine = ++newest; let settled = false; return async (): Promise<void> => {
      const lately = used.filter(at => now() - at < span).length; if (!settled && lately) await wait(lately * 150); settled = true;
      for (;;) {
        if (mine !== newest) throw new SwapError('A newer price is on its way.');
        const t = now(); used = used.filter(at => t - at < span && at <= t); if (used.length < limit) { used.push(t); return; }
        onWait?.(); await wait(200);
      }
    }; } };
}
/** What a swap would give with our fee, read from a price without it. Only for showing. */
export const lessFee = (q: Quote, bps: number): Quote => { const less = (n: bigint) => n * BigInt(10_000 - bps) / 10_000n; return { ...q, output: less(q.output), minimum: less(q.minimum), outputUsd: q.outputUsd === null ? null : q.outputUsd * (10_000 - bps) / 10_000, feeBps: bps, ourFeeBps: bps, order: null, problem: null, rough: true }; };
/** Limits for what people pay the network to be served soon, in millionths of a lamport per unit of work. */
const LOW = 100_000n, HIGH = 3_000_000n;
/** The transaction. `used`: how much work a test run was. The real run can be a good deal more when prices move, so there is plenty of room on top. */
export const assemble = (route: Route, used?: number): string => buildTransaction({ payer: route.payer, blockhash: route.blockhash, tables: route.tables, parts: [unitLimit(used ? used * 1.5 + 60_000 : MAX_UNITS), unitPrice(route.price), ...route.parts] });
/** The same question with our own fee in it. Jupiter only gives the steps here, takes nothing itself, and `account` gets the whole fee. */
export async function quoteOurs({ from, to, input, wallet, slippageBps = null, fee, account, opening = 0n, get = fetch, now = Date.now }: Question & { fee: Fee; account: string; /** Lamports to open the wallet's account for the new coin. */ opening?: bigint }): Promise<Quote> {
  sensible({ from, to, input }); const bps = Math.min(MAX_FEE_BPS, Math.max(1, Math.round(fee.bps)));
  // Without a wallet this only shows a price, so any address will do.
  const ask = new URLSearchParams({ inputMint: from.id, outputMint: to.id, amount: input.toString(), taker: wallet ?? fee.receiver, slippageBps: slippageBps === null ? 'rtse' : slippage(slippageBps), platformFeeBps: String(bps), feeAccount: account, computeUnitPricePercentile: 'veryHigh', maxBytes: '1200' });
  let response: Response; try { response = await get(`${SWAP}/build?${ask}`, { signal: AbortSignal.timeout(TIMEOUT) }); } catch { throw new BusyError('No price right now. Check your connection.'); }
  const o = await readJson(response, 'Jupiter'), { output, slip, minimum, loose } = readAmounts(o, { from, to, input }), impact = number(o.priceImpactPct), dollars = (c: Coin, n: bigint) => c.price ? c.price * Number(n) / 10 ** c.decimals : null;
  let order: Order | null = null, price = LOW;
  if (wallet && !loose) try {
    const list = (v: unknown) => (Array.isArray(v) ? v : v ? [v] : []) as Part[], hash = (o.blockhashWithMetadata as { blockhash?: unknown } | undefined)?.blockhash, wanted = unitPriceOf(list(o.computeBudgetInstructions)); price = wanted < LOW ? LOW : wanted > HIGH ? HIGH : wanted;
    const route: Route = { payer: wallet, parts: [...list(o.setupInstructions), ...list(o.swapInstruction), ...list(o.cleanupInstruction), ...list(o.otherInstructions)], tables: (o.addressesByLookupTableAddress ?? {}) as Tables, blockhash: encode58(Uint8Array.from(hash as number[])), price };
    order = { transaction: assemble(route), requestId: null, router: 'metis', route };
  } catch (error) { if (error instanceof SwapError) throw error; throw new SwapError('Jupiter did not answer properly. Try again in a moment.'); }
  return { chain: 'solana', from, to, input, output, minimum, slippageBps: slip, impact: impact === null ? null : Math.abs(impact), inputUsd: dollars(from, input), outputUsd: dollars(to, output),
    feeBps: bps, ourFeeBps: bps, networkFee: wallet ? Number(5000n + price * 300_000n / 1_000_000n + opening) / 1e9 : null, via: 'Jupiter', at: now(), problem: loose ? wide : null, order };
}
export type Landed = { signature: string; input: bigint | null; output: bigint | null };
/** Hands the signed transaction to Jupiter, which sends it and waits for the result. Safe to repeat with the same transaction. An error without an id means that the answer got lost. */
export async function execute(order: Pick<Order, 'requestId'>, signedTransaction: string, id: string, get: Get = fetch): Promise<Landed> {
  let response: Response, o: Record<string, unknown>;
  try { response = await get(`${SWAP}/execute`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ signedTransaction, requestId: order.requestId }), signal: AbortSignal.timeout(90_000) }); o = await readJson(response, 'Jupiter'); }
  catch { throw new SwapError('Sent, but the answer got lost. This page is checking the network. Do not swap again yet.', true); }
  const signature = typeof o.signature === 'string' && o.signature ? o.signature : id;
  if (o.status === 'Success') return { signature, input: isAmount(o.totalInputAmount) ? BigInt(o.totalInputAmount) : null, output: isAmount(o.totalOutputAmount) ? BigInt(o.totalOutputAmount) : null };
  const code = number(o.code);
  // These codes mean that Jupiter refused it before it reached the network. Anything else is looked up on the network first.
  if (code === -1 || code === -2 || code === -3 || code === -2002 || code === -2003 || code === -2004) throw new SwapError('The price moved before your swap went out, so nothing was swapped. Try again.');
  throw new SwapError('Jupiter reported a problem with this swap. This page is checking the network. Do not swap again yet.', true, signature);
}
