// Reads a Solana transaction without any library, so that the website can check what a wallet is about to sign.
// It understands the two message formats in use (legacy and version 0) and refuses everything else.
import { ed25519 } from '@noble/curves/ed25519';
import { sha256 } from '@noble/hashes/sha2';
import { decode58, encode58, fromBase64, toBase64 } from './base58.js';

export const PROGRAM = {
  system: '11111111111111111111111111111111', token: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', token2022: 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
  associated: 'ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL', budget: 'ComputeBudget111111111111111111111111111111',
  memo: 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr', memo1: 'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo',
} as const;
export const WRAPPED_SOL = 'So11111111111111111111111111111111111111112';

export type Instruction = { program: string; accounts: string[]; data: Uint8Array };
export type Lookup = { table: string; writable: number[]; readonly: number[] };
export type Message = {
  version: 'legacy' | 0; signers: number; payer: string; keys: string[]; blockhash: string; instructions: Instruction[]; lookups: Lookup[];
  /** Fixed accounts this transaction may change. Accounts from lookup tables come on top, see resolveLookups. */
  writable: string[];
};
export type Transaction = { signatures: Uint8Array[]; message: Uint8Array; parsed: Message };

class Reader {
  at = 0;
  constructor(readonly bytes: Uint8Array) {}
  byte(): number { if (this.at >= this.bytes.length) throw new Error('The transaction is cut off.'); return this.bytes[this.at++]!; }
  take(n: number): Uint8Array { if (this.at + n > this.bytes.length) throw new Error('The transaction is cut off.'); return this.bytes.slice(this.at, this.at += n); }
  /** Solana's short length prefix, at most three bytes. */
  length(): number {
    let value = 0;
    for (let i = 0; i < 3; i++) { const b = this.byte(); value |= (b & 127) << (7 * i); if (!(b & 128)) return value; }
    throw new Error('The transaction has an unreadable length.');
  }
}
export function readMessage(bytes: Uint8Array): Message {
  const r = new Reader(bytes); let version: Message['version'] = 'legacy';
  if (bytes[0]! & 128) { if ((bytes[0]! & 127) !== 0) throw new Error('This transaction format is newer than this page can check.'); version = 0; r.at = 1; }
  const signers = r.byte(), readonlySigned = r.byte(), readonlyUnsigned = r.byte();
  const count = r.length(), keys: string[] = []; for (let i = 0; i < count; i++) keys.push(encode58(r.take(32)));
  if (!signers || signers > count || readonlySigned >= signers || readonlyUnsigned > count - signers || new Set(keys).size !== count) throw new Error('The transaction is not well formed.');
  const blockhash = encode58(r.take(32)), raw: { program: number; accounts: number[]; data: Uint8Array }[] = [];
  for (let n = r.length(); n > 0; n--) { const program = r.byte(), accounts = [...r.take(r.length())], data = r.take(r.length()); raw.push({ program, accounts, data }); }
  const lookups: Lookup[] = [];
  if (version === 0) for (let n = r.length(); n > 0; n--) lookups.push({ table: encode58(r.take(32)), writable: [...r.take(r.length())], readonly: [...r.take(r.length())] });
  if (r.at !== bytes.length) throw new Error('The transaction has unexpected data at its end.');
  const loaded = lookups.reduce((sum, l) => sum + l.writable.length + l.readonly.length, 0);
  const name = (i: number) => { if (i < count) return keys[i]!; if (i < count + loaded) return `lookup:${i - count}`; throw new Error('The transaction points to an account it does not list.'); };
  const instructions = raw.map(i => { if (i.program >= count) throw new Error('A program is hidden in a lookup table.'); return { program: keys[i.program]!, accounts: i.accounts.map(name), data: i.data }; });
  const writable = keys.filter((_, i) => i < signers ? i < signers - readonlySigned : i < count - readonlyUnsigned);
  return { version, signers, payer: keys[0]!, keys, blockhash, instructions, lookups, writable };
}
export function readTransaction(base64: string): Transaction {
  const r = new Reader(fromBase64(base64)), signatures: Uint8Array[] = [];
  for (let n = r.length(); n > 0; n--) signatures.push(r.take(64));
  const message = r.bytes.slice(r.at), parsed = readMessage(message);
  if (signatures.length !== parsed.signers) throw new Error('The transaction has the wrong number of signatures.');
  return { signatures, message, parsed };
}
export function writeTransaction({ signatures, message }: Pick<Transaction, 'signatures' | 'message'>): string {
  const out = new Uint8Array(1 + signatures.length * 64 + message.length); out[0] = signatures.length;
  signatures.forEach((s, i) => out.set(s, 1 + i * 64)); out.set(message, 1 + signatures.length * 64);
  return toBase64(out);
}
export const isSigned = (signature: Uint8Array | undefined): boolean => !!signature?.some(Boolean);
/** True when this account really signed this exact message. */
export function signedBy(transaction: Transaction, address: string): boolean {
  const at = transaction.parsed.keys.indexOf(address), signature = transaction.signatures[at];
  return at >= 0 && isSigned(signature) && verify(signature!, transaction.message, address);
}
export function verify(signature: Uint8Array, message: Uint8Array, address: string): boolean {
  const key = decode58(address); if (key?.length !== 32 || signature.length !== 64) return false;
  try { return ed25519.verify(signature, message, key); } catch { return false; }
}
export const sameBytes = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
const onCurve = (bytes: Uint8Array) => { try { ed25519.ExtendedPoint.fromHex(bytes); return true; } catch { return false; } };
/** An address owned by a program, found the way Solana defines it. */
export function programAddress(seeds: Uint8Array[], program: string): string {
  const owner = decode58(program)!, tail = new TextEncoder().encode('ProgramDerivedAddress');
  for (let bump = 255; bump >= 0; bump--) {
    const all = [...seeds, Uint8Array.of(bump), owner, tail], joined = new Uint8Array(all.reduce((n, s) => n + s.length, 0)); let at = 0;
    for (const s of all) { joined.set(s, at); at += s.length; }
    const hash = sha256(joined); if (!onCurve(hash)) return encode58(hash);
  }
  throw new Error('No address.');
}
/** The one standard account in which a wallet holds a token. */
export function tokenAccount(owner: string, mint: string, tokenProgram: string = PROGRAM.token): string {
  const a = decode58(owner), b = decode58(tokenProgram), c = decode58(mint);
  if (a?.length !== 32 || b?.length !== 32 || c?.length !== 32) throw new Error('Not an address.');
  return programAddress([a, b, c], PROGRAM.associated);
}
/** The addresses a lookup table holds, from its raw account data. */
export function readLookupTable(data: Uint8Array): string[] { const out: string[] = []; for (let at = 56; at + 32 <= data.length; at += 32) out.push(encode58(data.slice(at, at + 32))); return out; }
export const littleEndian = (bytes: Uint8Array): bigint => bytes.reduceRight((sum, b) => sum << 8n | BigInt(b), 0n);
