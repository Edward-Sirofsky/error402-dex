// The browser half of buying a real pack. Every payment and every sale is read and checked here before the wallet opens,
// and a pack is written down in this browser before its payment is sent, so that a paid pack can never get lost.
import { decode58, encode58, isSolanaAddress } from './base58.js';
import type { PackNetwork } from './live.js';
import { reachable, readHolding, writableAccounts } from './sol-guard.js';
import { isSigned, littleEndian, PROGRAM, readTransaction, sameBytes, signedBy, tokenAccount, verify, writeTransaction } from './sol-message.js';
import type { SolanaNode } from './sol-rpc.js';
import type { Drawn, Ordered, Paid, Sale, Sent } from './till.js';
import { SwapError } from './types.js';

export const SHOP: Record<PackNetwork, { wallet: string; usdc: string }> = {
  mainnet: { wallet: 'GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3', usdc: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' },
  devnet: { wallet: 'A4ahkivAG4NoZAE8Sy4qv8nn2DU9yoXRQcttuCeGtTJv', usdc: 'Gh9ZwEmdLJ8DscKNTkTqPbNwLNNBjuSzaG9Vp2KGtKJr' },
};
const stop = (why: string): never => { throw new SwapError(`${why}, so it was stopped. Nothing was paid.`); };
/**
 * A pack payment may do exactly one thing: move the price of the pack in USDC from this wallet to the shop.
 * The shop pays the network fee and has signed already, so nobody can have changed it on the way.
 */
export function checkPayment(base64: string, { on, wallet, price, memo }: { on: PackNetwork; wallet: string; price: number; memo: string }): void {
  let t; try { t = readTransaction(base64); } catch { return stop('This payment could not be read'); }
  const { parsed } = t, shop = SHOP[on];
  if (parsed.payer !== shop.wallet || !signedBy(t, shop.wallet)) stop('This payment does not come from the card shop');
  if (parsed.signers !== 2 || parsed.keys[1] !== wallet) stop('This payment was made for a different wallet');
  if (parsed.lookups.length) stop('This payment hides some of its accounts');
  let paid = 0, named = false;
  for (const i of parsed.instructions) {
    if (i.program === PROGRAM.budget) continue;
    if (i.program === PROGRAM.memo || i.program === PROGRAM.memo1) { const words = new TextDecoder().decode(i.data); if (words !== memo && !words.startsWith(`${memo}:`)) stop('This payment is for a different pack'); named = true; continue; }
    if (i.program !== PROGRAM.token || i.data[0] !== 12 || i.data.length !== 10) stop('This payment does more than pay for a pack');
    const [source, mint, target, owner] = i.accounts;
    if (mint !== shop.usdc || i.data[9] !== 6 || source !== tokenAccount(wallet, shop.usdc) || target !== tokenAccount(shop.wallet, shop.usdc) || owner !== wallet) stop('This payment goes somewhere else');
    if (littleEndian(i.data.slice(1, 9)) !== BigInt(Math.round(price * 1e6))) stop('This payment is not the price of the pack');
    paid++;
  }
  if (paid !== 1 || !named) stop('This payment is not complete');
}
/** The shop signs every sale twice: the transaction itself, and a receipt that names the seller, the card and the amount. */
export function checkSale(sale: Sale, { on, wallet, card, least }: { on: PackNetwork; wallet: string; card: string; least: number }): void {
  const no = (why: string): never => { throw new SwapError(`${why}, so it was stopped. You still have your card.`); };
  let t; try { t = readTransaction(sale.transaction); } catch { return no('This sale could not be read'); }
  const shop = SHOP[on].wallet;
  if (t.parsed.payer !== shop || !signedBy(t, shop) || encode58(t.signatures[0]!) !== sale.signature) no('This sale does not come from the card shop');
  const receipt = decode58(sale.receipt), words = ['collectorcrypt-buyback-v1', sale.signature, wallet, card, wallet, sale.amount].join('\n');
  if (!receipt || !verify(receipt, new TextEncoder().encode(words), shop)) no('This sale would pay a different amount or person');
  if (sale.amount < least) no('This sale pays less than you were offered');
  for (const i of t.parsed.instructions) if ((i.program === PROGRAM.token || i.program === PROGRAM.token2022) && [4, 6, 13].includes(i.data[0]!)) no('This sale also asks for control over your coins');
}
/** Most SOL a sale may cost the seller. Normally it is nothing, because the shop pays the network fee. */
const MAX_SALE_SOL = 5_000_000n;
/** Tries a sale out on the live network without sending it: the money has to arrive, and nothing but the card may leave. */
export async function trySale(sale: Sale, { on, wallet, card, node }: { on: PackNetwork; wallet: string; card: string; node: Pick<SolanaNode, 'accounts' | 'heads' | 'simulate'> }): Promise<void> {
  const no = (why: string): never => { throw new SwapError(`${why}, so it was stopped. You still have your card.`); }, { usdc } = SHOP[on], purse = tokenAccount(wallet, usdc), watched = [wallet, purse];
  const t = readTransaction(sale.transaction), { writable } = await writableAccounts(t, node);
  const [mine, before, after] = await Promise.all([reachable(writable, wallet, node), node.accounts(watched), node.simulate(sale.transaction, watched)]);
  if (mine.some(a => a.mint !== card && a.mint !== usdc)) no('This sale could also change another coin or card in your wallet');
  if (after.error) no('A test run of this sale failed');
  const holds = (state: typeof before[number] | undefined) => { const h = readHolding(state ?? null); return h?.mint === usdc && h.owner === wallet ? h : null; }, was = holds(before[1]), is = holds(after.accounts[1]);
  if ((is?.amount ?? 0n) - (was?.amount ?? 0n) < BigInt(sale.amount)) no('In a test run of this sale the money did not arrive');
  if ((is?.delegated && !was?.delegated) || (is?.closable && !was?.closable)) no('This sale also asks for control over your coins');
  const own = after.accounts[0]; if ((before[0]?.lamports ?? 0n) - (own?.lamports ?? 0n) > MAX_SALE_SOL) no('This sale would also take SOL from your wallet');
  if (own && (own.owner !== PROGRAM.system || own.data.length)) no('This sale would change who controls your wallet');
}
/** What came back from the wallet must be the same transaction, now also signed by this wallet. */
export function checkSigned(before: string, after: string, wallet: string): { base64: string; id: string; blockhash: string } {
  const a = readTransaction(before); let b; try { b = readTransaction(after); } catch { return stop('Your wallet returned something this page cannot read'); }
  if (!sameBytes(a.message, b.message)) stop('Your wallet changed this payment');
  if (!signedBy(b, wallet)) stop('Your wallet did not sign this payment');
  // Some wallets drop the signatures they do not know. The shop's own is put back.
  const signatures = b.signatures.map((s, i) => isSigned(s) ? s : a.signatures[i]!);
  return { base64: writeTransaction({ signatures, message: b.message }), id: encode58(signatures[0]!), blockhash: b.parsed.blockhash };
}

/** A pack whose payment may have gone out. It stays on this list until it is opened, refunded or known to be unpaid. */
export type Waiting = { memo: string; on: PackNetwork; wallet: string; pack: string; category: string; price: number; rate: number; at: number };
export const WAITING_KEY = 'error402-real-packs';
/** After this long the shop refunds a pack by itself. */
export const OPEN_WITHIN = 2 * 3600_000;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export function waitingList(store: () => Store) {
  const read = (): Waiting[] => { try { const list = JSON.parse(store().getItem(WAITING_KEY) ?? '[]') as Waiting[]; return Array.isArray(list) ? list.filter(w => w && typeof w.memo === 'string' && isSolanaAddress(w.wallet) && (w.on === 'mainnet' || w.on === 'devnet') && typeof w.price === 'number' && typeof w.at === 'number') : []; } catch { return []; } };
  return { read,
    /** Throws when the browser refuses to store it. Then nothing may be paid. */
    add(list: Waiting[]) { try { store().setItem(WAITING_KEY, JSON.stringify([...list, ...read()])); } catch { throw new SwapError('This browser does not let the site remember your pack, so nothing was paid. Allow site data for this page and try again.'); } if (list.some(w => !read().some(r => r.memo === w.memo))) throw new SwapError('This browser does not let the site remember your pack, so nothing was paid.'); },
    drop(memo: string) { try { store().setItem(WAITING_KEY, JSON.stringify(read().filter(w => w.memo !== memo))); } catch {} } };
}
export type Asker = <T>(action: string, body: Record<string, unknown>) => Promise<T>;
export class Uncertain extends Error {}
/** Talks to our own server. `Uncertain` means that no clear answer came back. */
export const asker = (on: PackNetwork, get: typeof fetch = fetch): Asker => async <T,>(action: string, body: Record<string, unknown>) => {
  let response: Response, answer: { error?: string } | null;
  try { response = await get(`/api/till/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on, ...body }), signal: AbortSignal.timeout(90_000) }); answer = await response.json().catch(() => null) as typeof answer; } catch { throw new Uncertain('No connection. Check your internet and try again.'); }
  if (!response.ok || !answer) throw response.status >= 500 || !answer ? new Uncertain(answer?.error ?? 'The card shop did not answer. Try again in a moment.') : new SwapError(answer.error ?? 'That did not work. Try again.');
  return answer as T;
};
export type Step = 'ordering' | 'signing' | 'paying' | 'opening';
export type Opened = { memo: string; card: Extract<Drawn, { state: 'open' }>['card']; sold: number | null; proof: string | null };
export type Outcome = { opened: Opened[]; /** Paid or maybe paid, and not open yet. */ waiting: number; /** Said when something did not go as planned. */ note: string };
type Tools = { ask: Asker; sign: (transactions: string[]) => Promise<string[]>; list: ReturnType<typeof waitingList>; wait?: (ms: number) => Promise<void>; now?: () => number; onStep?: (step: Step) => void };
const later = (ms: number) => new Promise<void>(done => setTimeout(done, ms));

export async function openPaid(memo: string, wallet: string, { ask, list, wait = later }: Pick<Tools, 'ask' | 'list' | 'wait'>, tries = 30): Promise<Opened | 'waiting' | 'empty' | 'gone'> {
  for (let i = 0; i < tries; i++) {
    let drawn: Drawn; try { drawn = await ask<Drawn>('open', { memo, wallet }); } catch { drawn = { state: 'waiting' }; }
    if (drawn.state === 'open') { list.drop(memo); return { memo, card: drawn.card, sold: drawn.sold, proof: drawn.proof }; }
    if (drawn.state !== 'waiting') return drawn.state;
    if (i < tries - 1) await wait(i < 5 ? 1000 : 2000);
  }
  return 'waiting';
}
export async function buyPacks({ pack, count, turbo, wallet, on }: { pack: { code: string; category: string; price: number; buyback: number }; count: number; turbo: boolean; wallet: string; on: PackNetwork }, tools: Tools): Promise<Outcome> {
  const { ask, sign, list, now = Date.now, onStep = () => {} } = tools;
  onStep('ordering'); const orders: Ordered[] = [];
  for (let i = 0; i < count; i++) { const order = await ask<Ordered>('order', { wallet, pack: pack.code, turbo }); checkPayment(order.transaction, { on, wallet, price: pack.price, memo: order.memo }); orders.push(order); }
  if (new Set(orders.map(o => o.memo)).size !== count) stop('The card shop sent the same pack twice');
  onStep('signing'); const signed = await sign(orders.map(o => o.transaction)); if (signed.length !== count) stop('Your wallet did not sign every pack');
  const ready = signed.map((s, i) => checkSigned(orders[i]!.transaction, s, wallet).base64);
  // Written down first. From here on a pack only leaves the list when it is open or certainly not paid for.
  list.add(orders.map(o => ({ memo: o.memo, on, wallet, pack: pack.code, category: pack.category, price: pack.price, rate: pack.buyback, at: now() })));
  onStep('paying'); let refused = '', unpaid = 0;
  const sent = await Promise.all(ready.map(async (transaction, i): Promise<boolean> => {
    try { const r = await ask<Sent>('submit', { transaction }); if (r.state === 'refused') { refused = r.reason; unpaid++; list.drop(orders[i]!.memo); return false; } } catch { /* Uncertain: the shop knows whether it was paid, so it is asked below. */ }
    return true;
  }));
  if (unpaid === count) throw new SwapError(refused);
  onStep('opening');
  const results = await Promise.all(orders.map((o, i) => sent[i] ? openPaid(o.memo, wallet, tools) : null)), opened = results.filter((r): r is Opened => !!r && typeof r === 'object'), waiting = results.filter(r => typeof r === 'string').length;
  return { opened, waiting, note: [unpaid && `${unpaid} of ${count} packs did not go through and were not paid.`, waiting && `${waiting === 1 ? 'One pack is' : `${waiting} packs are`} not open yet. ${waiting === 1 ? 'It is' : 'They are'} safe under “Waiting to open”.`].filter(Boolean).join(' ') };
}
/** Tries a pack from the list again, and finds out what became of it when it does not open. */
export async function resume(w: Waiting, tools: Pick<Tools, 'ask' | 'list' | 'wait' | 'now'>): Promise<{ opened?: Opened; note: string }> {
  const { ask, list, now = Date.now } = tools, result = await openPaid(w.memo, w.wallet, tools, 4); if (typeof result === 'object') return { opened: result, note: '' };
  const s = await ask<Paid>('status', { memo: w.memo }), old = now() - w.at;
  if (s.refunded) { list.drop(w.memo); return { note: `This pack was refunded: ${w.price} USDC went back to your wallet.` }; }
  // A payment can only land within about two minutes. After ten, a pack that is not paid never will be.
  if (!s.paid && !s.opened && old > 600_000) { list.drop(w.memo); return { note: 'This pack was never paid for, so it was removed. No money left your wallet.' }; }
  if (!s.paid && !s.opened) return { note: 'The payment has not arrived yet. Try again in a minute.' };
  if (old > OPEN_WITHIN && !s.opened) return { note: 'The time to open this pack has passed. The card shop sends your money back by itself, usually within the hour.' };
  return { note: result === 'empty' ? 'The card shop is out of cards for this pack. It opens when there are new cards, or you get your money back after two hours.' : 'The card shop is still working on this pack. Your payment is safe. Try again in a minute.' };
}
export type Sold = { card: string; /** Dollars received, or null when this one did not go through. */ paid: number | null; note: string };
/** Sells one or more cards back with a single visit to the wallet, and only calls a card sold when the shop or the network says so. `least` is the offer the visitor saw, in millionths of a dollar. */
export async function sellCards({ cards, wallet, on }: { cards: { id: string; least: number }[]; wallet: string; on: PackNetwork }, { ask, sign, node, wait = later, onStep = () => {} }: Pick<Tools, 'ask' | 'sign' | 'wait' | 'onStep'> & { node: Pick<SolanaNode, 'accounts' | 'heads' | 'simulate' | 'status' | 'stillValid'> }): Promise<Sold[]> {
  onStep('ordering'); const sales: Sale[] = [];
  for (const { id, least } of cards) { const sale = await ask<Sale>('sell', { wallet, card: id }); checkSale(sale, { on, wallet, card: id, least }); await trySale(sale, { on, wallet, card: id, node }); sales.push(sale); }
  onStep('signing'); const back = await sign(sales.map(s => s.transaction)); if (back.length !== sales.length) throw new SwapError('Your wallet did not sign every sale. You still have your cards.');
  const ready = back.map((b, i) => checkSigned(sales[i]!.transaction, b, wallet)); onStep('paying');
  return Promise.all(ready.map(async ({ base64: transaction, id, blockhash }, i): Promise<Sold> => {
    const card = cards[i]!.id, paid = sales[i]!.amount / 1e6;
    try { const r = await ask<Sent>('submit', { transaction }); return r.state === 'sent' ? { card, paid, note: '' } : { card, paid: null, note: 'The sale did not go through. You still have your card.' }; }
    catch { // Without a clear answer the network itself is asked. A sale can only land while its blockhash is valid.
      for (let n = 0, never = 0; n < 36; n++) {
        await wait(2500); const valid = await node.stillValid(blockhash).catch(() => true), state = await node.status(id).catch(() => 'waiting' as const);
        if (state === 'done') return { card, paid, note: '' }; never = state === 'unknown' && !valid ? never + 1 : 0; if (state === 'failed' || never > 1) return { card, paid: null, note: 'The sale did not go through. You still have your card.' };
      }
      return { card, paid: null, note: 'The answer got lost. Look in your wallet before you try again: the card is either still there or already paid out.' };
    }
  }));
}
