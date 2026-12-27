// The rules of Rumble. A whole room opens the same pack at the same second. The better half stays in, everybody else
// is out, and it goes on until one is left. Everyone keeps every card they opened.
//
// Everybody enters with the same two packs, and that pays for the whole thing to the last one: the rounds of a room of 32
// open 62 packs, and the two that are left belong to the winner. It works out like that for every size, so there is never
// money over that would have to be split, and nobody ever owes a pack.
// Pure and shared: the server deals, the pages show it, and anybody can deal a finished one again to check it.
//
// It is fair in the same way as a battle: a secret number and the exact cards are sealed before anyone joins, every player
// adds a random number of their own, and the cards follow from all of these together.
import { cents, commit, SEED, type BattleCard, type BattlePack } from '../../battles/src/engine.js';
import type { Pull } from '../../packs/src/types.js';

/** What the mode is called everywhere on the site. */
export const MODE = 'Rumble';
export const ROOM_API = '/api/rumble';
export const MIN_PLAYERS = 2, MAX_PLAYERS = 32;
/** Packs each player enters with. */
export const ENTRY = 2;
/** Bots can fill a room up to one of these. */
export const FILL = [8, 16, 32] as const;
/** Cards in a sealed deck: twice as many as a full room opens, so no two games are the same. */
export const PILE = 128;
export const MAX_TEXT = 140;
/** From the start button to the first pack: time for every page to hear of it, load its pictures and count three, two, one. */
export const LEAD_MS = 7_000;
/** Every round takes the same time on every screen. `RANK_MS` into it all cards lie open and the room is cut in half. */
export const ROUND_MS = 13_000, RANK_MS = 8_600;
/** How long before its start a round is handed out, so that its pictures are there in time. */
export const EARLY_MS = 5_000;

/** `order`: the players of this round, best first, each with the card at the same place. The first `keep` stay in.
 *  `win`: the last round. The winner opens all the packs that are left, so their number stands next to every card. */
export type Round = { order: number[]; cards: BattleCard[]; keep: number; win?: true };
export type Player = { n: number; seed: string };
/** `in` may play. `asks` waits for the host of a private room. `watches` has not asked. `out`: the host does not want them in the game; they can still watch. */
export type Door = 'in' | 'asks' | 'watches' | 'out';
export type Message = { n: number; who: number; text: string };
export type Room = {
  id: string; game: number; pack: BattlePack; most: number; promise: string;
  /** `starting`: the seats are fixed and the cards are being dealt. */
  state: 'waiting' | 'starting' | 'running' | 'over' | 'closed';
  /** People are numbers here; `nameOf` turns one into a name. Number 1 made the room. */
  players: number[]; bots: number[]; watching: number;
  /** A private room: the host lets everybody in one by one. `asks` are the people at the door, and only the host gets to see them. */
  private: boolean; asks: number[];
  me: { n: number; plays: boolean; muted: boolean; door: Door } | null;
  /** Times by the server's clock. */
  startsAt: number; now: number; closesAt: number;
  /** How many rounds there will be, and the ones handed out so far, from `from` on. */
  length: number; from: number; rounds: Round[];
  /** When to ask again, in ms. A full room asks less often. */
  every: number;
};
export type Proof = { secret: string; players: (Player & { bot: boolean })[]; deck: BattleCard[] };

const half = (n: number) => Math.floor(n / 2);
/** How many packs a room of this size opens from start to finish: exactly what everybody entered with. */
export const cardsFor = (players: number) => players * ENTRY;
/** In how many rounds, the winner's own one included. */
export const roundsFor = (players: number) => { let rounds = 1; for (let n = players; n > 1; n = half(n)) rounds++; return rounds; };
/** The largest room these cards are enough for, as every card exists once. */
export const roomFor = (cards: number) => Math.min(MAX_PLAYERS, Math.floor(cards / ENTRY));
export const toPile = (history: readonly Pull[]): BattleCard[] => {
  const seen = new Set<string>();
  return history.filter(p => !seen.has(p.id) && seen.add(p.id)).slice(0, PILE).map(({ id, name, grade, value, tier, front, back }) => ({ id, name, grade, value, tier, front, back }));
};
export const seal = (secret: string, pack: BattlePack, deck: BattleCard[]) => commit(secret, [pack], { [pack.code]: deck });

const sha = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const hex = (bytes: Uint8Array) => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
/** Numbers from 0 up to 1 that follow from the secret and every player's own number, and from nothing else. */
async function dice(secret: string, seeds: readonly string[]) {
  const base = hex(await sha(`${secret}|${seeds.join('|')}`)); let block = new Uint8Array(0), at = 0, n = 0;
  return async () => { if (at + 6 > block.length) { block = await sha(`${base}|${n++}`); at = 0; } const v = block.slice(at, at += 6).reduce((sum, x) => sum * 256 + x, 0); return v / 2 ** 48; };
}

/** Plays the whole thing. Two cards of the same value: the player with the higher total so far goes first, and after that it is drawn. */
export async function play(secret: string, players: readonly Player[], deck: readonly BattleCard[]): Promise<Round[]> {
  if (![secret, ...players.map(p => p.seed)].every(s => SEED.test(s))) throw new Error('A room needs a full random number from the dealer and from every player.');
  if (players.length < MIN_PLAYERS) throw new Error('A room needs at least two players.');
  if (cardsFor(players.length) > deck.length) throw new Error('There are not enough recent pulls to replay for this many players.');
  const roll = await dice(secret, players.map(p => p.seed)), pile = [...deck], sum = players.map(() => 0), rounds: Round[] = [];
  let left = players.map((_, i) => i); const draw = async () => pile.splice(Math.floor(await roll() * pile.length), 1)[0]!;
  let packs = cardsFor(players.length);
  while (left.length > 1) {
    const got: { i: number; card: BattleCard; luck: number }[] = [];
    for (const i of left) { const card = await draw(); packs--; sum[i]! += cents(card.value); got.push({ i, card, luck: await roll() }); }
    got.sort((a, b) => cents(b.card.value) - cents(a.card.value) || sum[b.i]! - sum[a.i]! || b.luck - a.luck);
    const keep = half(left.length); rounds.push({ order: got.map(g => players[g.i]!.n), cards: got.map(g => g.card), keep });
    left = got.slice(0, keep).map(g => g.i).sort((a, b) => a - b);
  }
  const cards: BattleCard[] = []; while (packs-- > 0) cards.push(await draw()); cards.sort((a, b) => b.value - a.value);
  rounds.push({ order: cards.map(() => players[left[0]!]!.n), cards, keep: 1, win: true });
  return rounds;
}

/** A bot has no browser to pick a number in. Its number follows from the sealed secret, so the dealer cannot choose one that suits. */
export const botNumber = async (secret: string, n: number) => hex((await sha(`${secret}|bot|${n}`)).slice(0, 16));
/** Deals a finished room again from what the server revealed. True only if the seal and every card match. */
export async function check(room: Pick<Room, 'promise' | 'pack' | 'rounds'>, proof: Proof): Promise<boolean> {
  if (await seal(proof.secret, room.pack, proof.deck) !== room.promise) return false;
  for (const p of proof.players) if (p.bot && p.seed !== await botNumber(proof.secret, p.n)) return false;
  const short = (rounds: Round[]) => JSON.stringify(rounds.map(r => [r.order, r.cards.map(c => [c.id, cents(c.value)]), r.keep]));
  return short(await play(proof.secret, proof.players, proof.deck)) === short(room.rounds);
}

export const winnerOf = (rounds: readonly Round[]) => rounds.at(-1)?.order[0] ?? 0;
/** Every card one person opened, in the order they opened them. */
export const cardsOf = (rounds: readonly Round[], n: number): BattleCard[] => rounds.flatMap(r => r.cards.filter((_, i) => r.order[i] === n));
/** Where somebody ended up: 1 for the winner. Whoever goes out in a round is placed by their card of that round. */
export const placeOf = (rounds: readonly Round[], n: number): number => { for (let r = rounds.length - 1; r >= 0; r--) { const at = rounds[r]!.order.indexOf(n); if (at >= 0) return at + 1; } return 0; };

// Nobody types a name. Everyone gets two words, different for each person in a room and always the same for that person.
const FIRST = ['Lucky', 'Swift', 'Golden', 'Silent', 'Wild', 'Cosmic', 'Electric', 'Frozen', 'Blazing', 'Hidden', 'Royal', 'Turbo', 'Solar', 'Lunar', 'Iron', 'Velvet', 'Neon', 'Brave', 'Mighty', 'Shiny', 'Crystal', 'Rapid', 'Stormy', 'Crimson', 'Cobalt', 'Amber', 'Secret', 'Nimble'];
const SECOND = ['Raven', 'Comet', 'Atlas', 'Nova', 'Onyx', 'Falcon', 'Echo', 'Vega', 'Lynx', 'Orion', 'Panda', 'Tiger', 'Otter', 'Wolf', 'Dragon', 'Phoenix', 'Rocket', 'Fox', 'Koala', 'Viper', 'Shark', 'Eagle', 'Mango', 'Pixel', 'Badger', 'Lion', 'Meteor'];
export function nameOf(room: string, n: number): string {
  const all = FIRST.length * SECOND.length; let start = 7; for (const c of room) start = (start * 31 + c.charCodeAt(0)) % all;
  // 275 shares no factor with 756, so the first 756 people all get a different name.
  const at = (start + n * 275) % all, lap = Math.floor((n - 1) / all); return `${FIRST[at % FIRST.length]} ${SECOND[Math.floor(at / FIRST.length)]}${lap ? ` ${lap + 1}` : ''}`;
}

/** `#rumble=<id>` in the address opens a room. */
export const ROOM_ID = /^[A-Za-z0-9_-]{12}$/;
const LINK = '#rumble=';
export const roomUrl = (id: string, site: string) => `${site}${LINK}${id}`;
export function readRoomLink(hash: string): string | null { const id = hash.startsWith(LINK) ? hash.slice(LINK.length) : ''; return ROOM_ID.test(id) ? id : null; }
