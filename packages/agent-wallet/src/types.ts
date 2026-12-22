// Shapes of the agent wallet, shared by the server, the agent tools and the website. Money is always whole cents.
// Everything here is practice money: no chain, no custody, no payment.
import type { Tier } from '../../packs/src/types.js';

export const START_CENTS = 1_000_000;
/** How long a new saved wallet waits before an agent may use it. Real money would use a day. */
export const WAIT_MS = 60_000;
export const PACK_STOPS = [25, 50, 100, 250, 500, 1000, 2500, 5000] as const;
export const DAY_STOPS = [50, 100, 250, 500, 1000, 2500, 5000, 10_000] as const;
export const MAX_SAVED = 8;
export const MAX_AGENTS = 4;

export type Network = 'solana' | 'evm';
export type Limits = { perPack: number; perDay: number };
export type Saved = { id: string; name: string; address: string; network: Network; readyAt: number; received: number };
export type HeldCard = { id: string; pull: string; name: string; grade: string; tier: Tier; front: string; value: number; offer: number; offerUntil: number; pack: string; order: number };
export type AgentLink = { id: string; name: string; made: number; used: number };
export type CardNote = { name: string; tier: Tier; front: string; value: number };
export type Activity = { id: number; at: number; by: string; kind: 'bought' | 'sold' | 'sent' | 'refused' | 'rules'; text: string; amount?: number; cards?: CardNote[] };
export type WalletDoc = {
  v: 1; owner: string; made: number; count: number; balance: number; paused: boolean;
  /** In dollars, always one of the stops above. */
  limits: Limits; spends: { at: number; amount: number }[];
  saved: Saved[]; cards: HeldCard[]; agents: AgentLink[]; activity: Activity[];
  /** The last sale, so "send 80% of it" has a meaning and cannot add up to more than the sale. */
  lastSale: { amount: number; sent: number } | null;
  /** Finished requests, so a repeated call returns its first answer instead of buying twice. */
  done: { key: string; what: string; answer: Record<string, unknown> }[];
};
/** What the owner's page receives. */
export type WalletView = Pick<WalletDoc, 'owner' | 'balance' | 'paused' | 'limits' | 'saved' | 'cards' | 'agents' | 'activity'> & { spentToday: number; now: number };

export type Change =
  | { do: 'open' } | { do: 'limits'; perPack: number; perDay: number } | { do: 'save-wallet'; name: string; address: string }
  | { do: 'remove-wallet'; id: string } | { do: 'connect'; name: string } | { do: 'disconnect'; id: string }
  | { do: 'pause' } | { do: 'resume' } | { do: 'refill' } | { do: 'delete' };
export const usd = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
