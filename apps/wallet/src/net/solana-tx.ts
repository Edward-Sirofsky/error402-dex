// Builds plain Solana payments, byte by byte. checkPayment then reads the result with the website's own reader, as if it
// came from a stranger, and refuses anything that is not exactly this one payment.
import { decode58 } from '../../../../packages/markets/src/base58';
import { littleEndian, PROGRAM, readTransaction, tokenAccount, writeTransaction } from '../../../../packages/markets/src/sol-message';
import { SwapError, type Coin } from '../../../../packages/markets/src/types';

export type Key = { address: string; signer?: boolean; writable?: boolean };
export type Step = { program: string; keys: Key[]; data: Uint8Array };
const le = (n: bigint, size: number) => { const out = new Uint8Array(size); for (let i = 0; i < size; i++) out[i] = Number(n >> BigInt(8 * i) & 255n); return out; };
const join = (...parts: (Uint8Array | number[])[]) => Uint8Array.from(parts.flatMap(p => [...p]));
const length = (n: number): number[] => { const out: number[] = []; do { out.push(n & 127 | (n > 127 ? 128 : 0)); n >>= 7; } while (n); return out; };
export function compile(payer: string, steps: Step[], blockhash: string): string {
  const all = new Map<string, { signer: boolean; writable: boolean }>([[payer, { signer: true, writable: true }]]), add = (k: Key) => { const had = all.get(k.address); all.set(k.address, { signer: !!k.signer || !!had?.signer, writable: !!k.writable || !!had?.writable }); };
  for (const s of steps) { s.keys.forEach(add); add({ address: s.program }); }
  const rank = (a: { signer: boolean; writable: boolean }) => a.signer ? a.writable ? 0 : 1 : a.writable ? 2 : 3, keys = [...all].sort(([, a], [, b]) => rank(a) - rank(b)), at = (address: string) => keys.findIndex(([k]) => k === address), many = (n: number) => keys.filter(([, k]) => rank(k) === n).length;
  if (keys[0]![0] !== payer) throw new Error('The payer has to come first.');
  const message = join([many(0) + many(1), many(1), many(3)], length(keys.length), ...keys.map(([k]) => decode58(k)!), decode58(blockhash)!, length(steps.length), ...steps.map(s => join([at(s.program)], length(s.keys.length), s.keys.map(k => at(k.address)), length(s.data.length), s.data)));
  return writeTransaction({ signatures: Array.from({ length: many(0) + many(1) }, () => new Uint8Array(64)), message });
}
export const UNITS = 160_000, PRICE = 60_000n;
/** What the network takes: the signature, and a small tip so that the payment is not left waiting. */
export const NETWORK_FEE = 5000n + (BigInt(UNITS) * PRICE + 999_999n) / 1_000_000n;
export type Payment = { from: string; to: string; coin: Coin; amount: bigint };
export const accountsOf = ({ from, to, coin }: Payment): { source: string; target: string } | null => coin.native ? null : { source: tokenAccount(from, coin.id, coin.program), target: tokenAccount(to, coin.id, coin.program) };
export function buildPayment(p: Payment, blockhash: string): string {
  const budget: Step[] = [{ program: PROGRAM.budget, keys: [], data: join([2], le(BigInt(UNITS), 4)) }, { program: PROGRAM.budget, keys: [], data: join([3], le(PRICE, 8)) }], own = accountsOf(p);
  if (!own) return compile(p.from, [...budget, { program: PROGRAM.system, keys: [{ address: p.from, signer: true, writable: true }, { address: p.to, writable: true }], data: join([2, 0, 0, 0], le(p.amount, 8)) }], blockhash);
  const program = p.coin.program!;
  return compile(p.from, [...budget,
    // Opens the receiver's account for this coin when there is none yet, and does nothing when there is.
    { program: PROGRAM.associated, keys: [{ address: p.from, signer: true, writable: true }, { address: own.target, writable: true }, { address: p.to }, { address: p.coin.id }, { address: PROGRAM.system }, { address: program }], data: Uint8Array.of(1) },
    { program, keys: [{ address: own.source, writable: true }, { address: p.coin.id }, { address: own.target, writable: true }, { address: p.from, signer: true }], data: join([12], le(p.amount, 8), [p.coin.decimals]) }], blockhash);
}
export function checkPayment(base64: string, p: Payment): { blockhash: string } {
  const stop = (why: string): never => { throw new SwapError(`${why}, so nothing was signed.`); }, { parsed, signatures } = readTransaction(base64), own = accountsOf(p);
  if (signatures.length !== 1 || parsed.payer !== p.from || parsed.lookups.length) stop('This payment was not built correctly');
  const rest = parsed.instructions.filter(i => i.program !== PROGRAM.budget), tips = parsed.instructions.filter(i => i.program === PROGRAM.budget), last = rest.at(-1);
  if (tips.length !== 2 || littleEndian(tips[0]!.data.slice(1)) !== BigInt(UNITS) || littleEndian(tips[1]!.data.slice(1)) !== PRICE || !last) return stop('This payment has the wrong network fee');
  const same = (a: string[], b: string[]) => a.length === b.length && a.every((v, i) => v === b[i]);
  if (!own) { if (rest.length !== 1 || last.program !== PROGRAM.system || last.data.length !== 12 || littleEndian(last.data.slice(0, 4)) !== 2n || littleEndian(last.data.slice(4)) !== p.amount || !same(last.accounts, [p.from, p.to])) stop('This payment does not match what you entered'); }
  else if (rest.length !== 2 || rest[0]!.program !== PROGRAM.associated || rest[0]!.data.length !== 1 || rest[0]!.data[0] !== 1 || !same(rest[0]!.accounts, [p.from, own.target, p.to, p.coin.id, PROGRAM.system, p.coin.program!]) || last.program !== p.coin.program || last.data.length !== 10 || last.data[0] !== 12 || littleEndian(last.data.slice(1, 9)) !== p.amount || last.data[9] !== p.coin.decimals || !same(last.accounts, [own.source, p.coin.id, own.target, p.from])) stop('This payment does not match what you entered');
  return { blockhash: parsed.blockhash };
}
