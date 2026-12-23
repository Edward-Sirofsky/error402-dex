// The rules of a pack battle. Everyone opens the same packs, one per round; the highest total value takes every card.
// Pure and shared: a battle against bots is dealt in the browser, a private one on the server, and anybody can deal a
// finished one again to see that nothing was changed.
//
// How it stays fair: before anyone joins, the dealer fixes a secret number and the exact cards in play, and publishes a
// fingerprint of both. Each player then adds a random number of their own. The cards follow from all of these together,
// so the dealer cannot know the result when it commits, and cannot change its mind afterwards.
import type { Pack, Pull } from '../../packs/src/types.js';

export const MAX_ROUNDS = 10, MIN_SEATS = 2, MAX_SEATS = 4;
/** Recent pulls per pack that take part. Enough for the largest battle, small enough to send along for checking. */
export const DECK_SIZE = 120;
export type BattlePack = Pick<Pack, 'code' | 'category' | 'edition' | 'price' | 'buyback'>;
/** `back` is missing in battles from before it was dealt along. */
export type BattleCard = Pick<Pull, 'id' | 'name' | 'grade' | 'value' | 'tier' | 'front'> & { back?: string | null };
export type Decks = Record<string, BattleCard[]>;
export type Deal = {
  /** One list per round, one card per seat. */
  cards: BattleCard[][];
  /** Whole cents per seat. */
  totals: number[];
  winner: number;
  /** Seats that shared the highest total. More than one means the winner was drawn among them. */
  tied: number[];
};
export type SeatView = { name: string; bot: boolean; host: boolean; you: boolean };
export type Battle = {
  /** Null for a battle against bots, which never leaves the browser. */
  id: string | null;
  state: 'waiting' | 'dealt' | 'closed';
  size: number; rounds: BattlePack[]; seats: SeatView[]; promise: string;
  /** Times by the dealer's clock; `now` lets a page with a wrong clock work out the difference. */
  closesAt: number; startsAt: number; now: number;
  deal?: Deal; secret?: string; seeds?: string[];
  /** The rematch, once somebody asked for one. */
  next?: string;
};

export const BOTS = ['Cobalt', 'Ember', 'Flint'] as const;
/** Nobody has to type a name: everyone gets one of these, only to tell the players apart. */
export const NAMES = ['Raven', 'Comet', 'Atlas', 'Nova', 'Onyx', 'Jade', 'Echo', 'Vega', 'Lynx', 'Orion', 'Juno', 'Blaze'] as const;
export const cents = (value: number) => Math.round(value * 100);
export const SEED = /^[0-9a-f]{32}$/;
const hex = (bytes: Uint8Array) => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
export const newSeed = () => hex(crypto.getRandomValues(new Uint8Array(16)));
const sha = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));

export const face = ({ code, category, edition, price, buyback }: BattlePack): BattlePack => ({ code, category, edition, price, buyback });
export const toDeck = (history: readonly Pull[]): BattleCard[] => {
  const seen = new Set<string>();
  return history.filter(p => !seen.has(p.id) && seen.add(p.id)).slice(0, DECK_SIZE).map(({ id, name, grade, value, tier, front, back }) => ({ id, name, grade, value, tier, front, back }));
};
/** What one player pays to take part, in cents. The same for every seat. */
export const entry = (rounds: readonly BattlePack[]) => rounds.reduce((sum, p) => sum + cents(p.price), 0);

/** The fingerprint that is published before anyone joins. */
export async function commit(secret: string, rounds: readonly BattlePack[], decks: Decks): Promise<string> {
  const cards = Object.keys(decks).sort().map(code => [code, decks[code]!.map(c => [c.id, cents(c.value)])]);
  return hex(await sha(JSON.stringify([secret, rounds.map(r => r.code), cards])));
}

/** A bot has no browser to pick a number in. Its number follows from the sealed secret, so the dealer cannot choose one that suits. */
export const botSeed = async (secret: string, seat: number) => hex((await sha(`${secret}|bot|${seat}`)).slice(0, 16));

/** Numbers from 0 up to 1 that follow from the secret and every player's own number, and from nothing else. */
function dice(secret: string, seeds: readonly string[]) {
  let n = 0;
  return async () => { const b = await sha(`${secret}|${seeds.join('|')}|${n++}`); return b.slice(0, 6).reduce((sum, x) => sum * 256 + x, 0) / 2 ** 48; };
}

export async function deal(secret: string, seeds: readonly string[], rounds: readonly BattlePack[], decks: Decks): Promise<Deal> {
  if (![secret, ...seeds].every(s => SEED.test(s))) throw new Error('A battle needs a full random number from the dealer and from every player.');
  const roll = dice(secret, seeds), left = new Map(Object.entries(decks).map(([code, cards]) => [code, [...cards]]));
  const cards: BattleCard[][] = [];
  for (const round of rounds) {
    const deck = left.get(round.code), row: BattleCard[] = [];
    for (let seat = 0; seat < seeds.length; seat++) {
      if (!deck?.length) throw new Error('There are not enough recent pulls to replay for this battle.');
      row.push(deck.splice(Math.floor(await roll() * deck.length), 1)[0]!); // every card exists once
    }
    cards.push(row);
  }
  const totals = seeds.map((_, seat) => cards.reduce((sum, row) => sum + cents(row[seat]!.value), 0)), best = Math.max(...totals);
  const tied = totals.flatMap((t, seat) => t === best ? [seat] : []);
  return { cards, totals, tied, winner: tied.length > 1 ? tied[Math.floor(await roll() * tied.length)]! : tied[0]! };
}

/** Deals a finished battle again from what the dealer revealed. True only if the promise and every card match. */
export async function check(battle: Battle, decks: Decks): Promise<boolean> {
  if (!battle.deal || !battle.secret || !battle.seeds) return false;
  if (await commit(battle.secret, battle.rounds, decks) !== battle.promise) return false;
  for (const [i, s] of battle.seats.entries()) if (s.bot && battle.seeds[i] !== await botSeed(battle.secret, i)) return false;
  const again = await deal(battle.secret, battle.seeds, battle.rounds, decks);
  return again.winner === battle.deal.winner && JSON.stringify(again.cards.map(r => r.map(c => [c.id, cents(c.value)]))) === JSON.stringify(battle.deal.cards.map(r => r.map(c => [c.id, cents(c.value)])));
}
/** Every card on the table, the most valuable first. */
export const pot = (d: Deal): BattleCard[] => d.cards.flat().sort((a, b) => b.value - a.value);

/** A battle against bots, dealt on the spot. */
export async function botBattle(name: string, size: number, rounds: BattlePack[], decks: Decks): Promise<{ battle: Battle; decks: Decks }> {
  const secret = newSeed(), seeds = await Promise.all(Array.from({ length: size }, (_, i) => i ? botSeed(secret, i) : newSeed())), promise = await commit(secret, rounds, decks), now = Date.now();
  const seats: SeatView[] = seeds.map((_, i) => ({ name: i ? BOTS[i - 1]! : name, bot: i > 0, host: i === 0, you: i === 0 }));
  return { battle: { id: null, state: 'dealt', size, rounds, seats, promise, closesAt: now, startsAt: now, now, deal: await deal(secret, seeds, rounds, decks), secret, seeds }, decks };
}

/** `#battle=<id>` in the address opens a private battle. */
export const BATTLE_ID = /^[A-Za-z0-9_-]{16}$/;
export const battleUrl = (id: string, site: string) => `${site}#battle=${id}`;
export function readBattleLink(hash: string): string | null { const id = hash.startsWith('#battle=') ? hash.slice(8) : ''; return BATTLE_ID.test(id) ? id : null; }
