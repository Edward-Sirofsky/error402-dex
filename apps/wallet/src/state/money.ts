// What is in the wallet on every network, and its value.
import { erc20Abi, type Address } from 'viem';
import { known } from '../../../../packages/markets/src/jupiter';
import { AVALANCHE_COINS, listed } from '../../../../packages/markets/src/kyber';
import { label, number, SwapError, type ChainId, type Coin } from '../../../../packages/markets/src/types';
import { counted, ENGINES, worth, type Balances, type Moved } from '../../../../packages/wallet-check/src/live/engines';
import type { Addresses } from '../core/keys';
import { addressOn, BTC, ETHEREUM_COINS, INFO, NETS, ZKSYS_COINS, type Net } from '../net/networks';
import { withPrices } from '../net/prices';
import { bitcoinPay, evmPay } from './pays';
import { session } from './session';
import { kept, store } from './store';

export type Holding = { chain: Net; coin: Coin; amount: bigint };
export type Side = { list: Holding[]; of: (coin: Coin) => bigint; hidden: number; at: number; error: string | null; busy: boolean };
const empty: Side = { list: [], of: () => 0n, hidden: 0, at: 0, error: null, busy: false };
const nothing = (): Record<Net, Side> => ({ bitcoin: empty, ethereum: empty, solana: empty, avalanche: empty, zksys: empty });
/** `coins`: what the swap page offers first. */
export const money = store<Record<Net, Side> & { coins: Record<ChainId, Coin[]> }>({ ...nothing(), coins: { avalanche: [], solana: [] } });

/** The coins people hold most on a network, from KyberSwap's own list of checked coins. Asked once a day. */
async function common(net: 'ethereum' | 'avalanche'): Promise<Coin[]> {
  const place = `list.${net}`, had = kept.read<{ at: number; list: unknown[] }>(place, { at: 0, list: [] }, v => Array.isArray((v as { list?: unknown }).list)), built = net === 'avalanche' ? AVALANCHE_COINS : ETHEREUM_COINS; let raw = had.list;
  if (Date.now() - had.at > 86_400_000 || !raw.length) try {
    const answer = await fetch(`https://ks-setting.kyberswap.com/api/v1/tokens?${new URLSearchParams({ chainIds: net === 'avalanche' ? '43114' : '1', isWhitelisted: 'true', pageSize: '100', page: '1' })}`, { signal: AbortSignal.timeout(9000) }).then(r => r.json()) as { data?: { tokens?: Record<string, unknown>[] } }, list = (answer.data?.tokens ?? []).map(t => ({ address: t.address, symbol: t.symbol, name: t.name, decimals: number(t.decimals), logoURI: t.logoURI, isWhitelisted: t.isWhitelisted, isHoneypot: t.isHoneypot, isFOT: t.isFOT }));
    if (list.length) { raw = list; kept.write(place, { at: Date.now(), list }); }
  } catch { /* The short built-in list still works. */ }
  return raw.map(listed).filter(c => c !== null).filter(c => c.verified && !c.native && !built.some(a => a.id === c.id));
}
/** Coins somebody added by hand because they are on no list. */
const allAdded = (): Partial<Record<Net, Coin[]>> => kept.read<Partial<Record<Net, Coin[]>>>('added', {}, v => typeof v === 'object' && Object.values(v as object).every(Array.isArray));
export const added = (net: Net): Coin[] => allAdded()[net] ?? [];
export const addCoin = (net: Net, coin: Coin): void => kept.write('added', { ...allAdded(), [net]: [...added(net).filter(c => c.id !== coin.id), { ...coin, price: null, change: null }].slice(-40) });

const byWorth = (a: { coin: Coin; amount: bigint }, b: { coin: Coin; amount: bigint }) => worth(b.coin, b.amount) - worth(a.coin, a.amount);
/** Ethereum and zkSYS: the balance of every coin on the list, asked in one go. */
async function onEvm(net: 'ethereum' | 'zksys', owner: Address): Promise<Balances> {
  const { client } = evmPay[net], list = net === 'ethereum' ? [...ETHEREUM_COINS, ...await common('ethereum'), ...added(net)] : [...ZKSYS_COINS, ...added(net)];
  const amounts = await Promise.all(list.map(c => (c.native ? client.getBalance({ address: owner }) : client.readContract({ address: c.id as Address, abi: erc20Abi, functionName: 'balanceOf', args: [owner] })).catch(() => null))); if (amounts[0] === null) throw new SwapError('Your balances did not load.');
  const held = new Map(list.map((c, i) => [c.id, amounts[i] ?? 0n])), mine = list.filter(c => held.get(c.id)! > 0n), coins = net === 'ethereum' ? await withPrices('ethereum', mine) : mine; return { of: c => held.get(c.id) ?? 0n, coins: coins.map(coin => ({ coin, amount: held.get(coin.id)! })).sort(byWorth), hidden: 0 };
}
async function onBitcoin(owner: string): Promise<Balances> { const amount = await bitcoinPay.balance(owner), [coin] = amount ? await withPrices('bitcoin', [BTC]) : [BTC]; return { of: c => c.id === BTC.id ? amount : 0n, coins: amount ? [{ coin: coin!, amount }] : [], hidden: 0 }; }
/** The last swap of each network, counted in until the balances have caught up with it. */
const moves: Partial<Record<ChainId, Moved>> = {};
export const swapped = (chain: ChainId, move: Omit<Moved, 'until'>): void => { moves[chain] = { ...move, until: Date.now() + 60_000 }; };
/** Avalanche and Solana: the same code as on the website, which also brings the prices. */
async function onSwapChain(chain: ChainId, owner: string): Promise<Balances & { popular: Coin[] }> {
  const more = chain === 'avalanche' ? [...await common('avalanche'), ...added(chain)] : added(chain), found = counted(await ENGINES[chain].balances(owner, more), moves[chain] ?? null); let coins = found.coins;
  const popular = await ENGINES[chain].popular(chain === 'avalanche' ? coins.map(c => c.coin) : []).catch(() => []); coins = coins.map(c => ({ ...c, coin: popular.find(p => p.id === c.coin.id) ?? c.coin }));
  if (chain === 'solana') { const lost = added(chain).filter(c => found.of(c) > 0n && !coins.some(x => x.coin.id === c.id)); if (lost.length) { const fresh = await known(lost.map(c => c.id)).catch(() => lost); coins = [...coins, ...lost.map(c => ({ coin: fresh.find(f => f.id === c.id) ?? c, amount: found.of(c) }))]; } }
  return { ...found, coins, popular };
}
const asked: Partial<Record<Net, Promise<void>>> = {};
/** Networks that get one more try soon, because a phone that just woke up is often not online yet. */
const late = new Set<Net>();
export function refresh(net: Net): Promise<void> {
  return asked[net] ??= (async () => {
    const me = session.get().me; if (!me) return; const owner = addressOn(me, net), still = () => { const now = session.get().me; return !!now && addressOn(now, net) === owner; }; money.set({ [net]: { ...money.get()[net], busy: true } });
    try {
      const found: Balances & { popular?: Coin[] } = net === 'bitcoin' ? await onBitcoin(owner) : net === 'ethereum' || net === 'zksys' ? await onEvm(net, owner as Address) : await onSwapChain(net, owner); if (!still()) return;
      money.set({ [net]: { list: found.coins.map(c => ({ chain: net, ...c })).sort(byWorth), of: found.of, hidden: found.hidden, at: Date.now(), error: null, busy: false }, ...(found.popular?.length ? { coins: { ...money.get().coins, [net]: found.popular.slice(0, 12) } } : {}) });
    } catch (error) { if (still()) money.set({ [net]: { ...money.get()[net], busy: false, error: error instanceof SwapError ? error.message : `${INFO[net].name} did not answer.` } }); if (still() && !late.has(net)) { late.add(net); setTimeout(() => { void refresh(net).finally(() => late.delete(net)); }, 6_000); } }
  })().finally(() => { delete asked[net]; });
}
export const refreshAll = (): Promise<unknown> => Promise.all(NETS.map(refresh));
export const forgetMoney = (): void => { delete moves.solana; delete moves.avalanche; money.set(nothing()); };
/** Everything together, the most valuable first and test coins last. */
export const holdings = (m = money.get()): Holding[] => NETS.flatMap(n => m[n].list).sort((a, b) => Number(INFO[a.chain].test) - Number(INFO[b.chain].test) || byWorth(a, b));
/** In dollars. Test coins never count. */
export const total = (m = money.get()): number => NETS.reduce((sum, n) => sum + (INFO[n].test ? 0 : m[n].list.reduce((s, h) => s + worth(h.coin, h.amount), 0)), 0);
export const owner = (): Addresses => { const me = session.get().me; if (!me) throw new Error('The wallet is locked.'); return me; };
/** A coin somebody types in by its address, because it is on no list. */
export async function lookUp(net: Exclude<Net, 'bitcoin'>, address: string): Promise<Coin> {
  if (net === 'solana') { const [coin] = await known([address]); if (!coin) throw new SwapError('There is no coin at this address on Solana.'); return coin; }
  const { client } = evmPay[net], ask = { address: address as Address, abi: erc20Abi } as const, [symbol, name, decimals] = await Promise.all([client.readContract({ ...ask, functionName: 'symbol' }), client.readContract({ ...ask, functionName: 'name' }), client.readContract({ ...ask, functionName: 'decimals' })]).catch(() => { throw new SwapError(`There is no coin at this address on ${INFO[net].name}.`); });
  const short = label(symbol, 16); if (!short || decimals > 36) throw new SwapError('This coin does not follow the usual rules, so it was not added.'); const listed = net === 'zksys' ? ZKSYS_COINS : [...(net === 'ethereum' ? ETHEREUM_COINS : AVALANCHE_COINS), ...await common(net)];
  return listed.find(c => c.id.toLowerCase() === address.toLowerCase()) ?? { id: address, symbol: short, name: label(name, 40) || short, decimals, icon: null, verified: false, native: false, price: null, change: null, liquidity: null, volume: null };
}
