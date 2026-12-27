// Shapes shared by the two mainnet swap engines and the website.
export type ChainId = 'solana' | 'avalanche';
export type Coin = {
  /** Mint or contract address. The chain's own coin uses the address its router expects. */
  id: string;
  symbol: string; name: string; decimals: number; icon: string | null;
  /** Listed as checked by the router's own token list. Everything else gets a warning. */
  verified: boolean;
  native: boolean;
  price: number | null; change: number | null; liquidity: number | null; volume: number | null;
  /** Solana only: which token program the coin lives in. */
  program?: string;
};
/** What a visitor agrees to. `minimum` is the least that may arrive; the check before signing enforces it. */
export type Quote = {
  chain: ChainId; from: Coin; to: Coin; input: bigint; output: bigint; minimum: bigint; slippageBps: number;
  /** Share of the value lost to the size of the trade, 0.01 is 1%. Null when the router does not know. */
  impact: number | null;
  inputUsd: number | null; outputUsd: number | null;
  /** Everything charged on top of the pools' own fees, in basis points, and our part of it. */
  feeBps: number; ourFeeBps: number;
  /** In the chain's own coin. Null while no wallet is connected. */
  networkFee: number | null;
  via: string; at: number;
  /** The router's answer, needed to build the transaction. */
  order: unknown;
  /** Why this swap cannot be sent yet, in plain words. */
  problem: string | null;
  /** True for a first price that is shown while the one that can be used is still on its way. */
  rough?: boolean;
};
export type Fee = { receiver: string; bps: number };
/** What we take, in hundredths of a percent: `top` for the biggest coins, `other` for the rest. fees.ts decides which one a swap has. */
export type Rates = { receiver: string; top: number; other: number };
/** Our own fee may never be more than this, whatever the settings say. */
export const MAX_FEE_BPS = 100;
export class SwapError extends Error {
  /** `sent`: true when the network may already have the transaction, so it must not be repeated. */
  constructor(message: string, readonly sent: boolean = false, readonly id?: string) { super(message); this.name = 'SwapError'; }
}
/** Nothing is wrong with the question. It only came too soon after others, or got lost on the way. */
export class BusyError extends SwapError {}
export const MAX_SLIPPAGE_BPS = 1000;
export const isAmount = (value: unknown): value is string => typeof value === 'string' && /^\d{1,40}$/.test(value);
export const number = (value: unknown): number | null => { const n = typeof value === 'string' && value.trim() ? Number(value) : value; return typeof n === 'number' && Number.isFinite(n) ? n : null; };
/** Names of coins are written by strangers: keep them short, on one line and free of invisible or direction-changing characters. */
export const label = (value: unknown, max: number): string => typeof value === 'string' ? value.normalize('NFKC').replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, max) : '';
export async function readJson(response: Response, who: string): Promise<Record<string, unknown>> {
  const text = await response.text(); let body: unknown; try { body = JSON.parse(text); } catch { body = null; }
  if (response.status === 429) throw new BusyError(`${who} is busy. Wait a few seconds and try again.`);
  if (!body || typeof body !== 'object') throw new SwapError(`${who} did not answer properly. Try again in a moment.`);
  return body as Record<string, unknown>;
}
