import { describe, expect, it } from 'vitest';
import { nodeSqlite } from '../../agent-wallet/src/node-sqlite.js';
import { cents, face, newSeed } from '../../battles/src/engine.js';
import type { Pack, Pull, Tier } from '../../packs/src/types.js';
import { botNumber, cardsFor, cardsOf, check, ENTRY, LEAD_MS, MAX_PLAYERS, nameOf, PILE, placeOf, play, readRoomLink, roomFor, roomUrl, ROOM_API, ROUND_MS, roundsFor, seal, toPile, winnerOf, type Message, type Proof, type Room } from '../src/rules.js';
import { createRooms, KEEP_MS, PAUSE_MS, WAIT_MS } from '../src/service.js';
import { clean, tidy, WHY } from '../src/words.js';

const tiers: Tier[] = ['common', 'uncommon', 'rare', 'epic'];
const history = (code: string, n = 200, value = (i: number) => 20 + i): Pull[] => Array.from({ length: n }, (_, i) => ({ id: `${code}-${i}`, name: `Card ${i}`, grade: 'PSA 9', value: value(i), tier: tiers[i % 4]!, front: `front-${code}-${i}`, back: 'back', at: '2026-12-20T00:00:00Z', wallet: 'abc' }));
const pack = (code: string, price: number, open = true): Pack => ({ code, category: 'Pokémon', edition: `$${price}`, price, buyback: 90, average: price, open, odds: { common: 0.8, uncommon: 0.15, rare: 0.04, epic: 0.01 }, stock: { common: 9, uncommon: 9, rare: 9, epic: 9 }, ranges: { common: { from: 1, to: 2 }, uncommon: { from: 2, to: 3 }, rare: { from: 3, to: 4 }, epic: { from: 4, to: 5 } } });
const PACKS = [pack('p_25', 25), pack('p_shut', 100, false), pack('p_few', 250), pack('p_none', 500)], pulls: Record<string, Pull[]> = { p_25: history('p_25'), p_few: history('p_few', 9), p_none: [] };

describe('the rules', () => {
  const deck = toPile(pulls.p_25!), room = (n: number) => Array.from({ length: n }, (_, i) => ({ n: i + 1, seed: newSeed() }));
  it('keeps the better half until one is left, and never deals a card twice', async () => {
    for (const n of [2, 3, 5, 8, 33, 64]) {
      const players = room(n), rounds = await play(newSeed(), players, deck), all = rounds.flatMap(r => r.cards.map(c => c.id));
      expect(rounds).toHaveLength(roundsFor(n)); expect(all).toHaveLength(cardsFor(n)); expect(new Set(all).size).toBe(all.length);
      rounds.forEach((r, i) => {
        if (r.win) { expect(i).toBe(rounds.length - 1); expect(new Set(r.order)).toEqual(new Set([winnerOf(rounds)])); expect(r.cards.length).toBeGreaterThanOrEqual(2); return; }
        expect(r.keep).toBe(Math.floor(r.order.length / 2)); expect(new Set(r.order).size).toBe(r.order.length);
        expect(r.cards.map(c => c.value)).toEqual([...r.cards].map(c => c.value).sort((a, b) => b - a));
        if (!rounds[i + 1]!.win) expect([...rounds[i + 1]!.order].sort((a, b) => a - b)).toEqual(r.order.slice(0, r.keep).sort((a, b) => a - b));
      });
      expect(placeOf(rounds, winnerOf(rounds))).toBe(1);
      expect(players.map(p => placeOf(rounds, p.n)).sort((a, b) => a - b)).toEqual(players.map((_, i) => i + 1)); // every place once
      expect(cardsOf(rounds, winnerOf(rounds))).toHaveLength(rounds.length - 1 + rounds.at(-1)!.cards.length); expect(players.reduce((sum, p) => sum + cardsOf(rounds, p.n).length, 0)).toBe(n * ENTRY);
    }
  });
  it('opens exactly the packs everybody entered with, whatever the size of the room', async () => { for (let n = 2; n <= 64; n++) { const rounds = await play(newSeed(), room(n), deck), last = rounds.at(-1)!; expect(rounds.flatMap(r => r.cards)).toHaveLength(n * ENTRY); expect(last.cards.length).toBeGreaterThanOrEqual(2); expect(last.cards.length).toBeLessThanOrEqual(7); if (Number.isInteger(Math.log2(n))) expect(last.cards).toHaveLength(2); } });
  it('puts the higher total first when two cards are worth the same, and draws after that', async () => {
    const same = toPile(history('same', 200, i => i % 3 ? 20 : 50)); let checked = 0;
    for (let game = 0; game < 12; game++) {
      const rounds = await play(newSeed(), room(16), same), total = new Map<number, number>();
      for (const r of rounds) { if (r.win) continue; r.order.forEach((n, i) => total.set(n, (total.get(n) ?? 0) + cents(r.cards[i]!.value))); r.order.forEach((n, i) => { const next = r.order[i + 1]; if (next && r.cards[i]!.value === r.cards[i + 1]!.value) { checked++; expect(total.get(n)!).toBeGreaterThanOrEqual(total.get(next)!); } }); }
    }
    expect(checked).toBeGreaterThan(50); const first = new Set<number>(); for (let i = 0; i < 40; i++) first.add((await play(newSeed(), room(4), toPile(history('flat', 200, () => 20))))[0]!.order[0]!); expect(first.size).toBe(4);
  });
  it('gives every seat the same chance', async () => {
    const won = [0, 0, 0, 0]; for (let i = 0; i < 1200; i++) won[winnerOf(await play(newSeed(), room(4), deck)) - 1]!++; for (const w of won) expect(Math.abs(w - 300)).toBeLessThan(75); // five standard deviations
  });
  it('knows how large a room its cards are enough for', () => { expect(MAX_PLAYERS).toBe(32); expect(roomFor(200)).toBe(32); expect(roomFor(64)).toBe(32); expect(roomFor(63)).toBe(31); expect(cardsFor(roomFor(9))).toBeLessThanOrEqual(9); expect(roomFor(0)).toBe(0); expect(toPile(pulls.p_25!)).toHaveLength(PILE); expect(PILE).toBeGreaterThanOrEqual(cardsFor(MAX_PLAYERS)); });
  it('can be checked by anybody, and a changed card, number or bot is noticed', async () => {
    const secret = newSeed(), pack = face(PACKS[0]!), players = [...room(5).map(p => ({ ...p, bot: false })), { n: 6, bot: true, seed: await botNumber(secret, 6) }], rounds = await play(secret, players, deck), promise = await seal(secret, pack, deck), proof: Proof = { secret, players, deck };
    expect(await check({ promise, pack, rounds }, proof)).toBe(true);
    expect(await check({ promise, pack, rounds }, { ...proof, deck: [{ ...deck[0]!, value: 9999 }, ...deck.slice(1)] })).toBe(false);
    expect(await check({ promise, pack, rounds }, { ...proof, players: players.map((p, i) => i ? p : { ...p, seed: newSeed() }) })).toBe(false);
    expect(await check({ promise, pack, rounds }, { ...proof, players: players.map(p => p.bot ? { ...p, seed: newSeed() } : p) })).toBe(false);
    expect(await check({ promise, pack, rounds: [{ ...rounds[0]!, order: [...rounds[0]!.order].reverse() }, ...rounds.slice(1)] }, proof)).toBe(false);
  });
  it('gives everybody in a room their own name', () => { for (const id of ['abcdefghijkl', 'Zz9_-xYq12Lm']) expect(new Set(Array.from({ length: 756 }, (_, i) => nameOf(id, i + 1))).size).toBe(756); expect(nameOf('abcdefghijkl', 757)).toMatch(/ 2$/); });
  it('reads its own links only', () => { expect(readRoomLink(new URL(roomUrl('abcdefghijkl', 'https://x.io/')).hash)).toBe('abcdefghijkl'); for (const bad of ['', '#rumble=', '#rumble=abc', '#rumble=abcdefghijkl<', '#battle=abcdefghijkl']) expect(readRoomLink(bad)).toBeNull(); });
});

type View = { room: Room; chat: Message[]; gone: number[]; key?: string; error?: string };
async function desk() {
  let time = 1_800_000_000_000; const db = await nodeSqlite(), site = 'https://beta.error402.io';
  const packs = async (request: Request) => { const url = new URL(request.url); return Response.json({ data: url.pathname.endsWith('/list') ? PACKS : pulls[url.searchParams.get('pack')!] ?? [] }); };
  const make = () => createRooms({ open: () => db, packs, now: () => time }), api = make();
  const call = async (key: string, body?: object, query = '', origin = site, at = api) => { const r = (await at(new Request(`${site}${ROOM_API}${query}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { origin, ...(key ? { authorization: `Bearer ${key}` } : {}) } })))!; return { status: r.status, ...(await r.json() as View) }; };
  const open = async (extra: object = {}) => { const made = await call('', { do: 'make', pack: 'p_25', seed: newSeed(), ...extra }); return { id: made.room?.id, host: made.key!, made }; };
  const join = (id: string, key = '') => call(key, { do: 'join', id, seed: newSeed() }), see = (id: string, key = '', query = '') => call(key, undefined, `?id=${id}${query}`);
  return { db, call, open, join, see, make, api, pass: (ms: number) => { time += ms; }, get time() { return time; } };
}

describe('the server', () => {
  it('seats a whole room that arrives in the same second, and lets the others watch', async () => {
    const d = await desk(), { id, host } = await d.open(), other = d.make(); // half of them reach another copy of the server
    const came = await Promise.all(Array.from({ length: 90 }, (_, i) => d.call('', { do: 'join', id, seed: newSeed() }, '', undefined, i % 2 ? other : undefined)));
    expect(came.every(c => c.status === 200)).toBe(true); expect(new Set(came.map(c => c.room.me!.n)).size).toBe(90); expect(came.filter(c => c.room.me!.plays)).toHaveLength(MAX_PLAYERS - 1);
    d.pass(1000); const v = (await d.see(id, host)).room; expect(v.players).toHaveLength(MAX_PLAYERS); expect(v.watching).toBe(91 - MAX_PLAYERS); expect(v).toMatchObject({ private: false, asks: [] }); expect(v.me).toEqual({ n: 1, plays: true, muted: false, door: 'in' });
  });
  it('plays from start to finish by the clock and never tells what comes next', async () => {
    const d = await desk(), { id, host } = await d.open(), guest = (await d.join(id)).key!; await d.call(host, { do: 'bots', id, to: 16 });
    const go = await d.call(host, { do: 'start', id }); expect(go.room).toMatchObject({ state: 'running', length: 5, startsAt: d.time + LEAD_MS }); expect(go.room.players).toHaveLength(16); expect(go.room.bots).toHaveLength(14); expect(go.room.rounds).toHaveLength(0);
    expect((await d.see(id, guest, '&proof=1')).status).toBe(409); expect(JSON.stringify(go)).not.toMatch(/secret|seed/);
    d.pass(LEAD_MS); expect((await d.see(id, guest)).room.rounds).toHaveLength(1);
    d.pass(ROUND_MS); const two = await d.see(id, guest, '&game=1&rounds=1'); expect(two.room).toMatchObject({ from: 1 }); expect(two.room.rounds).toHaveLength(1); expect(two.room.rounds[0]!.order).toHaveLength(8);
    d.pass(ROUND_MS * 4); const over = (await d.see(id, guest)).room; expect(over.state).toBe('over'); expect(over.rounds).toHaveLength(5); expect(placeOf(over.rounds, over.me!.n)).toBeGreaterThan(0);
    const proof = await d.see(id, '', '&proof=1') as unknown as Proof; expect(await check(over, proof)).toBe(true);
  });
  it('lets only the host run the room', async () => {
    const d = await desk(), { id, host } = await d.open(), guest = (await d.join(id)).key!;
    for (const body of [{ do: 'start' }, { do: 'bots', to: 8 }, { do: 'close' }, { do: 'again' }, { do: 'hide', n: 1 }, { do: 'mute', who: 1 }, { do: 'let', who: 'all' }, { do: 'remove', who: 1 }]) for (const key of [guest, '', 'x'.repeat(43)]) expect((await d.call(key, { ...body, id })).status).toBe(403);
    expect((await d.call(host, { do: 'start', id })).status).toBe(200); expect((await d.call(host, { do: 'start', id })).status).toBe(409);
    for (const body of [{ do: 'bots', to: 8 }, { do: 'watch' }, { do: 'play', seed: newSeed() }]) expect((await d.call(host, { ...body, id })).status).toBe(409);
    const late = await d.join(id); expect(late.room.me!.plays).toBe(false); expect(late.room.players).toHaveLength(2);
  });
  it('starts once, even when the button is pressed twice, and nobody slips in while it deals', async () => {
    const d = await desk(), { id, host } = await d.open(); await d.join(id);
    const all = await Promise.all([d.call(host, { do: 'start', id }), d.join(id), d.call(host, { do: 'start', id }), d.join(id)]); expect(all.filter((r, i) => i % 2 === 0 && r.status === 200)).toHaveLength(1);
    d.pass(LEAD_MS); const v = (await d.see(id, host)).room; expect([...v.rounds[0]!.order].sort()).toEqual([...v.players].sort());
  });
  it('needs two, and lets a host only watch', async () => {
    const d = await desk(), { id, host, made } = await d.open({ plays: false }); expect(made.room).toMatchObject({ players: [], watching: 1, me: { n: 1, plays: false } });
    await d.join(id); expect((await d.call(host, { do: 'start', id })).status).toBe(409); await d.call(host, { do: 'play', id, seed: newSeed() }); expect((await d.call(host, { do: 'watch', id })).room.players).toEqual([2]);
    await d.call(host, { do: 'play', id, seed: newSeed() }); expect((await d.call(host, { do: 'start', id })).room.players).toEqual([1, 2]);
  });
  it('plays again in the same room with new numbers, and only with those who are still there', async () => {
    const d = await desk(), { id, host } = await d.open(), a = (await d.join(id)).key!; await d.join(id); await d.call(host, { do: 'bots', id, to: 8 }); await d.call(host, { do: 'start', id }); expect((await d.call(host, { do: 'again', id })).status).toBe(409);
    d.pass(LEAD_MS + ROUND_MS * 4); const first = (await d.see(id, host)).room, next = (await d.call(host, { do: 'again', id })).room;
    expect(next).toMatchObject({ game: 2, state: 'waiting', players: [], bots: [] }); expect(next.promise).not.toBe(first.promise);
    for (const key of [host, a]) await d.call(key, { do: 'play', id, seed: newSeed() }); const go = await d.call(host, { do: 'start', id }); expect(go.room.players).toEqual([1, 2]);
    d.pass(LEAD_MS); expect((await d.see(id, a, '&game=1&rounds=3')).room).toMatchObject({ from: 0, game: 2 }); d.pass(ROUND_MS * 2); const over = (await d.see(id, a)).room; expect(over.state).toBe('over'); expect(await check(over, await d.see(id, '', '&proof=1') as unknown as Proof)).toBe(true);
  });
  it('passes the chat along, one message at a time, and only what is new', async () => {
    const d = await desk(), { id, host } = await d.open(), guest = (await d.join(id)).key!; expect((await d.call(guest, { do: 'say', id, text: '  gm\n everyone ' })).chat).toEqual([{ n: 1, who: 2, text: 'gm everyone' }]);
    expect((await d.call(guest, { do: 'say', id, text: 'again' })).status).toBe(429); await d.call(host, { do: 'say', id, text: 'welcome' }); d.pass(PAUSE_MS); await d.call(guest, { do: 'say', id, text: 'nice shit' });
    d.pass(1000); expect((await d.see(id, host, '&chat=1')).chat).toEqual([{ n: 2, who: 1, text: 'welcome' }, { n: 3, who: 2, text: 'nice •••' }]);
    expect((await d.call('', { do: 'say', id, text: 'hi' })).status).toBe(403);
    const crowd = await Promise.all(Array.from({ length: 40 }, () => d.join(id))); await Promise.all(crowd.map((c, i) => d.call(c.key!, { do: 'say', id, text: `hello ${i}` }))); d.pass(1000); expect((await d.see(id)).chat.map(m => m.n)).toEqual(Array.from({ length: 43 }, (_, i) => i + 1));
  });
  it('lets the host take a message down and mute somebody', async () => {
    const d = await desk(), { id, host } = await d.open(), guest = (await d.join(id)).key!; await d.call(guest, { do: 'say', id, text: 'one' }); d.pass(PAUSE_MS); await d.call(guest, { do: 'say', id, text: 'two' });
    const hid = await d.call(host, { do: 'hide', id, n: 1 }); expect(hid.chat.map(m => m.text)).toEqual(['two']); expect(hid.gone).toEqual([1]);
    expect((await d.call(host, { do: 'mute', id, who: 2 })).chat).toEqual([]); d.pass(PAUSE_MS); expect(await d.call(guest, { do: 'say', id, text: 'three' })).toMatchObject({ status: 403, error: 'The host has muted you.' }); expect((await d.call(host, { do: 'mute', id, who: 1 })).status).toBe(400);
  });
  it('keeps people of a private room at the door until the host lets them in', async () => {
    const d = await desk(), { id, host, made } = await d.open({ private: true }); expect(made.room).toMatchObject({ private: true, players: [1], me: { door: 'in' } });
    const came: Awaited<ReturnType<typeof d.join>>[] = []; for (let i = 0; i < 4; i++) came.push(await d.join(id)); const [a, b, c, e] = came.map(x => x.key!) as [string, string, string, string];
    expect(came[0]!.room.me).toEqual({ n: 2, plays: false, muted: false, door: 'asks' }); expect(came[3]!.room).toMatchObject({ players: [1], asks: [], watching: 0 }); // who else is at the door is the host's business
    expect((await d.call(host, { do: 'start', id })).status).toBe(409); d.pass(1000); expect((await d.see(id, host)).room.asks).toEqual([2, 3, 4, 5]);
    expect((await d.call(host, { do: 'let', id, who: 2 })).room).toMatchObject({ players: [1, 2], asks: [3, 4, 5] }); expect((await d.see(id, a)).room.me).toMatchObject({ plays: true, door: 'in' });
    // Asking again does not open the door, and whoever only wants to watch no longer stands there.
    expect((await d.call(b, { do: 'play', id, seed: newSeed() })).room.me).toMatchObject({ plays: false, door: 'asks' }); expect((await d.call(c, { do: 'watch', id })).room.me).toMatchObject({ door: 'watches' }); expect((await d.see(id, c)).room.watching).toBe(1);
    expect((await d.call(host, { do: 'remove', id, who: 5 })).room.asks).toEqual([3]); expect(await d.call(e, { do: 'play', id, seed: newSeed() })).toMatchObject({ status: 403 }); expect((await d.call(e, { do: 'say', id, text: 'ok' })).status).toBe(200);
    expect((await d.call(c, { do: 'play', id, seed: newSeed() })).room.me).toMatchObject({ door: 'asks' }); expect((await d.call(host, { do: 'let', id, who: 'all' })).room).toMatchObject({ players: [1, 2, 3, 4], asks: [] });
    const go = await d.call(host, { do: 'start', id }); expect(go.room.players).toEqual([1, 2, 3, 4]); d.pass(LEAD_MS + ROUND_MS * go.room.length); const over = (await d.see(id, a)).room; expect(await check(over, await d.see(id, '', '&proof=1') as unknown as Proof)).toBe(true);
  });
  it('fills the seats from the door, and no more than there are', async () => {
    const d = await desk(), { id, host } = await d.open({ private: true }); await Promise.all(Array.from({ length: MAX_PLAYERS + 5 }, () => d.join(id)));
    const all = (await d.call(host, { do: 'let', id, who: 'all' })).room; expect(all.players).toHaveLength(MAX_PLAYERS); expect(all.asks).toHaveLength(6); expect(await d.call(host, { do: 'let', id, who: all.asks[0] })).toMatchObject({ status: 409, error: 'Every seat is taken.' });
    expect((await d.call(host, { do: 'start', id })).room.players).toHaveLength(MAX_PLAYERS);
  });
  it('keeps the door through a game and into the next one', async () => {
    const d = await desk(), { id, host } = await d.open({ private: true }), a = (await d.join(id)).key!, b = (await d.join(id)).key!; await d.call(host, { do: 'let', id, who: 2 }); await d.call(host, { do: 'start', id });
    const late = (await d.join(id)).key!; expect((await d.call(host, { do: 'let', id, who: 4 })).room).toMatchObject({ players: [1, 2], asks: [3] }); expect((await d.see(id, late)).room.me).toMatchObject({ plays: false, door: 'in' });
    d.pass(LEAD_MS + ROUND_MS * 2); expect((await d.call(host, { do: 'again', id })).room).toMatchObject({ game: 2, private: true, players: [], asks: [3] });
    // Let in before their page has brought a new number: they are in, but nobody sits down with an old or an empty one.
    expect((await d.call(host, { do: 'let', id, who: 3 })).room).toMatchObject({ players: [], asks: [] }); for (const key of [host, a, b, late]) await d.call(key, { do: 'play', id, seed: newSeed() }); d.pass(1000); expect((await d.see(id, host)).room.players).toEqual([1, 2, 3, 4]);
    expect((await d.call(host, { do: 'start', id })).status).toBe(200);
  });
  it('lets the host take somebody out, and never out of a game that is running', async () => {
    const d = await desk(), { id, host } = await d.open(), a = (await d.join(id)).key!, b = (await d.join(id)).key!; await d.call(host, { do: 'bots', id, to: 8 }); await d.call(a, { do: 'say', id, text: 'hello' });
    expect((await d.call(host, { do: 'remove', id, who: 8 })).room).toMatchObject({ players: [1, 2, 3, 4, 5, 6, 7], bots: [4, 5, 6, 7] }); expect((await d.call(host, { do: 'remove', id, who: 1 })).status).toBe(400);
    const without = await d.call(host, { do: 'remove', id, who: 2 }); expect(without.room.players).toEqual([1, 3, 4, 5, 6, 7]); expect(without.chat).toEqual([]); expect((await d.see(id, a)).room.me).toEqual({ n: 2, plays: false, muted: true, door: 'out' });
    for (const body of [{ do: 'play', seed: newSeed() }, { do: 'say', text: 'let me in' }]) { d.pass(PAUSE_MS); expect((await d.call(a, { ...body, id })).status).toBe(403); }
    await d.call(host, { do: 'start', id }); const during = (await d.call(host, { do: 'remove', id, who: 3 })).room; expect(during.players).toContain(3); expect((await d.call(host, { do: 'remove', id, who: 4 })).status).toBe(409);
    d.pass(LEAD_MS + ROUND_MS * during.length); const over = (await d.see(id, b)).room; expect(over.me).toMatchObject({ plays: true, door: 'out' }); expect(cardsOf(over.rounds, 3).length).toBeGreaterThan(0); expect(await check(over, await d.see(id, '', '&proof=1') as unknown as Proof)).toBe(true);
    await d.call(host, { do: 'again', id }); expect((await d.call(b, { do: 'play', id, seed: newSeed() })).status).toBe(403);
  });
  it('says how a game ended only to those who played it, and only once it is over', async () => {
    const d = await desk(), { id, host } = await d.open(), guest = (await d.join(id)).key!; await d.call(host, { do: 'bots', id, to: 8 }); const watcher = (await d.join(id)).key!; await d.call(watcher, { do: 'watch', id }); const go = (await d.call(host, { do: 'start', id })).room;
    expect(await d.api.ended(id, host, 1)).toBeNull(); d.pass(LEAD_MS + ROUND_MS * go.length); const over = (await d.see(id, host)).room;
    for (const [key, n] of [[host, 1], [guest, 2]] as const) { const end = (await d.api.ended(id, key, 1))!; expect(end).toMatchObject({ pack: 'p_25', place: placeOf(over.rounds, n), seats: 8, bots: 6 }); expect(end.cards.map(c => c.id).sort()).toEqual(cardsOf(over.rounds, n).map(c => c.id).sort()); expect(end.cards[0]!.value).toBe(Math.max(...end.cards.map(c => c.value))); }
    for (const [key, game] of [[watcher, 1], ['x'.repeat(43), 1], [undefined, 1], [host, 2], [host, '1']] as const) expect(await d.api.ended(id, key, game)).toBeNull(); expect(await d.api.ended('nope', host, 1)).toBeNull();
    await d.call(host, { do: 'again', id }); expect(await d.api.ended(id, host, 1)).toBeNull();
  });
  it('takes over rooms from before there was a door', async () => {
    const d = await desk(); for (const sql of ['CREATE TABLE rumble_people (room TEXT NOT NULL, n INTEGER NOT NULL, bot INTEGER NOT NULL, plays INTEGER NOT NULL, seed TEXT NOT NULL, key TEXT NOT NULL, said INTEGER NOT NULL, muted INTEGER NOT NULL, PRIMARY KEY (room, n))', "INSERT INTO rumble_people VALUES ('old', 1, 0, 1, '', 'k', 0, 0)"]) await d.db.run(sql, []);
    const { id, host } = await d.open(); await d.join(id); expect(await d.db.first("SELECT door FROM rumble_people WHERE room = 'old'", [])).toEqual({ door: 1 });
    // The next copy of the server finds the column already there.
    expect((await d.call(host, { do: 'start', id }, '', undefined, d.make())).room.players).toEqual([1, 2]);
  });
  it('keeps no hateful message, link or wallet address', async () => {
    const d = await desk(), { id, host } = await d.open(); for (const [text, why] of [['free cards at claim-error402.com', WHY.link], ['send 0x1234567890abcdef1234567890abcdef12345678', WHY.wallet], ['white power', WHY.hate], ['   ', WHY.empty]]) expect(await d.call(host, { do: 'say', id, text })).toMatchObject({ status: 422, error: why });
    d.pass(1000); expect((await d.see(id)).chat).toEqual([]);
  });
  it('makes smaller rooms for packs with few pulls, and none without', async () => {
    const d = await desk(), few = await d.open({ pack: 'p_few' }); expect(few.made.room.most).toBe(roomFor(9)); expect((await d.call(few.host, { do: 'bots', id: few.id, to: 64 })).room.players).toHaveLength(few.made.room.most);
    for (const code of ['p_none', 'p_shut', 'nope']) expect((await d.open({ pack: code })).made.status).toBe(409);
  });
  it('closes rooms nobody starts and deletes old ones with their chat', async () => {
    const d = await desk(), { id, host } = await d.open(); await d.call(host, { do: 'say', id, text: 'hello' }); d.pass(WAIT_MS + 1); expect((await d.see(id)).room.state).toBe('closed'); expect((await d.join(id)).status).toBe(410); expect((await d.call(host, { do: 'start', id })).status).toBe(410);
    d.pass(KEEP_MS); await d.open(); expect((await d.see(id)).status).toBe(404); expect(await d.db.first('SELECT COUNT(*) AS n FROM rumble_chat', [])).toEqual({ n: 0 }); expect(await d.db.first('SELECT COUNT(*) AS n FROM rumble_people', [])).toEqual({ n: 1 });
    const mine = await d.open(); expect((await d.call(mine.host, { do: 'close', id: mine.id })).room.state).toBe('closed');
  });
  it('refuses other websites and unreadable requests', async () => {
    const d = await desk(), { id } = await d.open(); expect((await d.call('', { do: 'join', id, seed: newSeed() }, '', 'https://evil.example')).status).toBe(403); expect((await d.call('', { do: 'join', id, seed: 'short' })).status).toBe(400); expect((await d.call('', { do: 'dance', id })).status).toBe(400); expect((await d.call('', { do: 'say', id, text: 'x'.repeat(5000) })).status).toBe(413); expect((await d.see('nope')).status).toBe(404);
    expect(await d.make()(new Request('https://beta.error402.io/api/other'))).toBeNull();
  });
});

describe('the chat filter', () => {
  it('leaves everyday talk and card names alone', () => { for (const text of ['nice pull lads!', 'I live in Scunthorpe', 'cockpit view', 'pass the glass', 'who is still in?', 'raccoon or Zigzagoon', 'Prismatic Evolutions', 'Jaxon Smith-Njigba', 'Terry Cummings', 'Pele rookie card', 'that was insane. me next', 'Montenegro wins', '🔥🔥🔥', '?', 'こんにちは', '太好了', 'привет всем', 'I got a $5,000 card']) expect(clean(text)).toEqual({ text }); });
  it('blanks out swear words in many languages, however they are written', () => { for (const text of ['what the fuck', 'f u c k this', 'sh1t card', 'fuuuuck', 'x\u200bfu\u200bck', 'merde alors', 'scheisse', '他妈的', 'блядь']) expect(clean(text).text).toContain('•••'); expect(clean('what the fuck is that').text).toBe('what the ••• is that'); });
  it('keeps hate out in every disguise', () => { for (const text of ['white power', 'W H I T E  P O W E R', 'wh1te p0wer', 'kill yourself', 'k y s', 'heil hitler', 'h.e.i.l h.i.t.l.e.r', 'kkkkkk']) expect(clean(text).why).toBe(WHY.hate); });
  it('keeps scams out', () => {
    for (const text of ['visit error402-claim.com', 't.me/abc', 'drop at pump dot fun', 'claim . xyz now', 'https://x.y']) expect(clean(text).why).toBe(WHY.link); expect(clean('So11111111111111111111111111111111111111112').why).toBe(WHY.wallet);
    expect(clean('abandon ability able about above absent absorb abstract absurd abuse access accident').why).toBe(WHY.phrase);
  });
  it('makes one tidy line of anything', () => { expect(tidy('a\n\n b\u202e\u0000c')).toBe('a b c'); expect([...tidy('😀'.repeat(400))]).toHaveLength(140); expect(tidy(`e${'\u0301'.repeat(40)}`).length).toBeLessThan(5); });
});
