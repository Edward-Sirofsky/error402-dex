// Payments on Bitcoin. A Bitcoin wallet holds separate pieces of money, like notes. A payment uses some of them up, and what is
// left over comes back to the wallet as a new piece. Signatures cover the value of every piece, so a server that lies about one
// can only make the payment invalid, never steal the difference.
import { Address, OutScript, Transaction, p2wpkh } from '@scure/btc-signer';
import { hexToBytes } from '@noble/hashes/utils';
import { secp256k1 } from '@noble/curves/secp256k1';
import { SwapError } from '../../../../packages/markets/src/types';
import { WalletError } from '../core/device';

export type Piece = { txid: string; index: number; amount: bigint };
export type Payment = { from: string; to: string; amount: bigint };
export type Plan = Payment & { pieces: Piece[]; change: bigint; fee: bigint };
export type Ready = { chain: 'bitcoin'; payment: Payment & { coin: import('../../../../packages/markets/src/types').Coin }; plan: Plan; fee: bigint; /** Satoshis for each unit of size. */ rate: number; fresh: boolean };
/** Smaller pieces are left alone: spending them costs more than they are worth, and some of them carry collectibles. */
export const SMALLEST = 1000n, DUST = 546n;
const MOST_RATE = 400, MOST_FEE = 500_000n;
const no = (message: string) => new SwapError(message);

/** The kind of lock behind an address. Throws for anything that is not a Bitcoin mainnet address. */
export const lockOf = (address: string): Uint8Array => OutScript.encode(Address().decode(address));
export const isBitcoin = (address: string): boolean => { try { lockOf(address); return true; } catch { return false; } };
/** Size in the units fees are counted in. 68 for each piece spent, the output's own size, and 11 around it. */
const sizeOf = (inputs: number, outputs: Uint8Array[]) => 11 + inputs * 68 + outputs.reduce((sum, script) => sum + 9 + script.length, 0);
/** Chooses which pieces to spend. The largest ones first, which keeps the payment small and cheap. */
export function plan(payment: Payment, all: Piece[], rate: number): Plan {
  if (!(rate >= 1 && rate <= MOST_RATE)) throw no('The Bitcoin network is far more expensive than usual right now, so this was stopped. Try again later.');
  const usable = all.filter(p => p.amount > SMALLEST).sort((a, b) => a.amount > b.amount ? -1 : a.amount < b.amount ? 1 : a.txid < b.txid ? -1 : 1), target = lockOf(payment.to), own = lockOf(payment.from); if (payment.amount < DUST) throw no('That is too little. Bitcoin does not carry payments below 0.00000546 BTC.');
  const pieces: Piece[] = []; let sum = 0n;
  for (const p of usable) {
    pieces.push(p); sum += p.amount; const alone = BigInt(Math.ceil(sizeOf(pieces.length, [target]) * rate)), both = BigInt(Math.ceil(sizeOf(pieces.length, [target, own]) * rate));
    if (sum < payment.amount + alone) continue; const change = sum - payment.amount - both, keep = change > DUST, fee = keep ? both : sum - payment.amount;
    if (fee > MOST_FEE) throw no('This payment would need far too much network fee, so it was stopped.'); return { ...payment, pieces, change: keep ? change : 0n, fee };
  }
  throw no(sum >= payment.amount ? 'That is more BTC than you have after the network fee.' : 'You do not have that much BTC.');
}
/** The most that can be sent when all pieces are used and the fee comes out of them. */
export function mostOf(to: string, all: Piece[], rate: number): bigint { const usable = all.filter(p => p.amount > SMALLEST), left = usable.reduce((s, p) => s + p.amount, 0n) - BigInt(Math.ceil(sizeOf(usable.length, [lockOf(to)]) * rate)); return left >= DUST ? left : 0n; }
/** Builds and signs exactly this plan, then reads the result back and compares it before anybody else sees it. */
export function signBitcoin(p: Plan, key: Uint8Array): { raw: string; id: string } {
  const mine = p2wpkh(secp256k1.getPublicKey(key, true)); if (mine.address !== p.from) throw new WalletError('The key did not match your account, so nothing was signed.');
  const sum = p.pieces.reduce((s, x) => s + x.amount, 0n); if (sum !== p.amount + p.change + p.fee || p.fee < 0n || p.fee > MOST_FEE || p.change < 0n) throw new WalletError('The numbers of this payment do not add up, so nothing was signed.');
  const tx = new Transaction(); for (const x of p.pieces) tx.addInput({ txid: hexToBytes(x.txid), index: x.index, sequence: 0xfffffffd, witnessUtxo: { script: mine.script, amount: x.amount } });
  tx.addOutputAddress(p.to, p.amount); if (p.change) tx.addOutputAddress(p.from, p.change); if (tx.sign(key) !== p.pieces.length) throw new WalletError('Not every part could be signed, so nothing was sent.'); tx.finalize();
  const back = Transaction.fromRaw(tx.extract()), same = (i: number, to: string, amount: bigint) => { const o = back.getOutput(i), s = lockOf(to); return o.amount === amount && o.script?.length === s.length && s.every((b, n) => b === o.script![n]); };
  if (back.outputsLength !== (p.change ? 2 : 1) || back.inputsLength !== p.pieces.length || !same(0, p.to, p.amount) || p.change && !same(1, p.from, p.change)) throw new WalletError('The finished payment did not match what you confirmed, so nothing was sent.');
  return { raw: tx.hex, id: tx.id };
}

const SERVERS = ['https://mempool.space/api', 'https://blockstream.info/api'];
type Get = typeof fetch;
type Balance = { chain_stats: Stats; mempool_stats: Stats }; type Stats = { funded_txo_sum: number; spent_txo_sum: number };
type Utxo = { txid: string; vout: number; value: number; status: { confirmed: boolean } };
const whole = (n: unknown): bigint => { if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0) throw no('The Bitcoin network gave an answer that makes no sense. Try again in a moment.'); return BigInt(n); };
export function bitcoinPayments(servers: string[] = SERVERS, get: Get = (...a) => fetch(...a), wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms))) {
  /** Asks the first server, and the second one when the first does not answer. */
  async function read<T>(path: string): Promise<T> { for (const server of servers) try { const r = await get(server + path, { signal: AbortSignal.timeout(10_000) }); if (r.ok) return await r.json() as T; } catch { /* the next one */ } throw no('The Bitcoin network did not answer. Try again in a moment.'); }
  async function rate(): Promise<number> {
    const quick = await read<Record<string, number>>('/v1/fees/recommended').then(f => f.halfHourFee, () => read<Record<string, number>>('/fee-estimates').then(f => f['3'])).catch(() => undefined); if (typeof quick !== 'number' || !(quick > 0)) throw no('The Bitcoin network did not say what a payment costs. Try again in a moment.');
    return Math.max(1, Math.ceil(quick * 10) / 10);
  }
  /** What can be spent now: everything confirmed, and what came back from our own payments. */
  async function pieces(address: string, own: ReadonlySet<string>): Promise<{ ready: Piece[]; waiting: bigint }> {
    const list = await read<Utxo[]>(`/address/${address}/utxo`); if (!Array.isArray(list)) throw no('The Bitcoin network did not answer properly. Try again in a moment.'); let waiting = 0n; const ready: Piece[] = [];
    for (const u of list) { if (!/^[0-9a-f]{64}$/.test(u.txid) || !Number.isInteger(u.vout) || u.vout < 0) continue; const amount = whole(u.value); if (u.status?.confirmed || own.has(u.txid)) ready.push({ txid: u.txid, index: u.vout, amount }); else waiting += amount; } return { ready, waiting };
  }
  const state = async (id: string): Promise<'done' | 'waiting' | 'unknown'> => { let gone = false; for (const server of servers) try { const r = await get(`${server}/tx/${id}/status`, { signal: AbortSignal.timeout(10_000) }); if (r.ok) return (await r.json() as { confirmed?: boolean }).confirmed ? 'done' : 'waiting'; if (r.status === 404) gone = true; } catch { /* the next one */ } if (gone) return 'unknown'; throw no('The Bitcoin network did not answer.'); };
  return { rate, pieces, state,
    async balance(address: string): Promise<bigint> { const b = await read<Balance>(`/address/${address}`), of = (s: Stats) => whole(s?.funded_txo_sum) - whole(s?.spent_txo_sum), n = of(b.chain_stats) + of(b.mempool_stats); return n > 0n ? n : 0n; },
    async prepare(payment: Ready['payment'], own: ReadonlySet<string>): Promise<Ready> {
      const [r, p, seen] = await Promise.all([rate(), pieces(payment.from, own), read<Balance>(`/address/${payment.to}`).then(b => b.chain_stats.funded_txo_sum + b.mempool_stats.funded_txo_sum > 0, () => true)]);
      const total = p.ready.reduce((s, x) => s + x.amount, 0n); if (total < payment.amount && total + p.waiting >= payment.amount) throw no('Some of your BTC is still arriving. It can be sent once the network has confirmed it, usually within an hour.');
      const chosen = plan({ from: payment.from, to: payment.to, amount: payment.amount }, p.ready, r); return { chain: 'bitcoin', payment, plan: chosen, fee: chosen.fee, rate: r, fresh: !seen };
    },
    async most(from: string, to: string, own: ReadonlySet<string>): Promise<bigint> { const [r, p] = await Promise.all([rate(), pieces(from, own)]); return mostOf(to, p.ready, r); },
    /** Hands the signed payment over. Bitcoin needs minutes to confirm it, so being accepted is where this ends. */
    async send({ raw, id }: { raw: string; id: string }): Promise<void> {
      let refused = ''; for (let i = 0; i < 2; i++) { if (i) await wait(1500); for (const server of servers) try {
        const r = await get(`${server}/tx`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: raw, signal: AbortSignal.timeout(15_000) }), text = (await r.text()).trim(); if (r.ok && text === id || /already in (block chain|mempool|utxo set)|txn-already/i.test(text)) return; if (!r.ok && r.status < 500 && r.status !== 429) refused = text;
      } catch { /* the next one */ } if (await state(id).then(s => s !== 'unknown', () => false)) return; }
      if (!refused) throw new SwapError('The connection dropped while sending. Look at Activity before you try again.', true, id);
      throw no(/missingorspent|inputs-missing|conflict/i.test(refused) ? 'These coins were already used in another payment. Refresh your wallet and try again.' : /min relay fee|mempool min fee|insufficient fee/i.test(refused) ? 'The network wants a higher fee right now, so nothing was sent. Try again.' : 'The Bitcoin network did not take this, so nothing was sent.');
    },
  };
}
