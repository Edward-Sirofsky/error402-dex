import { describe, expect, it } from 'vitest';
import { nodeSqlite } from '../../agent-wallet/src/node-sqlite.js';
import type { Pack, Pull, Tier } from '../../packs/src/types.js';
import { battleUrl, botBattle, cents, check, commit, deal, entry, face, newSeed, pot, readBattleLink, toDeck, type Battle, type Decks, BOTS, NAMES } from '../src/engine.js';
import { createBattles, LEAD_MS, WAIT_MS } from '../src/service.js';

const tiers: Tier[] = ['common', 'uncommon', 'rare', 'epic'];
const history = (code: string, n = 200, value = (i: number) => 20 + i): Pull[] => Array.from({ length: n }, (_, i) => ({ id: `${code}-${i}`, name: `Card ${i}`, grade: 'PSA 9', value: value(i), tier: tiers[i % 4]!, front: `front-${code}-${i}`, back: 'back', at: '2026-12-22T00:00:00Z', wallet: '9RLs…rkAP' }));
const pack = (code: string, price: number, open = true): Pack => ({ code, category: 'Pokémon', edition: `$${price}`, price, buyback: 90, average: price, open, odds: { common: 0.8, uncommon: 0.15, rare: 0.04, epic: 0.01 }, stock: { common: 9, uncommon: 9, rare: 9, epic: 9 }, ranges: { common: { from: 1, to: 2 }, uncommon: { from: 2, to: 3 }, rare: { from: 3, to: 4 }, epic: { from: 4, to: 5 } } });
const PACKS = [pack('p_25', 25), pack('p_50', 50), pack('p_shut', 100, false)];
const decksOf = (...codes: string[]): Decks => Object.fromEntries(codes.map(c => [c, toDeck(history(c))]));

describe('battle rules', () => {
  const rounds = [face(PACKS[0]!), face(PACKS[1]!), face(PACKS[0]!)], decks = decksOf('p_25', 'p_50');
  it('gives everyone the same packs and the highest total every card', async () => {
    const d = await deal(newSeed(), [newSeed(), newSeed(), newSeed()], rounds, decks);
    expect(d.cards.map(r => r.length)).toEqual([3, 3, 3]);
    d.cards.forEach((row, i) => row.forEach(c => expect(c.id.startsWith(rounds[i]!.code)).toBe(true)));
    expect(d.totals).toEqual([0, 1, 2].map(s => d.cards.reduce((sum, r) => sum + cents(r[s]!.value), 0)));
    expect(d.totals[d.winner]).toBe(Math.max(...d.totals));
    expect(pot(d)).toHaveLength(9); expect(entry(rounds)).toBe(10_000);
  });
  it('deals the real back of a card along, so it looks the same as in a single pack', async () => {
    const d = await deal(newSeed(), [newSeed(), newSeed()], rounds, decks); expect(d.cards.flat().every(c => c.back === 'back')).toBe(true);
  });
  it('never deals the same card twice', async () => {
    const all = Array.from({ length: 10 }, () => face(PACKS[0]!)), d = await deal(newSeed(), Array.from({ length: 4 }, newSeed), all, decks);
    expect(new Set(d.cards.flat().map(c => c.id)).size).toBe(40);
  });
  it('follows only from the secret and the numbers of the players', async () => {
    const secret = newSeed(), seeds = [newSeed(), newSeed()], a = await deal(secret, seeds, rounds, decks);
    expect(await deal(secret, seeds, rounds, decks)).toEqual(a);
    expect((await deal(secret, [seeds[0]!, newSeed()], rounds, decks)).cards).not.toEqual(a.cards);
    await expect(deal('short', seeds, rounds, decks)).rejects.toThrow('random number');
  });
  it('gives every seat the same chance', async () => {
    const wins = [0, 0, 0, 0], one = [face(PACKS[0]!)];
    for (let i = 0; i < 2000; i++) wins[(await deal(newSeed(), Array.from({ length: 4 }, newSeed), one, decks)).winner]!++;
    wins.forEach(w => { expect(w).toBeGreaterThan(400); expect(w).toBeLessThan(600); });
  });
  it('draws the winner of a tie among the tied players only, and evenly', async () => {
    const flat: Decks = { p_25: toDeck(history('p_25', 200, () => 30)) }, wins = [0, 0];
    for (let i = 0; i < 600; i++) { const d = await deal(newSeed(), [newSeed(), newSeed()], [face(PACKS[0]!)], flat); expect(d.tied).toEqual([0, 1]); wins[d.winner]!++; }
    expect(Math.min(...wins)).toBeGreaterThan(230);
  });
  it('can be checked afterwards, and notices any change', async () => {
    const { battle, decks: used } = await botBattle('You', 3, rounds, decks);
    expect(battle.seats.map(s => [s.name, s.bot, s.you])).toEqual([['You', false, true], ['Cobalt', true, false], ['Ember', true, false]]);
    expect(await check(battle, used)).toBe(true);
    const richer = structuredClone(battle); richer.deal!.cards[0]![1]!.value += 100; expect(await check(richer, used)).toBe(false);
    const other = structuredClone(battle); other.deal!.winner = (other.deal!.winner + 1) % 3; expect(await check(other, used)).toBe(false);
    const swapped = structuredClone(used); swapped.p_25![0]!.value += 1; expect(await check(battle, swapped)).toBe(false);
    expect(await check({ ...battle, secret: newSeed() }, used)).toBe(false);
    // A dealer that tries other numbers for the bots until one of them wins is found out, even though the seal still fits.
    const seeds = [battle.seeds![0]!, newSeed(), newSeed()]; expect(await check({ ...battle, seeds, deal: await deal(battle.secret!, seeds, battle.rounds, used) }, used)).toBe(false);
    expect(await commit(battle.secret!, rounds, used)).toBe(battle.promise);
  });
  it('reads battle links and nothing else', () => {
    const id = 'Abcdefgh1234_-xy'; expect(battleUrl(id, 'https://beta.error402.io/')).toBe(`https://beta.error402.io/#battle=${id}`);
    expect(readBattleLink(`#battle=${id}`)).toBe(id);
    for (const bad of ['', '#packs', '#battle=', '#battle=short', `#battle=${id}x`, '#battle=<script>aaaaaaaa']) expect(readBattleLink(bad)).toBeNull();
  });
});

async function server(at = { now: 1_000_000 }) {
  const db = await nodeSqlite(), packs = async (r: Request) => { const u = new URL(r.url), code = u.searchParams.get('pack'); return Response.json({ data: u.pathname.endsWith('/list') ? PACKS : history(code!) }); };
  const api = createBattles({ open: () => db, packs, now: () => at.now });
  const post = async (body: object, key = '', origin?: string) => { const r = (await api(new Request('https://beta.error402.io/api/battles', { method: 'POST', body: JSON.stringify(body), headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(origin ? { origin } : {}) } })))!; return { status: r.status, ...(await r.json() as { battle: Battle; key: string; error: string }) }; };
  const get = async (id: string, key = '', more = '') => { const r = (await api(new Request(`https://beta.error402.io/api/battles?id=${id}${more}`, { headers: key ? { authorization: `Bearer ${key}` } : {} })))!; return { status: r.status, text: await r.clone().text(), ...(await r.json() as { battle: Battle; decks: Decks; error: string }) }; };
  return { api, post, get, at, db };
}
const making = (size = 2, rounds = ['p_25', 'p_50']) => ({ do: 'make', rounds, size, seed: newSeed() });

describe('private battles', () => {
  it('waits for a friend, deals when the last seat is taken, and shows both the same result', async () => {
    const s = await server(), made = await s.post(making()), id = made.battle.id!;
    expect(made.battle).toMatchObject({ state: 'waiting', size: 2, seats: [{ name: expect.any(String), host: true, you: true, bot: false }] });
    const before = await s.get(id); expect(before.battle.seats[0]!.you).toBe(false);
    for (const hidden of ['secret', 'seeds', 'deal', 'decks', made.key]) expect(before.text).not.toContain(`"${hidden}"`);
    expect((await s.get(id, '', '&decks=1')).status).toBe(409);
    const joined = await s.post({ do: 'join', id, seed: newSeed() });
    expect(joined.battle).toMatchObject({ state: 'dealt', startsAt: s.at.now + LEAD_MS, promise: made.battle.promise });
    const host = (await s.get(id, made.key)).battle; expect(host.deal).toEqual(joined.battle.deal); expect(host.seats.map(x => x.you)).toEqual([true, false]);
    expect(await check(host, (await s.get(id, '', '&decks=1')).decks)).toBe(true);
    expect((await s.post({ do: 'join', id, seed: newSeed() })).error).toMatch('already started');
  });
  it('gives everyone a different name that nobody had to type', async () => {
    const s = await server(), { battle } = await s.post({ ...making(4), name: '<b>x</b>' }); let last = battle; for (let i = 0; i < 3; i++) last = (await s.post({ do: 'join', id: battle.id, seed: newSeed() })).battle;
    const names = last.seats.map(x => x.name); expect(new Set(names).size).toBe(4); names.forEach(n => expect(NAMES).toContain(n)); expect(NAMES.filter(n => (BOTS as readonly string[]).includes(n))).toEqual([]);
  });
  it('lets only one of two people take the last seat', async () => {
    const s = await server(), { battle } = await s.post(making()), both = await Promise.all([1, 2].map(() => s.post({ do: 'join', id: battle.id, seed: newSeed() })));
    expect(both.map(b => b.status).sort()).toEqual([200, 409]); expect((await s.get(battle.id!)).battle.seats).toHaveLength(2);
  });
  it('lets the host fill free seats with bots, and nobody else', async () => {
    const s = await server(), made = await s.post(making(4)), id = made.battle.id!, friend = await s.post({ do: 'join', id, seed: newSeed() });
    expect((await s.post({ do: 'bots', id }, friend.key)).status).toBe(403); expect((await s.post({ do: 'bots', id })).status).toBe(403);
    const full = await s.post({ do: 'bots', id }, made.key); expect(full.battle.state).toBe('dealt'); expect(full.battle.seats.map(x => x.bot)).toEqual([false, false, true, true]);
  });
  it('frees a seat when a friend leaves and closes when the host does', async () => {
    const s = await server(), made = await s.post(making(3)), id = made.battle.id!, friend = await s.post({ do: 'join', id, seed: newSeed() });
    expect((await s.post({ do: 'leave', id }, friend.key)).battle.seats).toHaveLength(1);
    expect((await s.post({ do: 'leave', id }, made.key)).battle.state).toBe('closed');
    expect((await s.post({ do: 'join', id, seed: newSeed() })).status).toBe(410);
  });
  it('closes by itself when nobody comes', async () => {
    const s = await server(), { battle } = await s.post(making()); s.at.now += WAIT_MS + 1;
    expect((await s.get(battle.id!)).battle.state).toBe('closed');
  });
  it('sets up a rematch once, however many people ask', async () => {
    const s = await server(), made = await s.post(making()), id = made.battle.id!, friend = await s.post({ do: 'join', id, seed: newSeed() });
    const again = await s.post({ do: 'rematch', id, seed: newSeed() }, friend.key); expect(again.battle).toMatchObject({ state: 'waiting', seats: [{ name: friend.battle.seats[1]!.name, you: true }] }); expect(again.battle.id).not.toBe(id);
    expect((await s.get(id, made.key)).battle.next).toBe(again.battle.id);
    const other = await s.post({ do: 'rematch', id, seed: newSeed() }, made.key); expect(other.battle).toMatchObject({ id: again.battle.id, state: 'dealt' }); expect(other.battle.seats.map(x => x.name)).toEqual([friend.battle.seats[1]!.name, made.battle.seats[0]!.name]);
    expect((await s.post({ do: 'rematch', id, seed: newSeed() })).status).toBe(403);
  });
  it('refuses nonsense', async () => {
    const s = await server();
    for (const [body, status] of [[{ ...making(), size: 5 }, 400], [{ ...making(), size: 1 }, 400], [{ ...making(), rounds: [] }, 400], [{ ...making(), rounds: Array(11).fill('p_25') }, 400], [{ ...making(), rounds: ['p_shut'] }, 409], [{ ...making(), rounds: ['../x'] }, 409], [{ ...making(), seed: 'x' }, 400], [{ do: 'win' }, 400]] as const) expect((await s.post(body)).status).toBe(status);
    expect((await s.get('nope')).status).toBe(404); expect((await s.get('Abcdefgh1234_-xy')).status).toBe(404);
    expect((await s.post(making(), '', 'https://evil.example')).status).toBe(403);
    expect(await s.api(new Request('https://beta.error402.io/api/other'))).toBeNull();
  });
  it('forgets battles after a week', async () => {
    const s = await server(), { battle } = await s.post(making()); s.at.now += 8 * 86_400_000; await s.post(making());
    expect((await s.get(battle.id!)).status).toBe(404);
  });
});
