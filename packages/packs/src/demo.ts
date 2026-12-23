// A demo rip replays a card somebody really pulled from the pack, chosen evenly from its recent history. It is NOT drawn
// from the supplier's stock list: that list is sorted by value, so its first page would hand out unrealistically good cards.
import type { Card, Pack, Pull } from './types.js';

export function drawPull(history: readonly Pull[], random: () => number = secureRandom): Pull {
  if (!history.length) throw new Error('No past pulls are available for this pack yet.');
  return history[Math.min(history.length - 1, Math.floor(random() * history.length))]!;
}
/** Several packs at once. Every card exists only once, so the same past pull is never handed out twice in one go. */
export function drawPulls(history: readonly Pull[], count: number, random: () => number = secureRandom): Pull[] {
  if (history.length < count) throw new Error(history.length ? `Only ${history.length} past pulls are available for this pack.` : 'No past pulls are available for this pack yet.');
  const left = [...history];
  return Array.from({ length: count }, () => { const card = drawPull(left, random); left.splice(left.indexOf(card), 1); return card; });
}
function secureRandom(): number { return crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32; }
/** What the supplier would pay for the card straight away, rounded down to the cent. */
export const sellBack = (value: number, percent: number) => Math.floor(value * percent + 1e-6) / 100;
/** What a card pays when nobody wrote down which pack it came from: the lowest rate among the packs it can come out of. */
export function buybackFor(card: Pick<Card, 'value' | 'tier'>, packs: readonly Pack[]): number {
  const fits = packs.filter(p => card.value >= p.ranges[card.tier].from && card.value < p.ranges[card.tier].to), from = fits.length ? fits : packs;
  return from.length ? Math.min(...from.map(p => p.buyback)) : 85;
}
/** Average share of the pack price that comes back when every card is sold straight away. */
export const averageReturn = (average: number | null, price: number, percent: number) => average === null ? null : average / price * percent;
