// The Ember look is earned: it opens once somebody has spent enough with real money, on swaps, on card packs or on both.
// Practice money, demo packs and test networks never count. This file is shared by the page and the server.
import { getAddress, isAddress } from 'viem';
import { isSolanaAddress } from '../../markets/src/base58.js';
export const SPENT_API = '/api/spent';
/** Dollars. EMBER_GOAL can set another number. */
export const GOAL = 10_000;
/** Everything is counted in millionths of a dollar, so no cents get lost on the way. */
export const DOLLAR = 1_000_000;
/** How many wallets one person's total may be made of, and how long after a payment it can still be reported. */
export const MOST_WALLETS = 10, LATE_MS = 7 * 86_400_000;
export type Kind = 'avalanche' | 'solana' | 'pack';
/** What a page reports: which payment it was, never how much. `id` is a transaction, or the number of a pack. */
export type Report = { kind: Kind; id: string; wallet: string };
export type Totals = { goal: number; /** Dollars per wallet. */ wallets: Record<string, number> };
export type Counted = { state: 'waiting' } | { state: 'counted'; wallet: string; usd: number };

/** One way of writing every address, so that a wallet is never counted as two. Null when it is not an address. */
export const cleanWallet = (value: unknown): string | null => typeof value !== 'string' ? null : isAddress(value, { strict: false }) ? getAddress(value) : isSolanaAddress(value) ? value : null;
const ID: Record<Kind, RegExp> = { avalanche: /^0x[0-9a-f]{64}$/i, solana: /^[1-9A-HJ-NP-Za-km-z]{80,90}$/, pack: /^[A-Za-z0-9_-]{8,80}$/ };
export function readReport(raw: unknown): Report | null {
  const r = raw as Partial<Report> | null, wallet = cleanWallet(r?.wallet); if (!r || !wallet || typeof r.id !== 'string' || !Object.hasOwn(ID, String(r.kind)) || !ID[r.kind!].test(r.id)) return null;
  return wallet.startsWith('0x') === (r.kind === 'avalanche') ? { kind: r.kind!, id: r.kind === 'avalanche' ? r.id.toLowerCase() : r.id, wallet } : null;
}
export function readGoal(set: { EMBER_GOAL?: string }): number { const n = Number(set.EMBER_GOAL); return set.EMBER_GOAL?.trim() && Number.isFinite(n) && n > 0 && n <= 10_000_000 ? n : GOAL; }
/** Anything unexpected in an answer counts as nothing. */
export function readTotals(raw: unknown): Totals | null {
  const t = raw as Partial<Totals> | null; if (!t || typeof t.goal !== 'number' || !(t.goal > 0) || !t.wallets || typeof t.wallets !== 'object') return null;
  return { goal: t.goal, wallets: Object.fromEntries(Object.entries(t.wallets).filter(([, usd]) => typeof usd === 'number' && Number.isFinite(usd) && usd >= 0)) };
}
export const sumOf = (t: Totals): number => Object.values(t.wallets).reduce((sum, usd) => sum + usd, 0);
