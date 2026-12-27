// Swaps of real coins on Avalanche, for agents: find a coin, get a live price, and fill in a swap on error402.
// Nothing here can sign or send. The link carries two coins and an amount; the person approves in their own wallet.
import { formatUnits, isAddress, parseUnits } from 'viem';
import { feeFor, isFree } from '../../markets/src/fees.js';
import { AVALANCHE_COINS, quoteAvalanche, searchAvalanche } from '../../markets/src/kyber.js';
import { LIVE_API, parseLive, type Live } from '../../markets/src/live.js';
import { swapUrl } from '../../markets/src/swap-link.js';
import { SwapError, type Coin, type Quote } from '../../markets/src/types.js';

export type LiveNow = () => Live | Promise<Live>;
export type SwapWish = { from: string; to: string; amount?: string; amountUsd?: number };
/** The local program has no settings of its own, so it asks the website what is switched on. */
export const liveFrom = (site: string, get: typeof fetch = fetch): LiveNow => () => get(`${new URL(site).origin}${LIVE_API}`, { signal: AbortSignal.timeout(6000) }).then(r => r.ok ? r.json() : null).then(parseLive, () => parseLive(null));

/** What people say, and the coin on Avalanche that they mean. */
const SAID: Record<string, string> = { eth: 'WETH.e', weth: 'WETH.e', ethereum: 'WETH.e', btc: 'BTC.b', wbtc: 'BTC.b', bitcoin: 'BTC.b', link: 'LINK.e', chainlink: 'LINK.e', avalanche: 'AVAX', tether: 'USDT', usdt: 'USDT', dollars: 'USDC', usd: 'USDC' };
const short = (id: string) => `${id.slice(0, 6)}…${id.slice(-4)}`;
/** Strangers write the names of unknown coins, so for those only the symbol and the address are passed on to an agent. */
const about = (c: Coin) => ({ symbol: c.symbol, ...(c.verified ? { name: c.name } : {}), address: c.id, checked: c.verified });
export async function findCoin(text: string, search = searchAvalanche) {
  const found = (await search(text)).filter(c => c.symbol !== 'WAVAX' || /wavax|wrapped/i.test(text)).slice(0, 8);
  return { network: 'avalanche', coins: found.map(about), note: found.length ? 'checked: true means KyberSwap lists the coin as checked. For any other coin the person should compare the address with the project’s own website first. Use the address as from or to.' : 'No coin found. Ask for its address on Avalanche.' };
}
/** A symbol only ever stands for a checked coin. Anything else has to be named by its address. */
async function coin(text: string, search: typeof searchAvalanche): Promise<Coin> {
  const said = text.trim(), wanted = (SAID[said.toLowerCase()] ?? said).toLowerCase(), known = AVALANCHE_COINS.find(c => c.symbol.toLowerCase() === wanted || c.id.toLowerCase() === wanted); if (known) return known;
  const list = await search(said), address = isAddress(said, { strict: false }), same = list.filter(c => address ? c.id.toLowerCase() === said.toLowerCase() : c.verified && c.symbol.toLowerCase() === wanted);
  if (same.length === 1) return same[0]!;
  throw new SwapError(address ? 'KyberSwap does not know a coin at that address on Avalanche.' : same.length ? `More than one checked coin is called ${said.slice(0, 14)}. Use find_coin and give the address of the right one.` : `No checked coin called ${said.replace(/[^\w.$-]/g, '').slice(0, 14) || 'that'} on Avalanche. Use find_coin, and ask the person to confirm the address.`);
}
const usd = (v: number) => v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: v < 1 ? 4 : 2 });
const nice = (n: bigint, c: Coin) => `${Number(formatUnits(n, c.decimals)).toLocaleString('en-US', { maximumSignificantDigits: 8 })} ${c.symbol}`;
const percent = (v: number) => `${(v * 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
async function units(wish: SwapWish, from: Coin, ask: typeof quoteAvalanche): Promise<bigint> {
  if ((wish.amount === undefined) === (wish.amountUsd === undefined)) throw new SwapError('Give either amount or amountUsd.');
  if (wish.amount !== undefined) {
    const text = wish.amount.trim(); if (!/^\d{1,30}(\.\d{1,36})?$/.test(text) || (text.split('.')[1] ?? '').length > from.decimals) throw new SwapError(`Give the amount as a plain number with at most ${from.decimals} decimals, for example "1.5".`);
    const n = parseUnits(text, from.decimals); if (n <= 0n) throw new SwapError('The amount has to be more than zero.'); return n;
  }
  const one = 10n ** BigInt(from.decimals), price = (await ask({ from, to: AVALANCHE_COINS.find(c => c.symbol === (from.symbol === 'USDC' ? 'USDT' : 'USDC'))!, input: one })).inputUsd;
  if (!price) throw new SwapError(`There is no dollar price for ${from.symbol} right now. Give an amount of the coin instead.`);
  // Six digits are plenty for "about 50 dollars", and the person sees the exact amount before anything happens.
  const share = Number((wish.amountUsd! / price).toPrecision(6)), n = share < 1e20 ? parseUnits(share.toFixed(Math.min(18, from.decimals)), from.decimals) : 0n;
  if (n <= 0n) throw new SwapError('That is too small to swap.'); return n;
}
export async function priceSwap(wish: SwapWish, live: Live, { ask = quoteAvalanche, search = searchAvalanche }: { ask?: typeof quoteAvalanche; search?: typeof searchAvalanche } = {}) {
  const [from, to] = await Promise.all([coin(wish.from, search), coin(wish.to, search)]); if (from.id === to.id) throw new SwapError('Choose two different coins.');
  const input = await units(wish, from, ask), quote = await ask({ from, to, input, fee: feeFor(from.id, to.id, live.fees.avalanche) }), lost = quote.inputUsd && quote.outputUsd ? Math.max(0, 1 - quote.outputUsd / quote.inputUsd) : quote.impact;
  return { quote, answer: { network: 'avalanche', realCoins: true, done: false, youPay: nice(input, from), ...(quote.inputUsd ? { worth: usd(quote.inputUsd) } : {}), youGetAbout: nice(quote.output, to), youGetAtLeast: nice(quote.minimum, to),
    error402Fee: quote.ourFeeBps ? `${quote.ourFeeBps / 100}%, already included` : live.fees.avalanche && isFree(from.id, to.id) ? 'no fee, sponsored by error402' : 'none', networkFee: 'a small amount of AVAX, shown by the wallet', ...(lost === null ? { warning: 'There is no dollar price to compare this with.' } : lost > 0.03 ? { warning: `The person would lose ${percent(lost)} of the value on this swap. Say so and suggest a smaller amount.` } : {}),
    ...([from, to].some(c => !c.verified) ? { unchecked: [from, to].filter(c => !c.verified).map(c => `${c.symbol} at ${c.id} is not on KyberSwap’s list of checked coins. The person should compare the address with the project’s own website.`) } : {}),
    coins: { from: `${from.symbol} ${from.native ? '(network coin)' : short(from.id)}`, to: `${to.symbol} ${to.native ? '(network coin)' : short(to.id)}` } } };
}
export function swapReady(quote: Quote, site: string, live: Live) {
  const url = swapUrl(site, { chain: 'avalanche', from: quote.from.id, to: quote.to.id, amount: formatUnits(quote.input, quote.from.decimals) });
  return { swapUrl: url, open: live.swaps.avalanche, next: live.swaps.avalanche ? 'Give the person swapUrl as a clickable link. It opens error402 with this swap filled in and a fresh price. They check it and approve it in their own wallet. Nothing has been swapped yet, and you cannot see whether they do it.' : 'Swaps on Avalanche are not switched on at this site yet. The link shows the live price, but the swap button is still off. Say so.' };
}
