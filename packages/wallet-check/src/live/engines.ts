// One shape for both mainnet chains, so that the swap page does not need to know which router or wallet is behind it.
import { createPublicClient, encodeFunctionData, erc20Abi, http, numberToHex, type Address, type Hex } from 'viem';
import { avalanche } from 'viem/chains';
import { markets } from '../../../markets/src/charts';
import { assemble, execute, feeDesk, holdings, known, lessFee, popular, quote as jupiterQuote, quoteOurs, search, SOL, turns, USDC, USDT, type Landed, type Order } from '../../../markets/src/jupiter';
import { AVALANCHE, AVALANCHE_COINS, AVAX, buildAvalanche, keepMinimum, KYBER_ROUTER, quoteAvalanche, searchAvalanche } from '../../../markets/src/kyber';
import { viaRelay } from '../../../markets/src/kyber-relay';
import { checkSwap, readSigned, UnknownRoute } from '../../../markets/src/sol-guard';
import { tokenAccount } from '../../../markets/src/sol-message';
import { SOLANA_FAST, SOLANA_RPC, solanaNode } from '../../../markets/src/sol-rpc';
import { land } from '../../../markets/src/sol-send';
import { BusyError, SwapError, type ChainId, type Coin, type Fee, type Quote } from '../../../markets/src/types';
import { classifyWalletError, singleSend, walletSaid } from '../wallet';
import { onAvalanche, type AvalancheConnection } from './avalanche-wallets';
import { swaps, type OpenSwap, type Settled } from './open-swap';
import type { SolanaConnection } from './solana-wallets';
import { liveNow } from './switch';

/** `phone`: the 402 app on a phone, which looks up its own price and makes the whole swap by itself. */
export type Wallet = (({ chain: 'solana' } & SolanaConnection) | ({ chain: 'avalanche' } & AvalancheConnection)) & { phone?: (quote: Quote, onStep: (step: Step) => void) => Promise<Result> };
export type Balances = { of: (coin: Coin) => bigint; /** Everything in the wallet that is known, with prices. */ coins: { coin: Coin; amount: bigint }[]; hidden: number };
export type Step = 'checking' | 'allowing' | 'signing' | 'sending';
export type Result = { id: string; paid: bigint; /** Null when the exact amount could not be read. */ received: bigint | null };
type Ask = { from: Coin; to: Coin; input: bigint; wallet?: string; slippageBps: number | null; fee: Fee | null; /** Gets a price to show when the real one takes longer. */ onRough?: (quote: Quote) => void };
export interface Engine {
  chain: ChainId; label: string; start: [Coin, Coin]; first: Coin[]; /** Known coins that are only found by searching, so that the list stays short. */ quiet: string[]; /** Milliseconds between fresh prices. */ every: number;
  /** Kept back when somebody swaps "Max" of the chain's own coin, so that the network fee can still be paid. */ reserve: bigint;
  router: { name: string; url: string }; tx: (id: string) => string; coin: (id: string) => string; explorer: string;
  popular: (also?: Coin[]) => Promise<Coin[]>; search: (text: string) => Promise<Coin[]>; balances: (address: string, also: Coin[]) => Promise<Balances>;
  quote: (ask: Ask) => Promise<Quote>;
  swap: (ask: { quote: Quote; wallet: Wallet; fee: Fee | null; /** The fee a sponsor set aside for this swap. */ hold?: string; onStep: (step: Step) => void }) => Promise<Result>;
  settle: (open: OpenSwap) => Promise<Settled>;
}
/** Right after a swap, the service that knows the balances can still tell the old ones. Until it has caught up, the swap is counted in here. */
export type Moved = { from: Coin; to: Coin; paid: bigint; received: bigint; /** What the wallet held before. */ was: bigint; until: number };
export function counted(b: Balances, m: Moved | null, now = Date.now()): Balances {
  if (!m || now > m.until || b.of(m.from) !== m.was) return b;
  const of = (c: Coin) => { const n = b.of(c); return c.id === m.from.id ? n > m.paid ? n - m.paid : 0n : c.id === m.to.id ? n + m.received : n; };
  const coins = b.coins.map(c => ({ ...c, amount: of(c.coin) })); if (!coins.some(c => c.coin.id === m.to.id)) coins.push({ coin: m.to, amount: of(m.to) });
  return { ...b, of, coins: coins.filter(c => c.amount > 0n) };
}
export const units = (n: bigint, decimals: number, digits = 6): string => { const v = Number(n) / 10 ** decimals; return v.toLocaleString('en-US', v >= 1000 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: digits }); };
const name = (q: Quote) => `${units(q.input, q.from.decimals)} ${q.from.symbol} for ${q.to.symbol}`;
const later = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
const STORE = 'This browser does not let the site remember a swap, so nothing was sent. Allow site data for this page and try again.';

const node = solanaNode(SOLANA_RPC.mainnet, (...a) => fetch(...a)), feeAccount = feeDesk(node);
/** The places in Jupiter's queue. Exported for the tests. */
export const queue = turns(); let rent: Promise<bigint> | null = null;
/** What it costs to open the wallet's account for a coin it never had. Nothing when it is there already, or when nobody can say. */
async function opening(wallet: string | undefined, to: Coin): Promise<bigint> {
  if (!wallet || to.native) return 0n;
  try { const [there] = await node.accounts([tokenAccount(wallet, to.id, to.program)]); return there ? 0n : await (rent ??= node.rent()); } catch { rent = null; return 0n; }
}
export const solana: Engine = {
  chain: 'solana', label: 'Solana', start: [SOL, USDC], first: [SOL, USDC, USDT], quiet: [], every: 12_000, reserve: 10_000_000n,
  router: { name: 'Jupiter', url: 'https://jup.ag' }, tx: id => `https://solscan.io/tx/${id}`, coin: id => `https://solscan.io/token/${id}`, explorer: 'Solscan',
  popular: () => popular(), search: text => search(text),
  async balances(address, also) {
    const held = await holdings(address), of = (c: Coin) => c.native ? held.sol + (held.tokens.get(c.id) ?? 0n) : held.tokens.get(c.id) ?? 0n;
    const ids = [...held.tokens].filter(([, amount]) => amount > 0n).map(([id]) => id).slice(0, 99), found = await known([...new Set([SOL.id, ...ids])]).catch(() => also);
    const coins = found.map(coin => ({ coin, amount: of(coin) })).filter(c => c.amount > 0n && (c.coin.verified || worth(c.coin, c.amount) >= 1));
    return { of, coins: coins.sort((a, b) => worth(b.coin, b.amount) - worth(a.coin, a.amount)), hidden: Math.max(0, ids.length - coins.filter(c => !c.coin.native || held.tokens.has(c.coin.id)).length) };
  },
  async quote({ fee, onRough, ...ask }) {
    const account = fee && await feeAccount(fee.receiver, ask.from.id, ask.to.id); if (!fee || !account) return jupiterQuote(ask);
    let shown = !onRough; const meanwhile = () => { if (shown) return; shown = true; jupiterQuote(ask).then(q => { if (q.order || !ask.wallet) onRough!(lessFee(q, fee.bps)); }, () => {}); };
    const extra = opening(ask.wallet, ask.to), turn = queue.take(meanwhile);
    // Busy is no reason to go without our fee: it is asked again after a moment.
    for (let tries = 0; ; tries++) {
      await turn(); try { return await quoteOurs({ ...ask, fee, account, opening: await extra }); }
      catch (error) {
        if (error instanceof BusyError && tries < 3) { meanwhile(); await later(2500); continue; }
        // Some coins are only traded in places that cannot take our fee. Those swaps still work, without it.
        try { return await jupiterQuote(ask); } catch { throw error; }
      }
    }
  },
  async swap({ quote, wallet, fee, onStep }) {
    if (wallet.chain !== 'solana') throw new SwapError('Connect a Solana wallet first.'); if (wallet.phone) return wallet.phone(quote, onStep);
    onStep('checking'); let agreed = quote, order = quote.order as Order | null; if (!order) throw new SwapError(quote.problem ?? 'The price is not ready yet. Try again.');
    const once = (base64: string, guarded: boolean) => checkSwap({ base64, wallet: wallet.address, quote: { ...agreed, minimum: quote.minimum }, node, guarded });
    // Prices on the network jump back and forth within a second, so one failed test run is not the last word.
    const check = (base64: string, guarded = false) => once(base64, guarded).catch(async error => { if (error instanceof UnknownRoute) throw error; await later(900); return once(base64, guarded); });
    // Put together by us: a first test run shows how much work it is, so that nobody pays the network for more than that.
    const fitted = async (o: Order): Promise<Order> => { if (!o.route) return o; const { units, error } = await node.simulate(o.transaction, []); return units && !error ? { ...o, transaction: assemble(o.route, units) } : o; };
    try { order = await fitted(order); await check(order.transaction); }
    catch (error) {
      // Now and then an exchange on the way no longer keeps its price. Another way is taken, as long as it still gives what was agreed.
      if (order.route && fee && !(error instanceof UnknownRoute)) {
        const fresh = await solana.quote({ from: quote.from, to: quote.to, input: quote.input, wallet: wallet.address, slippageBps: Math.max(1, Math.round(quote.slippageBps * .7)), fee }).catch(() => null), next = fresh?.order as Order | null | undefined;
        if (!fresh || !next || fresh.minimum < quote.minimum) throw error; agreed = fresh; order = await fitted(next); await check(order.transaction);
      } else if (!(error instanceof UnknownRoute)) throw error;
      else {
        // The best price came through a program this page cannot check. The next best one is used, if it keeps the minimum.
        agreed = await jupiterQuote({ from: quote.from, to: quote.to, input: quote.input, wallet: wallet.address, slippageBps: quote.slippageBps || null, without: [order.router] }); order = agreed.order as Order | null;
        if (!order) throw new SwapError(agreed.problem ?? 'This swap cannot be prepared right now. Try again.'); if (agreed.minimum < quote.minimum) throw new SwapError('The price moved past your limit, so nothing was sent. Check the new amount and try again.');
        await check(order.transaction);
      }
    }
    onStep('signing'); const [back] = await wallet.sign([order.transaction], 'solana:mainnet'), signed = readSigned(order.transaction, back!, wallet.address);
    if (signed.changed) await check(signed.base64, true);
    const key = crypto.randomUUID(); if (!swaps.add({ key, chain: 'solana', wallet: wallet.address, label: name(quote), at: Date.now(), id: signed.id, blockhash: signed.blockhash })) throw new SwapError(STORE);
    onStep('sending'); let landed: Landed | undefined;
    if (!order.requestId) {
      try { await land({ url: SOLANA_RPC.mainnet, also: [SOLANA_FAST], node, signed: signed.base64, id: signed.id!, blockhash: signed.blockhash }); } catch (error) { if (error instanceof SwapError && !error.sent) swaps.drop(key); throw error; }
      swaps.drop(key); let moved: Map<string, bigint> | null = null; for (let i = 0; i < 3 && !moved; i++) { if (i) await later(1200); moved = await node.moved(signed.id!, wallet.address).catch(() => null); }
      const got = moved?.get(quote.to.id) ?? 0n, paid = -(moved?.get(quote.from.id) ?? 0n);
      return { id: signed.id!, paid: paid > 0n && !quote.from.native ? paid : quote.input, received: got > 0n ? got : null };
    }
    // Jupiter recognises the same signed transaction, so asking again after a lost answer can never swap twice.
    for (let i = 0; !landed; i++) try { landed = await execute(order, signed.base64, signed.id ?? ''); } catch (error) {
      if (!(error instanceof SwapError) || !error.sent) { swaps.drop(key); throw error; }
      if (error.id && error.id !== signed.id) swaps.change(key, { id: error.id });
      if (i >= 2 || error.id) throw error; await later(2500);
    }
    swaps.drop(key); return { id: landed.signature, paid: landed.input ?? quote.input, received: landed.output };
  },
  async settle(open) {
    if (open.id) { const state = await node.status(open.id); if (state !== 'unknown') return state === 'waiting' ? 'waiting' : state; }
    if (open.blockhash && await node.stillValid(open.blockhash)) return 'waiting';
    if (!open.id) return 'unclear';
    await later(1500); const last = await node.status(open.id); return last === 'unknown' ? 'never' : last;
  },
};
/** Value in dollars, 0 when there is no price. */
export const worth = (coin: Coin, amount: bigint): number => (coin.price ?? 0) * Number(amount) / 10 ** coin.decimals;

/** With a partner key, prices come through our own server. */
const kyber = viaRelay(() => liveNow().relay);
const chain = createPublicClient({ ccipRead: false, chain: avalanche, transport: http(AVALANCHE.rpc, { timeout: 15_000 }), batch: { multicall: true } });
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
async function priced(coins: Coin[]): Promise<Coin[]> {
  const wrapped = AVALANCHE_COINS.find(c => c.symbol === 'WAVAX')!.id, id = (c: Coin) => (c.native ? wrapped : c.id).toLowerCase();
  const found = await markets('avalanche', [...new Set(coins.map(id))]).catch(() => null); return found ? coins.map(c => ({ ...c, ...(found.get(id(c)) ?? {}) })) : coins;
}
/** Asks the wallet to send one transaction and follows it to its end. `before` writes it down first. */
async function send(c: AvalancheConnection, call: { to: Address; data: Hex; value: bigint }, before: () => void, sent: (hash: Hex) => void, nothing: () => void) {
  let gas: bigint;
  // The network has many computers, and one of them may not have seen the last block yet. So a failed test run is repeated once.
  const tryOut = () => chain.estimateGas({ account: c.address, ...call });
  try { gas = await tryOut().catch(() => later(1500).then(tryOut)) * 5n / 4n; } catch (error) { const said = `${(error as { shortMessage?: string }).shortMessage ?? ''} ${(error as { details?: string }).details ?? ''} ${(error as Error).message}`; throw new SwapError(/insufficient funds/i.test(said) ? 'You need a little more AVAX for the network fee. Nothing was sent.' : /return amount|slippage|not enough/i.test(said) ? 'The price moved past your limit, so nothing was sent. Check the new amount and try again.' : 'A test run of this step failed, so your wallet was not opened. Try again with a fresh price.'); }
  await onAvalanche(c.provider, c.address); before(); const once = singleSend(c.provider); let hash: Hex;
  try { hash = await once.provider.request({ method: 'eth_sendTransaction', params: [{ from: c.address, to: call.to, data: call.data, value: numberToHex(call.value), gas: numberToHex(gas), chainId: AVALANCHE.hex }] } as never) as Hex; if (!/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error('No transaction id came back.'); }
  catch (error) {
    const kind = classifyWalletError(error, once.sendInvoked()), said = walletSaid(error);
    if (kind === 'uncertain') throw new SwapError(`Your wallet did not say whether it sent this.${said ? ` It said: “${said}”.` : ''} This page is checking. Do not swap again yet.`, true);
    nothing(); throw new SwapError(kind === 'rejected' ? 'You closed the request in your wallet, so nothing was sent.' : `Your wallet could not take this request, so nothing was sent.${said ? ` It said: “${said}”.` : ''}`);
  }
  sent(hash); let cancelled = false;
  try { const receipt = await chain.waitForTransactionReceipt({ hash, timeout: 90_000, pollingInterval: 1500, onReplaced: r => { cancelled = r.reason !== 'repriced'; sent(r.transaction.hash); } }); if (cancelled) { nothing(); throw new SwapError('You cancelled or replaced this in your wallet, so it did not run.'); } return receipt; }
  catch (error) { if (error instanceof SwapError) throw error; throw new SwapError('Sent, but the network has not confirmed it yet. This page keeps checking. Do not swap again yet.', true, hash); }
}
export const avalancheEngine: Engine = {
  chain: 'avalanche', label: 'Avalanche', start: [AVAX, AVALANCHE_COINS[1]!], first: AVALANCHE_COINS, quiet: AVALANCHE_COINS.filter(c => ['sAVAX', 'LINK.e'].includes(c.symbol)).map(c => c.id), every: 9000, reserve: 20_000_000_000_000_000n,
  router: { name: 'KyberSwap', url: 'https://kyberswap.com' }, tx: id => `${AVALANCHE.explorer}/tx/${id}`, coin: id => `${AVALANCHE.explorer}/token/${id}`, explorer: 'Snowtrace',
  popular: (also = []) => priced([...AVALANCHE_COINS, ...also.filter(c => !AVALANCHE_COINS.some(a => a.id === c.id))]), search: async text => priced(await searchAvalanche(text)),
  async balances(address, also) {
    const list = [...AVALANCHE_COINS, ...also.filter(c => !AVALANCHE_COINS.some(a => a.id === c.id))], owner = address as Address;
    const amounts = await Promise.all(list.map(c => c.native ? chain.getBalance({ address: owner }) : chain.readContract({ address: c.id as Address, abi: erc20Abi, functionName: 'balanceOf', args: [owner] }).catch(() => null)));
    if (amounts.every(a => a === null)) throw new SwapError('Your balances did not load.');
    const held = new Map(list.map((c, i) => [c.id, amounts[i] ?? 0n])), coins = list.map(coin => ({ coin: also.find(a => a.id === coin.id && a.price !== null) ?? coin, amount: held.get(coin.id)! })).filter(c => c.amount > 0n);
    return { of: c => held.get(c.id) ?? 0n, coins: coins.sort((a, b) => worth(b.coin, b.amount) - worth(a.coin, a.amount)), hidden: 0 };
  },
  quote: ({ slippageBps, ...ask }) => quoteAvalanche({ ...ask, slippageBps: slippageBps ?? 50, get: kyber }),
  async swap({ quote, wallet, fee, hold, onStep }) {
    if (wallet.chain !== 'avalanche') throw new SwapError('Connect an Avalanche wallet first.'); if (wallet.phone) return wallet.phone(quote, onStep);
    onStep('checking'); await onAvalanche(wallet.provider, wallet.address); const token = quote.from.id as Address, owner = wallet.address;
    if (!quote.from.native) {
      const allowed = () => chain.readContract({ address: token, abi: erc20Abi, functionName: 'allowance', args: [owner, KYBER_ROUTER] });
      const enough = async () => { for (let i = 0; i < 6; i++) { if (i) await later(800); if (await allowed() >= quote.input) return true; } return false; };
      if (await allowed() < quote.input) {
        // Exactly this amount and nothing more, so no permission is left behind after the swap.
        onStep('allowing'); const receipt = await send(wallet, { to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [KYBER_ROUTER, quote.input] }), value: 0n }, () => {}, () => {}, () => {}).catch(error => { throw error instanceof SwapError && error.sent ? new SwapError(`The permission for ${quote.from.symbol} is not confirmed yet. No swap was sent. Wait a moment and try again.`) : error; });
        if (receipt.status !== 'success' || !await enough()) throw new SwapError(`Your wallet allowed less ${quote.from.symbol} than this swap needs. No swap was sent. Try again and keep the amount as it is.`);
      }
    }
    onStep('checking'); let agreed = quote;
    if (Date.now() - quote.at > 8000) agreed = keepMinimum(await quoteAvalanche({ from: quote.from, to: quote.to, input: quote.input, wallet: owner, slippageBps: quote.slippageBps, fee, get: kyber }), quote.minimum);
    const call = await buildAvalanche({ quote: agreed, wallet: owner, fee, get: kyber }), nonce = await chain.getTransactionCount({ address: owner }), key = crypto.randomUUID();
    onStep('signing'); let hash: Hex | undefined;
    const receipt = await send(wallet, call, () => { if (!swaps.add({ key, chain: 'avalanche', wallet: owner, label: name(quote), at: Date.now(), id: null, nonce, ...(hold ? { hold } : {}) })) throw new SwapError(STORE); }, h => { hash = h; swaps.change(key, { id: h }); onStep('sending'); }, () => swaps.drop(key));
    swaps.drop(key); if (receipt.status !== 'success') throw new SwapError('The network turned this swap down, most likely because the price moved. You still have your coins. Only the network fee was used.');
    let received: bigint | null = null; const mine = `0x${owner.slice(2).toLowerCase().padStart(64, '0')}`;
    if (!quote.to.native) received = receipt.logs.filter(l => l.address.toLowerCase() === quote.to.id.toLowerCase() && l.topics[0] === TRANSFER && l.topics[2]?.toLowerCase() === mine).reduce((sum, l) => sum + BigInt(l.data), 0n);
    else try { const [was, is] = await Promise.all([chain.getBalance({ address: owner, blockNumber: receipt.blockNumber - 1n }), chain.getBalance({ address: owner, blockNumber: receipt.blockNumber })]); received = is - was + receipt.gasUsed * receipt.effectiveGasPrice; } catch { /* Older balances are not always kept. */ }
    return { id: receipt.transactionHash ?? hash!, paid: quote.input, received: received && received > 0n ? received : null };
  },
  async settle(open) {
    if (open.id) try { return (await chain.getTransactionReceipt({ hash: open.id as Hex })).status === 'success' ? 'done' : 'failed'; } catch (error) { if ((error as Error).name !== 'TransactionReceiptNotFoundError') throw error; }
    const used = await chain.getTransactionCount({ address: open.wallet as Address }), taken = open.nonce !== undefined && used > open.nonce;
    if (taken && Date.now() - open.at > 60_000) return 'unclear'; return Date.now() - open.at > 600_000 && !open.id ? 'never' : 'waiting';
  },
};
/** One plain payment in USDC or USDT, used by sponsors. `sent` gets the transaction id as soon as the wallet gave it out. */
export async function payStable(c: AvalancheConnection, token: string, to: string, amount: bigint, sent: (hash: string) => void): Promise<string> {
  await onAvalanche(c.provider, c.address); const held = await chain.readContract({ address: token as Address, abi: erc20Abi, functionName: 'balanceOf', args: [c.address] });
  if (held < amount) throw new SwapError(`This wallet holds ${units(held, 6)} of the ${units(amount, 6)} needed. Nothing was sent.`);
  let hash = ''; const receipt = await send(c, { to: token as Address, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [to as Address, amount] }), value: 0n }, () => {}, h => { hash = h; sent(h); }, () => {});
  if (receipt.status !== 'success') throw new SwapError('The network turned this payment down. You still have your money.'); return receipt.transactionHash ?? hash;
}
export const ENGINES: Record<ChainId, Engine> = { solana, avalanche: avalancheEngine };
