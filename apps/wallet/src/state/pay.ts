// Sending and swapping, from the owner's approval to the last answer of the network.
import { SwapError, type Coin, type Fee, type Quote } from '../../../../packages/markets/src/types';
import { encode58 } from '../../../../packages/markets/src/base58';
import { readTransaction } from '../../../../packages/markets/src/sol-message';
import { ENGINES, type Result, type Step } from '../../../../packages/wallet-check/src/live/engines';
import type { Address } from 'viem';
import { signEvm, signSolana } from '../core/sign';
import { short } from '../net/address';
import { nice } from '../net/amount';
import { signBitcoin, type Ready as BtcReady } from '../net/bitcoin';
import type { Ready as EvmReady } from '../net/evm';
import { addressOn, isEvm, type Net } from '../net/networks';
import type { Ready as SolReady } from '../net/solana';
import { checkPayment, NETWORK_FEE } from '../net/solana-tx';
import { log, note, settleOpen, update } from './log';
import { money, owner, refresh, swapped } from './money';
import { bitcoinPay, evmPay, solanaPay } from './pays';
import { withKeys, withOwner } from './session';
import { spent } from './spent';
import { isFree } from '../../../../packages/markets/src/fees';

export type Ready = EvmReady | SolReady | BtcReady;
/** What came back to us from our own payments can be used before the network has confirmed it. */
const ownIds = (): Set<string> => new Set(log.get().list.filter(e => e.chain === 'bitcoin' && e.state === 'waiting').map(e => e.id));
export const prepare = (net: Net, coin: Coin, to: string, amount: bigint): Promise<Ready> => isEvm(net) ? evmPay[net].prepare({ from: owner().evm, to: to as Address, coin, amount }) : net === 'bitcoin' ? bitcoinPay.prepare({ from: owner().bitcoin, to, coin, amount }, ownIds()) : solanaPay.prepare({ from: owner().solana, to, coin, amount });
/** Everything about a prepared payment that the owner should know, in one shape for all networks. */
export function facts(r: Ready): { fee: bigint; most: boolean; opening: boolean; arrives: bigint; warn: 'program' | 'new' | null } {
  if (r.chain === 'solana') return { fee: r.fee + r.opening, most: false, opening: r.opening > 0n, arrives: r.arrives, warn: r.fresh ? 'new' : null };
  if (r.chain === 'bitcoin') return { fee: r.fee, most: false, opening: false, arrives: r.payment.amount, warn: r.fresh ? 'new' : null };
  return { fee: r.fee, most: true, opening: false, arrives: r.payment.amount, warn: r.contract ? 'program' : r.fresh ? 'new' : null };
}
/** The most of a network's own coin that can go to this address. */
export const most = (net: Net, to: string, held: bigint): Promise<bigint> => isEvm(net) ? evmPay[net].most(owner().evm, to as Address) : net === 'bitcoin' ? bitcoinPay.most(owner().bitcoin, to, ownIds()) : Promise.resolve(held > NETWORK_FEE ? held - NETWORK_FEE : 0n);
/** Asks the owner, signs, writes it down, sends. `sending` is called as soon as the owner has approved. */
export async function pay(ready: Ready, name: string | null, sending: () => void): Promise<string> {
  const { coin, amount, to } = ready.payment, title = `Sent ${nice(amount, coin.decimals)} ${coin.symbol}`, detail = `To ${name ?? short(to)}`, why = `Send ${nice(amount, coin.decimals)} ${coin.symbol}`;
  if (ready.chain === 'bitcoin') {
    const signed = await withOwner(why, true, async key => { sending(); return withKeys(key, async k => signBitcoin(ready.plan, k.bitcoin)); });
    note({ id: signed.id, chain: 'bitcoin', kind: 'send', title, detail, at: Date.now(), state: 'waiting', wallet: ready.payment.from, to });
    // Accepted is not confirmed yet, which takes Bitcoin about ten minutes. Activity follows it to the end.
    try { await bitcoinPay.send(signed); return signed.id; } catch (error) { if (error instanceof SwapError && !error.sent) update(signed.id, { state: 'failed' }); throw error; } finally { void refresh('bitcoin'); }
  }
  if (ready.chain !== 'solana') {
    const net = ready.chain, api = evmPay[net], signed = await withOwner(why, true, async key => { sending(); return withKeys(key, k => signEvm(ready.tx, k.evm, k.addresses.evm)); });
    note({ id: signed.hash, chain: net, kind: 'send', title, detail, at: Date.now(), state: 'waiting', wallet: ready.payment.from, to, nonce: ready.tx.nonce });
    return finish(signed.hash, net, async () => { await api.broadcast(signed); await api.follow(signed.hash); });
  }
  const signed = await withOwner(why, true, async key => { sending(); // The time it took to approve may have made the prepared one too old, so it is prepared once more with exactly the same content.
    const fresh = await solanaPay.prepare(ready.payment); checkPayment(fresh.base64, ready.payment); if (fresh.opening > ready.opening || fresh.arrives < ready.arrives) throw new SwapError('The cost of this payment changed, so nothing was signed. Look at it again.');
    return { base64: await withKeys(key, async k => signSolana(fresh.base64, k.solana, k.addresses.solana)), blockhash: fresh.blockhash }; }), id = encode58(readTransaction(signed.base64).signatures[0]!);
  note({ id, chain: 'solana', kind: 'send', title, detail, at: Date.now(), state: 'waiting', wallet: ready.payment.from, to, blockhash: signed.blockhash });
  return finish(id, 'solana', () => solanaPay.send(signed.base64, id, signed.blockhash));
}
/** Follows something that was sent to its end, and writes down how it went. */
export async function finish(id: string, chain: Net, run: () => Promise<unknown>): Promise<string> {
  try { await run(); update(id, { state: 'done' }); return id; } catch (error) { if (error instanceof SwapError && !error.sent) update(id, { state: 'failed' }); throw error; } finally { void refresh(chain); }
}
export const approval = (q: Quote): string => `Swap ${nice(q.input, q.from.decimals)} ${q.from.symbol} for ${q.to.symbol}`;
/** The website's swap engine does the work. It gets this app's keys as if they were a connected wallet, for this one swap only. */
export async function swap(quote: Quote, fee: Fee | null, onStep: (step: Step) => void): Promise<Result> {
  const engine = ENGINES[quote.chain], was = money.get()[quote.chain].of(quote.from), me = owner(), nothing = { name: '402', icon: null, watch: () => () => {}, close: () => {} }, title = `Swapped ${nice(quote.input, quote.from.decimals)} ${quote.from.symbol}`;
  return withOwner(approval(quote), true, async key => {
    let id = ''; const started = (i: string, more: { nonce?: number; blockhash?: string }) => { id = i; note({ id, chain: quote.chain, kind: 'swap', title, detail: `For ${quote.to.symbol}`, at: Date.now(), state: 'waiting', wallet: addressOn(me, quote.chain), ...more }); };
    const wallet = quote.chain === 'avalanche' ? { chain: 'avalanche' as const, ...nothing, address: me.evm, provider: evmPay.avalanche.swapper(me.evm, { from: quote.from, input: quote.input }, async tx => { const s = await withKeys(key, k => signEvm(tx, k.evm, k.addresses.evm)); if (tx.to !== quote.from.id) started(s.hash, { nonce: tx.nonce }); return s; }) as never }
      : { chain: 'solana' as const, ...nothing, address: me.solana, sign: async (list: string[]) => withKeys(key, async k => list.map(t => { const s = signSolana(t, k.solana, k.addresses.solana), parsed = readTransaction(s); if (parsed.parsed.payer === me.solana) started(encode58(parsed.signatures[0]!), { blockhash: parsed.parsed.blockhash }); return s; })) };
    try { const r = await engine.swap({ quote, wallet, fee, onStep }); swapped(quote.chain, { from: quote.from, to: quote.to, paid: r.paid, received: r.received ?? quote.output, was }); if (id && id !== r.id) update(id, { id: r.id, state: 'done' }); else if (!id) { started(r.id, {}); update(r.id, { state: 'done' }); } update(r.id, { state: 'done', detail: r.received ? `Got ${nice(r.received, quote.to.decimals)} ${quote.to.symbol}` : `For ${quote.to.symbol}` }); if (!isFree(quote.from.id, quote.to.id)) spent.add({ kind: quote.chain, id: r.id, wallet: addressOn(me, quote.chain) }); return r; }
    catch (error) { if (id && !(error instanceof SwapError && error.sent)) update(id, { state: 'failed' }); else if (id) void settleOpen(); throw error; } finally { void refresh(quote.chain); }
  });
}
/** Practice on the test network, asked for by our website. `take` is the last moment for the website to have changed its mind. */
export async function practice(ask: { to: string; data: string; value: string; gas: string }, title: string, take: () => void, sent: (id: string) => void): Promise<string> {
  const api = evmPay.zksys, me = owner().evm, signed = await withOwner(title, true, async key => { take(); const { tx } = await api.call(me, ask); return { nonce: tx.nonce, ...await withKeys(key, k => signEvm(tx, k.evm, k.addresses.evm)) }; });
  note({ id: signed.hash, chain: 'zksys', kind: 'swap', title, detail: 'From the website', at: Date.now(), state: 'waiting', wallet: me, nonce: signed.nonce }); return finish(signed.hash, 'zksys', async () => { await api.broadcast(signed); sent(signed.hash); await api.follow(signed.hash); });
}
