// Shapes shared by the packs data service and the website.
export type Tier = 'common' | 'uncommon' | 'rare' | 'epic';
export const TIERS: readonly Tier[] = ['common', 'uncommon', 'rare', 'epic'];
export type PerTier = Record<Tier, number>;

export type Pack = {
  code: string;
  category: string;
  /** Short name printed on the pack, e.g. "Elite". Falls back to the price when the supplier gives no name. */
  edition: string;
  price: number;
  /** Chance per tier, as fractions that sum to 1. */
  odds: PerTier;
  /** Insured value range per tier in dollars. `to` is exclusive. */
  ranges: Record<Tier, { from: number; to: number }>;
  stock: PerTier;
  /** Average insured value of a card from this pack, as published by the supplier. */
  average: number | null;
  /** Percentage of the insured value paid when a card is sold straight back. */
  buyback: number;
  open: boolean;
  /** The supplier can sell a common straight back while the pack opens. */
  turbo?: boolean;
};

export type Card = {
  id: string;
  name: string;
  grade: string;
  value: number;
  tier: Tier;
  /** Opaque picture ids, only ever loaded through /api/packs/image/<id>. */
  front: string;
  back: string | null;
};
/** A card somebody really pulled from the pack. */
export type Pull = Card & { at: string; wallet: string };

export type PayChain = { id: number | 'solana'; name: string; token: string };
