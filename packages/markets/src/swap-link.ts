// A link that opens error402 with a swap filled in. It names two coins and an amount and nothing else: no receiver, no
// call data, no permission. The page asks for its own fresh price, and only the visitor's wallet can approve it.
import { getAddress, isAddress } from 'viem';
export type SwapAsk = { chain: 'avalanche'; from: string; to: string; amount: string };
const AMOUNT = /^(0|[1-9]\d{0,29})(\.\d{1,36})?$/;
export function checkAsk(ask: { chain: unknown; from: unknown; to: unknown; amount: unknown }): SwapAsk | null {
  const coin = (v: unknown) => typeof v === 'string' && isAddress(v, { strict: false }) ? getAddress(v) : null, from = coin(ask.from), to = coin(ask.to);
  if (ask.chain !== 'avalanche' || !from || !to || from === to || typeof ask.amount !== 'string' || !AMOUNT.test(ask.amount) || !/[1-9]/.test(ask.amount)) return null;
  return { chain: 'avalanche', from, to, amount: ask.amount };
}
export function swapUrl(site: string, ask: SwapAsk): string {
  const good = checkAsk(ask); if (!good) throw new Error('This swap cannot be put into a link.');
  return `${new URL(site).origin}/#swap=${good.chain}&from=${good.from}&to=${good.to}&amount=${good.amount}`;
}
/** Null when the address has no swap in it at all, so that a broken link can say that it is broken. */
export function readSwapLink(hash: string): { ask: SwapAsk | null } | null {
  if (!hash.startsWith('#swap=')) return null; if (hash.length > 400) return { ask: null };
  const parts = new URLSearchParams(hash.slice(1)), names = [...parts.keys()];
  if (names.length !== 4 || new Set(names).size !== 4) return { ask: null };
  return { ask: checkAsk({ chain: parts.get('swap'), from: parts.get('from'), to: parts.get('to'), amount: parts.get('amount') }) };
}
