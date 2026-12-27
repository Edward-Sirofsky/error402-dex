// What a payment was really worth, read from the network or from the card shop. The browser only names it.
import { decodeFunctionData, hexToString } from 'viem';
import type { Seen } from '../../sponsors/src/chain.js';
import { markets } from '../../markets/src/charts.js';
import { isFree, isStable } from '../../markets/src/fees.js';
import { known } from '../../markets/src/jupiter.js';
import { AVALANCHE_COINS, KYBER_ROUTER, routerAbi, searchAvalanche } from '../../markets/src/kyber.js';
import { ROUTERS } from '../../markets/src/sol-guard.js';
import { WRAPPED_SOL } from '../../markets/src/sol-message.js';
import type { Coin } from '../../markets/src/types.js';
import { DOLLAR } from './rules.js';

/** This will never count, whenever it is asked again. */
export class Never extends Error {}
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export type Side = { id: string; amount: bigint };
/** Otherwise the same dollars could go back and forth until the goal is reached, at no cost. */
const FREE = 'Stablecoin swaps have no fee, so they do not count.';

/** A swap on Avalanche, if it came through error402: our fee is in it, or KyberSwap wrote down our name (that is how sponsored swaps look). */
export function avalancheSwap({ tx, receipt }: Pick<Seen, 'tx' | 'receipt'>, wallet: string, receiver: string | null): { paid: Side; got: Side } {
  if (receipt.status !== '0x1') throw new Never('This swap failed.');
  if (!same(tx.from, wallet) || !tx.to || !same(tx.to, KYBER_ROUTER)) throw new Never('This is not a swap of this wallet.');
  let call; try { call = decodeFunctionData({ abi: routerAbi, data: tx.input }); } catch { throw new Never('This is not a swap.'); }
  const desc = call.functionName === 'swap' ? call.args[0].desc : call.args[1], note = call.functionName === 'swap' ? call.args[0].clientData : call.args[3];
  let source: unknown; try { source = (JSON.parse(hexToString(note)) as { Source?: unknown }).Source; } catch { source = null; }
  const ours = receiver !== null && desc.feeReceivers.some((to, i) => same(to, receiver) && (desc.feeAmounts[i] ?? 0n) > 0n);
  if (!ours && source !== 'error402') throw new Never('This swap was not made on error402.');
  if (!same(desc.dstReceiver, wallet) || same(desc.srcToken, desc.dstToken)) throw new Never('This is not a swap of this wallet.');
  if (isFree(desc.srcToken, desc.dstToken)) throw new Never(FREE);
  return { paid: { id: desc.srcToken, amount: desc.amount }, got: { id: desc.dstToken, amount: desc.minReturnAmount } };
}

type Balance = { mint: string; owner?: string; uiTokenAmount: { amount: string } };
export type SolanaTx = { blockTime: number | null; transaction: { message: { header: { numRequiredSignatures: number }; accountKeys: string[]; instructions: { programIdIndex: number }[] } }; meta: { err: unknown; preBalances: number[]; postBalances: number[]; preTokenBalances: Balance[]; postTokenBalances: Balance[]; loadedAddresses?: { writable: string[]; readonly: string[] } } | null };
/** What left and what entered the wallet in a swap that one of Jupiter's routers carried out. */
export function solanaSwap(t: SolanaTx, wallet: string, receiver: string | null): { paid: Side[]; got: Side[] } {
  const { message } = t.transaction, meta = t.meta; if (!meta || meta.err) throw new Never('This swap failed.');
  const keys = [...message.accountKeys, ...(meta.loadedAddresses?.writable ?? []), ...(meta.loadedAddresses?.readonly ?? [])], place = message.accountKeys.slice(0, message.header.numRequiredSignatures).indexOf(wallet);
  if (place < 0) throw new Never('This is not a swap of this wallet.'); if (!message.instructions.some(i => Object.hasOwn(ROUTERS, keys[i.programIdIndex] ?? ''))) throw new Never('This is not a swap.');
  // SOL can sit in the wallet itself or in a wrapped account. Both are the same coin.
  const moved = new Map<string, bigint>([[WRAPPED_SOL, BigInt(meta.postBalances[place]!) - BigInt(meta.preBalances[place]!)]]), add = (list: Balance[], sign: bigint) => { for (const b of list) if (b.owner === wallet) moved.set(b.mint, (moved.get(b.mint) ?? 0n) + sign * BigInt(b.uiTokenAmount.amount)); };
  add(meta.preTokenBalances, -1n); add(meta.postTokenBalances, 1n);
  const sides = [...moved].map(([id, amount]) => ({ id, amount })), paid = sides.filter(s => s.amount < 0n).map(s => ({ ...s, amount: -s.amount })), got = sides.filter(s => s.amount > 0n);
  if (!paid.length || !got.length) throw new Never('This is not a swap.');
  // A bit of SOL always moves for the network, so it only counts as the coin of a side when nothing else is there.
  const coins = (side: Side[]) => { const others = side.filter(s => s.id !== WRAPPED_SOL); return others.length ? others : side; };
  if ([...coins(paid), ...coins(got)].every(s => isStable(s.id))) throw new Never(FREE);
  // Our fee in it shows that it was made here. Without a fee address nobody can tell, so then every swap through Jupiter counts.
  const held = (list: Balance[], mint: string) => list.reduce((sum, b) => b.owner === receiver && b.mint === mint ? sum + BigInt(b.uiTokenAmount.amount) : sum, 0n);
  if (receiver && receiver !== wallet && !meta.postTokenBalances.some(b => b.owner === receiver && held(meta.postTokenBalances, b.mint) > held(meta.preTokenBalances, b.mint))) throw new Never('This swap was not made on error402.');
  return { paid, got };
}

const worth = (amount: bigint, coin: Pick<Coin, 'decimals'>, price: number) => Math.round(price * Number(amount) / 10 ** coin.decimals * DOLLAR);
/** Only coins on a checked list have a price that counts. Otherwise somebody could make a coin, call it valuable and swap it with themself. */
async function avalanchePrice(id: string, get: typeof fetch): Promise<{ coin: Coin; price: number } | null> {
  const coin = AVALANCHE_COINS.find(c => same(c.id, id)) ?? (await searchAvalanche(id, get)).find(c => same(c.id, id)); if (!coin?.verified) return null;
  const from = coin.native ? AVALANCHE_COINS.find(c => c.symbol === 'WAVAX')!.id : coin.id, price = (await markets('avalanche', [from], get)).get(from.toLowerCase())?.price; if (!price || price <= 0) throw new Error('No price'); return { coin, price };
}
/** Millionths of a dollar. What was paid decides; if that coin is not a checked one, what came back does. */
export async function avalancheWorth({ paid, got }: { paid: Side; got: Side }, get: typeof fetch): Promise<number> {
  for (const side of [paid, got]) { const found = await avalanchePrice(side.id, get); if (found) return worth(side.amount, found.coin, found.price); }
  throw new Never('Neither coin of this swap is on the checked list.');
}
export async function solanaWorth({ paid, got }: { paid: Side[]; got: Side[] }, get: typeof fetch): Promise<number> {
  const coins = (await known([...new Set([...paid, ...got].map(s => s.id))], get)).filter(c => c.verified), sum = (sides: Side[]) => sides.reduce((all, s) => { const coin = coins.find(c => c.id === s.id); if (coin && !coin.price) throw new Error('No price'); return coin ? all + worth(s.amount, coin, coin.price!) : all; }, 0), out = sum(paid), back = sum(got);
  // The network fee also leaves the wallet, as a tiny bit of SOL. It must not stand in for a coin that has no checked price.
  if (!out && !back) throw new Never('Neither coin of this swap is on the checked list.'); return out * 2 >= back ? out : back;
}
