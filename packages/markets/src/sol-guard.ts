// The last check before a Solana wallet opens. It does not trust the router: it reads the transaction, runs it against
// the live network without sending it, and compares what would leave and reach the wallet with what the visitor agreed to.
import { encode58, isSolanaAddress } from './base58.js';
import { isSigned, littleEndian, PROGRAM, readLookupTable, readTransaction, sameBytes, signedBy, tokenAccount, WRAPPED_SOL, writeTransaction, type Transaction } from './sol-message.js';
import type { Account, SolanaNode } from './sol-rpc.js';
import { SwapError, type Quote } from './types.js';

/** Most SOL a swap may use for network fees and for opening token accounts. */
export const MAX_EXTRA_SOL = 15_000_000n;
/** Programs a swap may call directly. Every router Jupiter compares today is here; an unknown one is refused. */
export const ROUTERS: Record<string, string> = {
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: 'metis', '61DFfeTKM7trxYcPQCM78bJ794ddZprZpAwAnLiwTpYH': 'jupiterz', DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH: 'dflow',
  '6m2CDdhRgxpH4WjvdzxAYbGxwdGUz5MziiL5jek2kBma': 'okx', proVF4pMXVaYqmy4NjniPh4pqKNfMmsihgd4wdkCX3u: 'okx',
};
const HELPERS = new Set<string>([PROGRAM.system, PROGRAM.token, PROGRAM.token2022, PROGRAM.associated, PROGRAM.budget, PROGRAM.memo, PROGRAM.memo1]);
/** Phantom and some other wallets add checks of their own through this program, which can only stop a transaction. */
export const LIGHTHOUSE = 'L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95';
export class UnknownRoute extends SwapError { constructor(readonly program: string) { super('This route uses a program this page does not know, so it was not used.'); } }

export type Holding = { mint: string; owner: string; amount: bigint; delegated: boolean; closable: boolean; /** Nothing can go in or out. */ frozen: boolean };
/** A token account's raw data: who owns it, what is in it, and whether somebody else may spend or close it. */
export function readHolding(account: Account | null): Holding | null {
  if (!account || (account.owner !== PROGRAM.token && account.owner !== PROGRAM.token2022) || account.data.length < 165) return null;
  const d = account.data; return { mint: encode58(d.slice(0, 32)), owner: encode58(d.slice(32, 64)), amount: littleEndian(d.slice(64, 72)), delegated: d[72] === 1, closable: d[129] === 1, frozen: d[108] === 2 };
}
/** Every account the transaction may change, with the ones hidden in lookup tables made visible. */
export async function writableAccounts(transaction: Transaction, node: Pick<SolanaNode, 'accounts'>): Promise<{ writable: Set<string>; name: (key: string) => string }> {
  const { lookups, writable, keys } = transaction.parsed, tables = await node.accounts(lookups.map(l => l.table)), changed: string[] = [], read: string[] = [];
  lookups.forEach((lookup, i) => {
    const list = tables[i] ? readLookupTable(tables[i]!.data) : [], find = (at: number) => { const found = list[at]; if (!found) throw new SwapError('This swap could not be checked fully, so it was stopped. Try again.'); return found; };
    changed.push(...lookup.writable.map(find)); read.push(...lookup.readonly.map(find));
  });
  // In a version 0 message all changeable lookups come first, then all read-only ones.
  const loaded = [...changed, ...read];
  return { writable: new Set([...writable, ...changed]), name: key => key.startsWith('lookup:') ? loaded[Number(key.slice(7))]! : keys.includes(key) ? key : '' };
}
/** The token accounts of this wallet that a transaction may change, read from the network itself and not from the router. */
export async function reachable(writable: Set<string>, wallet: string, node: Pick<SolanaNode, 'heads'>): Promise<{ address: string; mint: string }[]> {
  const list = [...writable].filter(address => address !== wallet), states = await node.heads(list);
  if (states.length !== list.length) throw new SwapError('This could not be checked fully, so it was stopped. Try again.');
  return list.flatMap((address, i) => { const h = readHolding(states[i] ?? null); return h?.owner === wallet ? [{ address, mint: h.mint }] : []; });
}
/** Refuses instructions that hand control over instead of swapping: approvals, new owners, closing an account to somebody else. */
function checkInstructions(transaction: Transaction, wallet: string, name: (key: string) => string, guarded: boolean) {
  for (const i of transaction.parsed.instructions) {
    if (!HELPERS.has(i.program) && !ROUTERS[i.program] && !(guarded && i.program === LIGHTHOUSE)) throw new UnknownRoute(i.program);
    const kind = i.data[0];
    if (i.program === PROGRAM.token || i.program === PROGRAM.token2022) {
      if (kind === 4 || kind === 6 || kind === 13 || (kind !== undefined && kind > 24)) throw new SwapError('This swap also asks for control over your coins, so it was stopped.');
      if (kind === 9 && i.accounts.map(name)[2] === wallet && i.accounts.map(name)[1] !== wallet) throw new SwapError('This swap would close one of your accounts to somebody else, so it was stopped.');
    }
    // The system program may move SOL and open accounts here, never give an account a new owner.
    if (i.program === PROGRAM.system && kind !== 0 && kind !== 2 && kind !== 3) throw new SwapError('This swap also asks for control over your wallet, so it was stopped.');
  }
}
export type Moves = { sol: bigint; paid: bigint; received: bigint };
/**
 * Throws unless the transaction does what the quote says: at most `input` leaves, at least `minimum` arrives, only a
 * small amount of SOL goes to fees, and nothing else in this wallet gets less.
 */
export async function checkSwap({ base64, wallet, quote, node, guarded = false }: { guarded?: boolean; base64: string; wallet: string; quote: Pick<Quote, 'from' | 'to' | 'input' | 'minimum'>; node: Pick<SolanaNode, 'accounts' | 'heads' | 'simulate'> }): Promise<Moves> {
  const { from, to, input, minimum } = quote;
  if (!isSolanaAddress(wallet) || minimum <= 0n) throw new SwapError('This swap could not be checked, so it was stopped.');
  const transaction = readTransaction(base64), at = transaction.parsed.keys.indexOf(wallet);
  if (at < 0 || at >= transaction.parsed.signers) throw new SwapError('This swap was prepared for a different wallet, so it was stopped.');
  const { writable, name } = await writableAccounts(transaction, node);
  checkInstructions(transaction, wallet, name, guarded);
  const mine = await reachable(writable, wallet, node);
  // Some routes pass through another coin that this wallet already holds. That is fine as long as none of it is gone afterwards.
  const others = mine.filter(a => a.mint !== from.id && a.mint !== to.id);
  // The standard account, plus any other account in which this wallet holds the same coin.
  const holds = (mint: string, program?: string) => [...new Set([tokenAccount(wallet, mint, program), ...mine.filter(a => a.mint === mint).map(a => a.address)])];
  const accountsFrom = holds(from.id, from.program), accountsTo = holds(to.id, to.program), watched = [wallet, ...new Set([...accountsFrom, ...accountsTo, ...others.map(a => a.address)])];
  if (watched.length > 20) throw new SwapError('This swap touches too many of your accounts to be checked, so it was stopped.');
  const [before, after] = await Promise.all([node.accounts(watched), node.simulate(base64, watched)]);
  if (after.error) throw new SwapError(explainFailure(after.logs, after.error, from.symbol));
  const total = (states: (Account | null)[], addresses: string[], mint: string) => addresses.reduce((sum, address) => { const h = readHolding(states[watched.indexOf(address)] ?? null); return h && h.mint === mint && h.owner === wallet ? sum + h.amount : sum; }, 0n);
  const wrapped = (states: (Account | null)[], mint: string, addresses: string[]) => mint === WRAPPED_SOL ? total(states, addresses, mint) : 0n;
  const own = after.accounts[0]; if (before[0]?.owner !== PROGRAM.system || (own && (own.owner !== PROGRAM.system || own.data.length))) throw new SwapError('This swap would change who controls your wallet, so it was stopped.');
  watched.slice(1).forEach((_, i) => { const state = after.accounts[i + 1] ?? null, h = readHolding(state), was = readHolding(before[i + 1] ?? null); if (h && (h.owner !== wallet || (h.delegated && !was?.delegated) || (h.closable && !was?.closable))) throw new SwapError('This swap would let somebody else spend your coins, so it was stopped.'); });
  for (const { address, mint } of others) if (total(after.accounts, [address], mint) < total(before, [address], mint)) throw new SwapError('This swap would also take another coin from your wallet, so it was stopped.');
  // Wrapped SOL counts as SOL, because routers wrap and unwrap it on the way.
  const accountsSol = from.id === WRAPPED_SOL ? accountsFrom : to.id === WRAPPED_SOL ? accountsTo : [];
  const sol = (own?.lamports ?? 0n) + wrapped(after.accounts, WRAPPED_SOL, accountsSol) - before[0].lamports - wrapped(before, WRAPPED_SOL, accountsSol);
  const paid = from.id === WRAPPED_SOL ? (sol < 0n ? -sol : 0n) : total(before, accountsFrom, from.id) - total(after.accounts, accountsFrom, from.id);
  const received = to.id === WRAPPED_SOL ? sol : total(after.accounts, accountsTo, to.id) - total(before, accountsTo, to.id);
  if (paid > input + (from.id === WRAPPED_SOL ? MAX_EXTRA_SOL : 0n)) throw new SwapError(`This swap would take more ${from.symbol} than you agreed to, so it was stopped.`);
  if (received <= 0n || received + (to.id === WRAPPED_SOL ? MAX_EXTRA_SOL : 0n) < minimum) throw new SwapError(`This swap would give you less ${to.symbol} than the minimum, so it was stopped. Try again with a fresh price.`);
  if (from.id !== WRAPPED_SOL && to.id !== WRAPPED_SOL && -sol > MAX_EXTRA_SOL) throw new SwapError('This swap would use far more SOL for fees than normal, so it was stopped.');
  return { sol, paid, received };
}
/** Reads what a wallet returned. `changed`: the wallet added something, so it has to be checked again. `id` is null when somebody else signs first. */
export function readSigned(before: string, after: string, wallet: string): { base64: string; changed: boolean; id: string | null; blockhash: string } {
  const a = readTransaction(before); let b: Transaction; try { b = readTransaction(after); } catch { throw new SwapError('Your wallet returned something this page cannot read. Nothing was sent.'); }
  if (!signedBy(b, wallet)) throw new SwapError('Your wallet did not sign this swap. Nothing was sent.');
  const changed = !sameBytes(a.message, b.message), signatures = b.signatures.map((s, i) => isSigned(s) || changed ? s : a.signatures[i]!);
  return { base64: writeTransaction({ signatures, message: b.message }), changed, id: isSigned(signatures[0]) ? encode58(signatures[0]!) : null, blockhash: b.parsed.blockhash };
}
export function explainFailure(logs: string[], error: unknown, symbol: string): string {
  const all = logs.join('\n') + JSON.stringify(error);
  if (/slippage|0x1771|6001/i.test(all)) return 'The price moved past your slippage limit during the check. Try again with a fresh price.';
  if (/insufficient lamports|InsufficientFundsForRent|InsufficientFundsForFee|"AccountNotFound"/i.test(all)) return 'You need a little more SOL for the network fee.';
  // 0x1788 is what Jupiter's own program says.
  if (/insufficient funds|0x1\b|0x1788\b|"Custom":6024\b/i.test(all)) return `Not enough ${symbol} in this wallet.`;
  if (/BlockhashNotFound/i.test(all)) return 'This price expired before it was checked. Try again.';
  return 'A test run of this swap failed, so your wallet was not opened. Try again with a fresh price.';
}
