// What each feeling is made of. Pack openings follow their sound: the rarer the card, the longer and heavier the answer.
export type Feeling = 'key' | 'step' | 'press' | 'on' | 'off' | 'good' | 'bad' | 'thud';
export const TIERS = ['common', 'uncommon', 'rare', 'epic'] as const;
export type TierFeeling = typeof TIERS[number];
/** Our own pages may ask for these, and for nothing else. */
export const PAGE_FEELINGS: readonly string[] = ['key', 'step', 'press', 'good', ...TIERS];
/** Milliseconds after the card shows its face, on the beats of its music. */
export const BEATS: Record<TierFeeling, [number, Feeling][]> = {
  common: [[0, 'press'], [350, 'step']],
  uncommon: [[0, 'press'], [170, 'step'], [340, 'good']],
  rare: [[0, 'press'], [113, 'press'], [226, 'press'], [340, 'thud']],
  epic: [[0, 'thud'], [500, 'thud'], [660, 'step'], [745, 'step'], [830, 'press'], [915, 'press'], [1000, 'thud'], [1230, 'good']],
};
