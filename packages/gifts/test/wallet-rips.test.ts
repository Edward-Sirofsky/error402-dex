// What a campaign site learns about a wallet: did it rip a pack since then, how often, and which pages did it share?
import { describe, expect, it } from 'vitest';
import { nodeSqlite } from '../../agent-wallet/src/node-sqlite.js';
import type { Pack, Pull } from '../../packs/src/types.js';
import { LATE_MS, MAX_REPORT, type Shared } from '../src/gift.js';
import { createGifts, MAX_RIPS } from '../src/service.js';
import { COUNT_MS, MAX_LINKS } from '../src/wallet-rips.js';

const SITE = 'https://beta.error402.io', ANN = '0xAbCdEf0123456789aBcDeF0123456789abcdef01', BOB = `0x${'b'.repeat(40)}`, DAY = 86_400_000;
const range = { from: 1, to: 9 }, pack = { code: 'pokemon_50', category: 'Pokémon', edition: 'Elite', price: 50, buyback: 90, average: 50, open: true, odds: { common: 1, uncommon: 0, rare: 0, epic: 0 }, stock: { common: 9, uncommon: 0, rare: 0, epic: 0 }, ranges: { common: range, uncommon: range, rare: range, epic: range } } as Pack;
const pulls: Pull[] = [{ id: 'c1', name: 'Mew PSA 9', grade: 'PSA 9', value: 62, tier: 'common', front: 'f', back: null, at: '2026-12-22T00:00:00Z', wallet: '9RLs' }];
const picture = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 11, 8, 630 >> 8, 630 & 255, 1200 >> 8, 1200 & 255, 1, 1, 17, 0, 0xff, 0xd9));
type Answer = { done: boolean; count: number; links: string[]; error?: string; saved?: number; shared?: Shared };

async function server(db?: Awaited<ReturnType<typeof nodeSqlite>>) {
  const clock = { now: Date.UTC(2027, 0, 10) }, store = db ?? await nodeSqlite();
  const service = createGifts({ open: () => store, now: () => clock.now, packs: async r => Response.json({ data: r.url.endsWith('/list') ? [pack] : pulls }) });
  const call = async (path: string, body?: object, headers: Record<string, string> = {}) => { const r = (await service.api(new Request(SITE + path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers })))!; return { status: r.status, headers: r.headers, body: await r.json() as Answer }; };
  const rip = (wallet: string, n = 1, ago = 0) => call('/api/rips/opened', { wallet, opened: Array.from({ length: n }, () => ({ id: crypto.randomUUID(), pack: 'pokemon_50', ago })) });
  const share = async (wallet?: string) => (await call('/api/rips', { pack: 'pokemon_50', card: 'c1', picture, ...(wallet ? { wallet } : {}) })).body.shared!;
  return { clock, store, call, rip, share, ask: (wallet: string, since = clock.now - DAY) => call(`/api/rips?wallet=${wallet}&since=${Math.floor(since / 1000)}`) };
}

describe('did this wallet rip a pack?', () => {
  it('counts every opened pack, however the address is written', async () => {
    const s = await server(); await s.rip(ANN, 1); await s.rip(ANN.toLowerCase(), 3);
    for (const wallet of [ANN, ANN.toLowerCase(), `0x${ANN.slice(2).toUpperCase()}`]) { const a = await s.ask(wallet); expect(a.status).toBe(200); expect(a.body).toEqual({ done: true, count: 4, links: [] }); expect(a.headers.get('cache-control')).toBe('no-store'); }
  });
  it('says no for a wallet that never did', async () => {
    const s = await server(); await s.rip(ANN); const a = await s.ask(BOB); expect(a.status).toBe(200); expect(a.body).toEqual({ done: false, count: 0, links: [] });
  });
  it('leaves out what happened before "since"', async () => {
    const s = await server(), start = s.clock.now + 60_000; await s.rip(ANN, 2); await s.share(ANN); s.clock.now = start + 5000;
    expect((await s.ask(ANN, start)).body).toEqual({ done: false, count: 0, links: [] }); await s.rip(ANN);
    expect((await s.ask(ANN, start)).body).toMatchObject({ done: true, count: 1 }); expect((await s.call(`/api/rips?wallet=${ANN}`)).body.count).toBe(3);
  });
  it('dates a report that arrives late by when the pack was opened', async () => {
    const s = await server(); await s.rip(ANN, 1, 2 * 3_600_000); expect((await s.ask(ANN, s.clock.now - 3_600_000)).body.done).toBe(false); expect((await s.ask(ANN, s.clock.now - 3 * 3_600_000)).body.done).toBe(true);
  });
  it('counts a repeated report once, and a gift link once for each wallet', async () => {
    const s = await server(), one = { id: crypto.randomUUID(), pack: 'pokemon_50', ago: 0 }, gift = { ...one, id: 'gift-Abcdefgh1234' };
    for (const wallet of [ANN, ANN, BOB]) expect((await s.call('/api/rips/opened', { wallet, opened: [gift] })).status).toBe(200);
    await s.call('/api/rips/opened', { wallet: ANN, opened: [one] }); await s.call('/api/rips/opened', { wallet: ANN, opened: [one] });
    expect((await s.ask(ANN)).body.count).toBe(2); expect((await s.ask(BOB)).body.count).toBe(1);
  });
  it('refuses anything that is not an address or not a time', async () => {
    const s = await server();
    for (const bad of ['', '0x', '0x123', ANN.slice(0, -1), `${ANN}0`, `0x${'g'.repeat(40)}`, '9RLsJfVbPq', "0x' OR 1=1 --"]) expect((await s.ask(encodeURIComponent(bad))).status, bad).toBe(400);
    for (const bad of ['yesterday', '-5', 'Infinity']) expect((await s.call(`/api/rips?wallet=${ANN}&since=${bad}`)).status, bad).toBe(400);
  });
  it('refuses reports it cannot read, and reports from other websites', async () => {
    const s = await server(), good = { id: crypto.randomUUID(), pack: 'pokemon_50', ago: 0 }, send = (body: object, headers = {}) => s.call('/api/rips/opened', body, headers);
    for (const opened of [undefined, [], [null], [{ ...good, id: 'x' }], [{ ...good, pack: '../x' }], [{ ...good, ago: -1 }], [{ ...good, ago: LATE_MS + 1 }], [{ ...good, ago: '0' }], Array(MAX_REPORT + 1).fill(good)]) expect((await send({ wallet: ANN, opened })).status).toBe(400);
    expect((await send({ wallet: 'me', opened: [good] })).status).toBe(400); expect((await send({ wallet: ANN, opened: [good] }, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await s.call('/api/rips/opened')).status).toBe(405); expect((await s.ask(ANN)).body.count).toBe(0);
  });
  it('keeps records far longer than 90 days, and then lets them go', async () => {
    const s = await server(), from = s.clock.now - 1000; await s.rip(ANN); await s.share(ANN); expect(COUNT_MS).toBeGreaterThanOrEqual(90 * DAY);
    s.clock.now += 91 * DAY; await s.rip(BOB); await s.share(BOB); expect((await s.ask(ANN, from)).body).toMatchObject({ done: true, count: 1, links: [expect.any(String)] });
    s.clock.now += COUNT_MS; await s.rip(BOB); await s.share(BOB); expect((await s.ask(ANN, from)).body).toEqual({ done: false, count: 0, links: [] });
  });
});

describe('which pages did this wallet share?', () => {
  it('lists a page under the wallet that made it, newest first', async () => {
    const s = await server(), first = await s.share(ANN); s.clock.now += 1000; const second = await s.share(ANN.toLowerCase()), other = await s.share(BOB); await s.share();
    expect((await s.ask(ANN)).body.links).toEqual([`${SITE}/rip/${second.id}`, `${SITE}/rip/${first.id}`]); expect((await s.ask(BOB)).body.links).toEqual([`${SITE}/rip/${other.id}`]);
    expect((await s.ask(ANN)).body).toMatchObject({ done: false, count: 0 }); // Sharing is not ripping.
    for (let i = 0; i < MAX_LINKS + 3; i++) await s.share(BOB); expect((await s.ask(BOB)).body.links).toHaveLength(20);
  });
  it('never shows the wallet to somebody who has the link', async () => {
    const s = await server(), made = await s.share(ANN), seen = await s.call(`/api/rips?id=${made.id}`); expect(seen.body.shared).toEqual(made); expect(JSON.stringify([made, seen.body]).toLowerCase()).not.toContain(ANN.slice(2).toLowerCase());
    expect((await s.call('/api/rips', { pack: 'pokemon_50', card: 'c1', picture, wallet: 'nonsense' })).status).toBe(400);
  });
  it('remembers rips and shares when the page itself makes room for newer ones', async () => {
    const s = await server(); await s.rip(ANN); const old = await s.share(ANN); s.clock.now += 1000;
    await s.store.run(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ${MAX_RIPS}) INSERT INTO shared_rips (id, doc, picture, made) SELECT 'x' || i, '{}', '', ? FROM n`, [s.clock.now]);
    await s.share(BOB); expect((await s.call(`/api/rips?id=${old.id}`)).status).toBe(404); expect((await s.ask(ANN)).body).toEqual({ done: true, count: 1, links: [`${SITE}/rip/${old.id}`] });
  });
  it('works with the table of shared pulls that is already live', async () => {
    const db = await nodeSqlite(); await db.run('CREATE TABLE shared_rips (id TEXT PRIMARY KEY, doc TEXT NOT NULL, picture TEXT NOT NULL, made INTEGER NOT NULL)', []);
    await db.run('INSERT INTO shared_rips VALUES (?, ?, ?, ?)', ['Abcdefgh1234', JSON.stringify({ id: 'Abcdefgh1234' }), picture, Date.UTC(2027, 0, 9)]);
    const s = await server(db); await s.share(ANN); expect((await s.ask(ANN)).body.links).toHaveLength(1); expect((await s.call('/api/rips?id=Abcdefgh1234')).body.shared).toEqual({ id: 'Abcdefgh1234' });
  });
});
