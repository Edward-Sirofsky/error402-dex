// One scan connects the 402 wallet on a phone to this website in a browser. The code on the screen holds a mailbox number and
// the browser's public key. Both sides then write to each other through our server, which only ever sees sealed boxes.
// What the browser may say is a short list on purpose: it can ask for a swap, or for a step on the test network. There is no
// way to ask for a payment to somebody, and the phone makes every swap itself, with its own price and its own checks.
import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import { x25519 } from '@noble/curves/ed25519';
import { hkdf } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha2';

export const PAIR_API = '/api/pair';
/** How long a code can be scanned, how long a connection lasts, and the most either side can say in it. */
export const SCAN_MS = 10 * 60_000, PAIR_MS = 12 * 3600_000, MAX_MAILS = 400, MAX_BOX = 24_000;
export type Side = 'web' | 'phone';
export type Ask =
  | { do: 'swap'; n: number; chain: 'avalanche' | 'solana'; from: string; to: string; /** In the smallest unit. */ input: string; slippageBps: number | null }
  | { do: 'test'; n: number; to: string; data: string; value: string; gas: string }
  | { do: 'drop'; n: number };
export type Reply =
  | { do: 'hello'; evm: string; solana: string }
  | { do: 'sent'; n: number; id?: string }
  | { do: 'done'; n: number; id: string; paid?: string; received?: string | null }
  | { do: 'no'; n: number; say: string; closed?: true; sent?: true; id?: string };

const b64 = (bytes: Uint8Array) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const raw = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const PAIR_ID = /^[A-Za-z0-9_-]{22}$/, KEY = /^[A-Za-z0-9_-]{43}$/;
export type Random = (bytes: number) => Uint8Array;
export const token = (random: Random): string => b64(random(32));
export const newId = (random: Random): string => b64(random(16));
export function newKeys(random: Random): { secret: string; open: string } { const secret = random(32); return { secret: b64(secret), open: b64(x25519.getPublicKey(secret)) }; }

/** What the code on the screen says. It is a normal link to the website, so an ordinary camera app can open it too. */
export const pairLink = (site: string, id: string, key: string): string => `${site.replace(/\/$/, '')}/#connect=${id}.${key}`;
export type Code = { site: string; id: string; key: string };
/** `sites`: the only addresses a code may belong to. A code of any other website is not ours. */
export function readPairLink(text: string, sites: readonly string[]): Code | null {
  const m = /^(https?:\/\/[^/#?]+)\/?#connect=([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(text.trim()) ?? /^(error402wallet):\/\/connect\/?#?([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(text.trim()); if (!m) return null;
  const site = m[1] === 'error402wallet' ? sites[0]! : m[1]!.toLowerCase(); return sites.includes(site) ? { site, id: m[2]!, key: m[3]! } : null;
}
export const appLink = (id: string, key: string): string => `error402wallet://connect#${id}.${key}`;

/** One key for each direction, so that nothing one side said can be played back to it as an answer. */
export type Keys = Record<Side, string>;
export function agree(mySecret: string, theirKey: string, id: string): Keys {
  const shared = x25519.getSharedSecret(raw(mySecret), raw(theirKey)), one = (side: Side) => b64(hkdf(sha256, shared, id, `402 pair ${side}`, 32)); return { web: one('web'), phone: one('phone') };
}
const place = (id: string, side: Side, n: number) => new TextEncoder().encode(`${id}|${side}|${n}`);
export function seal(random: Random, keys: Keys, id: string, side: Side, n: number, say: unknown): string {
  const nonce = random(24), box = xchacha20poly1305(raw(keys[side]), nonce, place(id, side, n)).encrypt(new TextEncoder().encode(JSON.stringify(say))), all = new Uint8Array(24 + box.length); all.set(nonce); all.set(box, 24); return b64(all);
}
/** Null when the box was not sealed by the other side, was changed, or was moved to another place. */
export function unseal(keys: Keys, id: string, side: Side, n: number, box: string): unknown {
  try { const all = raw(box); return JSON.parse(new TextDecoder().decode(xchacha20poly1305(raw(keys[side]), all.subarray(0, 24), place(id, side, n)).decrypt(all.subarray(24)))) as unknown; } catch { return null; }
}

const isN = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0, isUnits = (v: unknown): v is string => typeof v === 'string' && /^\d{1,78}$/.test(v), isId = (v: unknown, chain: string): v is string => typeof v === 'string' && (chain === 'avalanche' ? /^0x[0-9a-fA-F]{40}$/ : /^[1-9A-HJ-NP-Za-km-z]{32,44}$/).test(v);
/** Checks what the browser asks, word by word. Anything that is not on the list is ignored. */
export function readAsk(v: unknown): Ask | null {
  const a = v as Record<string, unknown> | null; if (!a || typeof a !== 'object' || !isN(a.n)) return null;
  if (a.do === 'drop') return { do: 'drop', n: a.n };
  if (a.do === 'swap') return (a.chain === 'avalanche' || a.chain === 'solana') && isId(a.from, a.chain) && isId(a.to, a.chain) && a.from.toLowerCase() !== a.to.toLowerCase() && isUnits(a.input) && a.input !== '0' && (a.slippageBps === null || Number.isInteger(a.slippageBps) && (a.slippageBps as number) > 0 && (a.slippageBps as number) <= 300) ? { do: 'swap', n: a.n, chain: a.chain, from: a.from, to: a.to, input: a.input, slippageBps: a.slippageBps as number | null } : null;
  if (a.do === 'test') return isId(a.to, 'avalanche') && typeof a.data === 'string' && /^0x([0-9a-fA-F]{2}){0,8000}$/.test(a.data) && isUnits(a.value) && isUnits(a.gas) ? { do: 'test', n: a.n, to: a.to, data: a.data, value: a.value, gas: a.gas } : null;
  return null;
}
const text = (v: unknown, most: number): v is string => typeof v === 'string' && v.length <= most, txid = (v: unknown): v is string => typeof v === 'string' && /^[0-9A-Za-z]{40,90}$/.test(v);
export function readReply(v: unknown): Reply | null {
  const r = v as Record<string, unknown> | null; if (!r || typeof r !== 'object') return null;
  if (r.do === 'hello') return isId(r.evm, 'avalanche') && isId(r.solana, 'solana') ? { do: 'hello', evm: r.evm, solana: r.solana } : null; if (!isN(r.n)) return null;
  if (r.do === 'sent') return r.id === undefined || txid(r.id) ? { do: 'sent', n: r.n, ...(r.id ? { id: r.id } : {}) } : null;
  if (r.do === 'done') return txid(r.id) && (r.paid === undefined || isUnits(r.paid)) && (r.received === undefined || r.received === null || isUnits(r.received)) ? { do: 'done', n: r.n, id: r.id, ...(r.paid === undefined ? {} : { paid: r.paid }), ...(r.received === undefined ? {} : { received: r.received }) } : null;
  if (r.do === 'no') return text(r.say, 400) ? { do: 'no', n: r.n, say: r.say, ...(r.closed ? { closed: true } : {}), ...(r.sent ? { sent: true } : {}), ...(txid(r.id) ? { id: r.id } : {}) } : null;
  return null;
}
