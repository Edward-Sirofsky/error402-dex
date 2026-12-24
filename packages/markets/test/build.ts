// Builds small Solana transactions for the tests, with real signatures.
import { ed25519 } from '@noble/curves/ed25519';
import { decode58, encode58 } from '../src/base58.js';
import { writeTransaction } from '../src/sol-message.js';
export type Key = { secret: Uint8Array; address: string };
export const key = (n: number): Key => { const secret = new Uint8Array(32).fill(n); return { secret, address: encode58(ed25519.getPublicKey(secret)) }; };
export const place = (n: number): string => encode58(new Uint8Array(32).fill(n));
type Meta = { key: string; signer?: boolean; writable?: boolean };
export type Do = { program: string; accounts?: Meta[]; data: number[] | Uint8Array };
const short = (n: number): number[] => n < 128 ? [n] : [n & 127 | 128, n >> 7];
export function message(payer: string, instructions: Do[], { version = 'legacy' as 'legacy' | 0, lookups = [] as { table: string; writable: number[]; readonly: number[] }[] } = {}): Uint8Array {
  const all = new Map<string, { signer: boolean; writable: boolean }>([[payer, { signer: true, writable: true }]]);
  const see = (m: Meta) => { const old = all.get(m.key); all.set(m.key, { signer: !!m.signer || !!old?.signer, writable: !!m.writable || !!old?.writable }); };
  for (const i of instructions) i.accounts?.forEach(a => { if (!a.key.startsWith('lookup:')) see(a); }); for (const i of instructions) see({ key: i.program });
  const rank = (m: { signer: boolean; writable: boolean }) => (m.signer ? 0 : 2) + (m.writable ? 0 : 1), list = [...all].sort((a, b) => a[0] === payer ? -1 : b[0] === payer ? 1 : rank(a[1]) - rank(b[1])), keys = list.map(l => l[0]);
  const count = (s: boolean, w: boolean) => list.filter(l => l[1].signer === s && l[1].writable === w).length, at = (k: string) => k.startsWith('lookup:') ? keys.length + Number(k.slice(7)) : keys.indexOf(k);
  return Uint8Array.from([...(version === 0 ? [128] : []), count(true, true) + count(true, false), count(true, false), count(false, false), ...short(keys.length), ...keys.flatMap(k => [...decode58(k)!]), ...new Uint8Array(32).fill(9), ...short(instructions.length),
    ...instructions.flatMap(i => [at(i.program), ...short(i.accounts?.length ?? 0), ...(i.accounts ?? []).map(a => at(a.key)), ...short(i.data.length), ...i.data]), ...(version === 0 ? [lookups.length, ...lookups.flatMap(l => [...decode58(l.table)!, l.writable.length, ...l.writable, l.readonly.length, ...l.readonly])] : [])]);
}
/** `order`: the signers in the order of the message. Leave a secret out to leave its signature empty. */
export const signed = (m: Uint8Array, order: (Key | null)[]): string => writeTransaction({ message: m, signatures: order.map(k => k ? ed25519.sign(m, k.secret) : new Uint8Array(64)) });
export const le = (n: bigint, size = 8): number[] => Array.from({ length: size }, (_, i) => Number(n >> BigInt(8 * i) & 255n));
/** Raw data of a token account. */
export const holding = (mint: string, owner: string, amount: bigint, { delegate = false, closer = false } = {}): Uint8Array => { const d = new Uint8Array(165); d.set(decode58(mint)!, 0); d.set(decode58(owner)!, 32); d.set(le(amount), 64); d[72] = delegate ? 1 : 0; d[108] = 1; d[129] = closer ? 1 : 0; return d; };
