// Puts a Solana transaction together from separate steps, in the version 0 format, so that long routes fit by pointing
// to lookup tables. What comes out is never trusted because it was made here: sol-guard.ts reads and tries it again.
import { decode58, fromBase64 } from './base58.js';
import { PROGRAM, writeTransaction } from './sol-message.js';
import { SwapError } from './types.js';

export type Part = { programId: string; accounts: { pubkey: string; isSigner: boolean; isWritable: boolean }[]; /** base64 */ data: string };
export type Tables = Record<string, string[]>;
/** The network takes nothing longer than this. */
export const MAX_BYTES = 1232;
/** The most work one transaction may do. */
export const MAX_UNITS = 1_400_000;
const bytes32 = (address: string): Uint8Array => { const b = decode58(address); if (b?.length !== 32) throw new SwapError('This swap names an unreadable address, so it was stopped.'); return b; };
const short = (n: number): number[] => { const out: number[] = []; do { const low = n & 127; n >>= 7; out.push(n ? low | 128 : low); } while (n); return out; };
const base64 = (data: Uint8Array): string => btoa(String.fromCharCode(...data));
const number = (tag: number, value: bigint, size: number): string => { const out = new Uint8Array(1 + size); out[0] = tag; for (let i = 0; i < size; i++) out[1 + i] = Number(value >> BigInt(8 * i) & 255n); return base64(out); };
/** How much work the transaction may do at most. The extra fee is paid for this limit, so it should not be far too high. */
export const unitLimit = (units: number): Part => ({ programId: PROGRAM.budget, accounts: [], data: number(2, BigInt(Math.min(MAX_UNITS, Math.max(1, Math.ceil(units)))), 4) });
/** What each unit of work may cost, in millionths of a lamport. */
export const unitPrice = (price: bigint): Part => ({ programId: PROGRAM.budget, accounts: [], data: number(3, price, 8) });
/** The same number, read back from the steps that Jupiter gave. */
export function unitPriceOf(parts: Part[]): bigint { for (const p of parts) { if (p.programId !== PROGRAM.budget) continue; const d = fromBase64(p.data); if (d[0] === 3 && d.length === 9) return d.slice(1).reduceRight((sum, b) => sum << 8n | BigInt(b), 0n); } return 0n; }

/** An unsigned transaction with only `payer` as signer. */
export function buildTransaction({ payer, parts, tables = {}, blockhash }: { payer: string; parts: Part[]; tables?: Tables; blockhash: string }): string {
  const seen = new Map<string, { writable: boolean; fixed: boolean }>([[payer, { writable: true, fixed: true }]]);
  for (const p of parts) {
    // A program has to be named openly, never through a table.
    seen.set(p.programId, { writable: seen.get(p.programId)?.writable ?? false, fixed: true });
    for (const a of p.accounts) {
      if (a.isSigner && a.pubkey !== payer) throw new SwapError('This swap also needs a signature from somebody else, so it was stopped.');
      const old = seen.get(a.pubkey); seen.set(a.pubkey, { writable: a.isWritable || !!old?.writable, fixed: !!old?.fixed });
    }
  }
  const lookups = Object.entries(tables).map(([table, list]) => ({ table, list, writable: [] as string[], readonly: [] as string[] })), fixed: string[] = [];
  for (const [key, how] of seen) { const at = how.fixed ? undefined : lookups.find(l => l.list.includes(key) && l.list.indexOf(key) < 256); if (at) (how.writable ? at.writable : at.readonly).push(key); else fixed.push(key); }
  const used = lookups.filter(l => l.writable.length + l.readonly.length), changing = fixed.filter(k => k !== payer && seen.get(k)!.writable), reading = fixed.filter(k => k !== payer && !seen.get(k)!.writable);
  const keys = [payer, ...changing, ...reading], all = [...keys, ...used.flatMap(l => l.writable), ...used.flatMap(l => l.readonly)], place = new Map(all.map((k, i) => [k, i]));
  if (all.length > 256) throw new SwapError('This route is too long for one transaction. Try another amount.');
  const out: number[] = [128, 1, 0, reading.length, ...short(keys.length)]; for (const k of keys) out.push(...bytes32(k));
  out.push(...bytes32(blockhash), ...short(parts.length));
  for (const p of parts) { const data = fromBase64(p.data); out.push(place.get(p.programId)!, ...short(p.accounts.length), ...p.accounts.map(a => place.get(a.pubkey)!), ...short(data.length), ...data); }
  out.push(...short(used.length)); for (const l of used) { out.push(...bytes32(l.table)); for (const side of [l.writable, l.readonly]) out.push(...short(side.length), ...side.map(k => l.list.indexOf(k))); }
  if (65 + out.length > MAX_BYTES) throw new SwapError('This route is too long for one transaction. Try another amount.');
  return writeTransaction({ signatures: [new Uint8Array(64)], message: Uint8Array.from(out) });
}
