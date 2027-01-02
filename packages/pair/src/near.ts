// The 402 wallet as an extension of the same browser. It speaks the same short language as the app on a phone (pair.ts): this
// website may ask for the addresses, for a swap, or for a step on the test network, and for nothing else. The extension's own
// small script passes the messages on. It runs on this website only.
import { readAsk, readReply, type Ask, type Reply } from './pair.js';

export const NEAR = 'error402-near-1';
export type ToWallet = { do: 'here' } | { do: 'connect'; /** Only answer when the owner allowed it before. */ silent: boolean } | { do: 'leave' } | { do: 'ask'; ask: Ask };
/** `gone`: the owner took the permission back, or there is another wallet now. */
export type ToPage = { do: 'here'; version: string } | { do: 'gone' } | Reply;
/** Answers to a question that has no number of its own. */
export const ONE = 1;
const ID = /^[A-Za-z0-9_-]{0,40}$/;
const envelope = (v: unknown, to: 'wallet' | 'page'): { id: string; say: Record<string, unknown> } | null => { const m = v as Record<string, unknown> | null; return m && typeof m === 'object' && m.near === NEAR && m.to === to && typeof m.id === 'string' && ID.test(m.id) && m.say && typeof m.say === 'object' ? { id: m.id, say: m.say as Record<string, unknown> } : null; };
export const toWallet = (id: string, say: ToWallet) => ({ near: NEAR, to: 'wallet', id, say });
export const toPage = (id: string, say: ToPage) => ({ near: NEAR, to: 'page', id, say });
export function readToWallet(v: unknown): { id: string; say: ToWallet } | null {
  const m = envelope(v, 'wallet'); if (!m) return null; const { id, say } = m;
  if (say.do === 'here' || say.do === 'leave') return { id, say: { do: say.do } }; if (say.do === 'connect') return { id, say: { do: 'connect', silent: say.silent !== false } };
  const ask = say.do === 'ask' ? readAsk(say.ask) : null; return ask && { id, say: { do: 'ask', ask } };
}
export function readToPage(v: unknown): { id: string; say: ToPage } | null {
  const m = envelope(v, 'page'); if (!m) return null; const { id, say } = m;
  if (say.do === 'here') return typeof say.version === 'string' && say.version.length < 20 ? { id, say: { do: 'here', version: say.version } } : null; if (say.do === 'gone') return { id, say: { do: 'gone' } };
  const reply = readReply(say); return reply && { id, say: reply };
}
