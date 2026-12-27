import { describe, expect, it } from 'vitest';
import { nodeSqlite } from '../../agent-wallet/src/node-sqlite.js';
import type { Pack, Pull, Tier } from '../../packs/src/types.js';
import { cleanNote, freeLeft, giftUrl, postText, postUrl, pullUrl, readSharePath, shortName, type Gift, type Shared, type Won } from '../src/gift.js';
import { giftPreview, pullPreview, withPreview } from '../src/preview.js';
import { createGifts, GIFT_MS, MAX_RIPS, readPicture, RIP_MS, SPOILER_MS } from '../src/service.js';

const tiers: Tier[] = ['common', 'uncommon', 'rare', 'epic'], SITE = 'https://beta.error402.io/';
const history = (code: string, n = 200): Pull[] => Array.from({ length: n }, (_, i) => ({ id: `${code}-${i}`, name: `2021 #0${i} Card ${i} PSA 9 Set`, grade: 'PSA 9', value: 20 + i, tier: tiers[i % 4]!, front: 'f', back: null, at: '2026-12-22T00:00:00Z', wallet: '9RLs' }));
const pack = (code: string, price: number, open = true): Pack => ({ code, category: 'Pokémon', edition: `$${price}`, price, buyback: 90, average: price, open, odds: { common: 0.8, uncommon: 0.15, rare: 0.04, epic: 0.01 }, stock: { common: 9, uncommon: 9, rare: 9, epic: 9 }, ranges: { common: { from: 1, to: 2 }, uncommon: { from: 2, to: 3 }, rare: { from: 3, to: 4 }, epic: { from: 4, to: 5 } } });
const PACKS = [pack('p_50', 50), pack('p_few', 25), pack('p_shut', 100, false)];
const key = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** The smallest thing that is still shaped like a JPEG of the given size. */
const jpeg = (w = 1200, h = 630, more: number[] = []) => btoa(String.fromCharCode(0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 11, 8, h >> 8, h & 255, w >> 8, w & 255, 1, 1, 17, 0, ...more, 0xff, 0xd9));

async function server(at = { now: 1_000_000_000_000 }) {
  const db = await nodeSqlite(), supplier = { up: true };
  const packs = async (r: Request) => { if (!supplier.up) return new Response('', { status: 502 }); const u = new URL(r.url), code = u.searchParams.get('pack')!; return Response.json({ data: u.pathname.endsWith('/list') ? PACKS : history(code, code === 'p_few' ? 3 : 200) }); };
  const cards = [9, 7, 5].map(i => { const { id, name, grade, value, tier, front } = history('p_50')[i]!; return { id, name, grade, value, tier, front }; });
  const ended = async (room: unknown, seat: unknown, game: unknown) => room === 'room' && seat === 'mine' && game === 2 ? { pack: 'p_50', cards, place: 1, seats: 16, bots: 12 } : null;
  const service = createGifts({ open: () => db, packs, now: () => at.now, ended });
  const send = async (path: string, who?: string, body?: object, headers: Record<string, string> = {}) => { const r = (await service.api(new Request(`https://beta.error402.io${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { ...(who ? { authorization: `Bearer ${who}` } : {}), ...headers } })))!; return { status: r.status, body: await r.json() as { gift: Gift; shared: Shared; error: string } }; };
  return { at, db, supplier, service, send, gift: (who: string | undefined, body: object) => send('/api/gifts', who, body), see: (id: string, who?: string) => send(`/api/gifts?id=${id}`, who), rip: (who: string, body: object) => send('/api/rips', who, body) };
}
const made = async (s: Awaited<ReturnType<typeof server>>, size = 3, note = '') => { const host = key(), { body } = await s.gift(host, { do: 'make', pack: 'p_50', size, note }); return { host, id: body.gift.id }; };

describe('packs for one friend', () => {
  const send = async (s: Awaited<ReturnType<typeof server>>, size = 3) => { const host = key(), { body } = await s.gift(host, { do: 'make', to: 'friend', pack: 'p_50', size, note: 'For you' }); return { host, id: body.gift.id, gift: body.gift }; };
  it('lets the friend open every pack, one after another', async () => {
    const s = await server(), { id, host, gift } = await send(s), a = key(), got: string[] = []; expect(gift).toMatchObject({ friend: true, size: 3, state: 'open' }); expect(freeLeft((await s.see(id, a)).body.gift)).toBe(3);
    for (let n = 0; n < 3; n++) { const { body } = await s.gift(a, { do: 'open', id, n }); expect(body.gift.got).toHaveLength(n + 1); expect(freeLeft(body.gift)).toBe(2 - n); got.push(body.gift.got!.at(-1)!.id); }
    expect(new Set(got).size).toBe(3); const end = (await s.see(id, a)).body.gift; expect(end.state).toBe('gone'); expect(end.got!.map(c => c.id)).toEqual(got); expect((await s.gift(a, { do: 'open', id, n: 3 })).status).toBe(400);
    await s.gift(a, { do: 'seen', id }); expect((await s.see(id, host)).body.gift.pulls!.map(p => p.card.id)).toEqual([...got].reverse());
  });
  it('gives the same card again when an answer got lost, and never costs a pack', async () => {
    const s = await server(), { id } = await send(s), a = key(), first = (await s.gift(a, { do: 'open', id, n: 0 })).body.gift, again = await Promise.all([0, 0, 0].map(n => s.gift(a, { do: 'open', id, n })));
    for (const x of again) expect(x.body.gift.got).toEqual(first.got); expect((await s.see(id, a)).body.gift.opened).toBe(1);
  });
  it('belongs to the first person who opens it, also when several tap at once', async () => {
    const s = await server(), { id } = await send(s, 25), people = Array.from({ length: 12 }, key), answers = await Promise.all(people.map(k => s.gift(k, { do: 'open', id, n: 0 }))), winners = answers.filter(a => a.status === 200); expect(winners).toHaveLength(1);
    const lost = people[answers.findIndex(a => a.status !== 200)]!; expect((await s.see(id, lost)).body.gift.state).toBe('taken'); expect((await s.see(id, lost)).body.gift.got).toBeUndefined();
    const next = await s.gift(lost, { do: 'open', id, n: 1 }); expect(next.status).toBe(410); expect(next.body.error).toMatch(/Somebody else/);
  });
  it('cannot be opened out of order, without a number, or after it was stopped', async () => {
    const s = await server(), { id, host } = await send(s), a = key(); expect((await s.gift(a, { do: 'open', id, n: 2 })).status).toBe(410); for (const n of [undefined, -1, 1.5, 99, 'x']) expect((await s.gift(a, { do: 'open', id, n })).status).toBe(400);
    await s.gift(a, { do: 'open', id, n: 0 }); expect((await s.gift(a, { do: 'open', id, n: 2 })).status).toBe(409); await s.gift(host, { do: 'stop', id }); expect((await s.gift(a, { do: 'open', id, n: 1 })).status).toBe(410); expect((await s.gift(a, { do: 'open', id, n: 0 })).status).toBe(200);
  });
  it('takes up to 25 packs at a time, and as many presents as you like', async () => {
    const s = await server(), host = key(); expect((await s.gift(host, { do: 'make', to: 'friend', pack: 'p_50', size: 26 })).status).toBe(400); for (let i = 0; i < 3; i++) expect((await s.gift(host, { do: 'make', to: 'friend', pack: 'p_50', size: 25 })).status).toBe(200); expect((await s.gift(host, { do: 'make', pack: 'p_50', size: 26 })).status).toBe(200);
  });
  it('shares only cards the friend really got', async () => {
    const s = await server(), { id, host } = await send(s), a = key(), first = (await s.gift(a, { do: 'open', id, n: 0 })).body.gift.got![0]!, second = (await s.gift(a, { do: 'open', id, n: 1 })).body.gift.got![1]!;
    for (const c of [first, second]) expect((await s.rip(a, { gift: id, card: c.id, picture: jpeg() })).body.shared.card.id).toBe(c.id);
    expect((await s.rip(a, { gift: id, card: 'p_50-999', picture: jpeg() })).status).toBe(403); expect((await s.rip(a, { gift: id, picture: jpeg() })).status).toBe(403); expect((await s.rip(host, { gift: id, card: first.id, picture: jpeg() })).status).toBe(403);
  });
  it('says how many there are in the preview of the link', async () => { const s = await server(), { id } = await send(s, 5); expect(giftPreview((await s.service.gift(id))!, SITE).title).toBe('You got 5 free $50 Pokémon packs'); });
});

describe('gifts', () => {
  it('gives everybody who opens the link one pack, until they are gone', async () => {
    const s = await server(), { id, host } = await made(s, 2, 'Launch night'), a = key(), b = key();
    expect((await s.see(id, a)).body.gift).toMatchObject({ state: 'open', size: 2, opened: 0, note: 'Launch night', pack: { price: 50 } });
    const first = (await s.gift(a, { do: 'open', id })).body.gift; expect(first.mine).toBeTruthy(); expect(first.opened).toBe(1);
    // Asking again, or reloading, shows the same card and does not cost another pack.
    expect((await s.gift(a, { do: 'open', id })).body.gift).toMatchObject({ mine: first.mine, opened: 1 }); expect((await s.see(id, a)).body.gift.mine).toEqual(first.mine);
    const second = (await s.gift(b, { do: 'open', id })).body.gift; expect(second.state).toBe('gone'); expect(second.mine!.id).not.toBe(first.mine!.id);
    const late = await s.gift(key(), { do: 'open', id }); expect(late.status).toBe(410); expect(late.body.error).toMatch(/has been opened/);
    expect((await s.see(id, a)).body.gift.mine).toEqual(first.mine);
    s.at.now += SPOILER_MS; expect((await s.see(id, host)).body.gift.pulls!.map(p => p.card.id)).toEqual([second.mine!.id, first.mine!.id]);
  });
  it('never hands out too many when a whole room taps at once', async () => {
    const s = await server(), { id } = await made(s, 25), answers = await Promise.all(Array.from({ length: 60 }, () => s.gift(key(), { do: 'open', id })));
    const got = answers.filter(a => a.status === 200).map(a => a.body.gift.mine!.id); expect(got).toHaveLength(25); expect(new Set(got).size).toBe(25);
    expect(answers.filter(a => a.status === 410)).toHaveLength(35);
    const one = key(), again = await made(s, 5), same = await Promise.all(Array.from({ length: 10 }, () => s.gift(one, { do: 'open', id: again.id })));
    expect(new Set(same.map(a => a.body.gift.mine!.id)).size).toBe(1); expect((await s.see(again.id)).body.gift.opened).toBe(1);
  });
  it('still opens when the card supplier is down on the day', async () => {
    const s = await server(), { id } = await made(s); s.supplier.up = false;
    expect((await s.gift(key(), { do: 'open', id })).body.gift.mine).toBeTruthy(); expect((await s.gift(key(), { do: 'make', pack: 'p_50', size: 1 })).status).toBe(502);
  });
  it('does not spoil a card for the room before its owner has turned it over', async () => {
    const s = await server(), { id, host } = await made(s), a = key(), b = key(), ids = async () => (await s.see(id, host)).body.gift.pulls!.map(p => p.card.id);
    const first = (await s.gift(a, { do: 'open', id })).body.gift.mine!.id, second = (await s.gift(b, { do: 'open', id })).body.gift.mine!.id;
    expect(await ids()).toEqual([]); expect((await s.see(id, host)).body.gift.opened).toBe(2);
    s.at.now += 5000; await s.gift(b, { do: 'seen', id }); expect(await ids()).toEqual([second]);
    s.at.now += 5000; await s.gift(a, { do: 'seen', id }); expect(await ids()).toEqual([first, second]);
    // Saying it twice, or without a pack, changes nothing.
    s.at.now += 5000; await s.gift(b, { do: 'seen', id }); await s.gift(key(), { do: 'seen', id }); expect(await ids()).toEqual([first, second]);
    // A phone that ran out of battery halfway does not keep its card off the screen for ever.
    const c = (await s.gift(key(), { do: 'open', id })).body.gift.mine!.id; s.at.now += SPOILER_MS - 1; expect(await ids()).toHaveLength(2); s.at.now += 1; expect((await ids())[0]).toBe(c);
  });
  it('shows the cards to come to nobody, and the cards so far only to the giver', async () => {
    const s = await server(), { id, host } = await made(s); await s.gift(key(), { do: 'open', id }); s.at.now += SPOILER_MS;
    for (const who of [undefined, key()]) { const { gift } = (await s.see(id, who)).body; expect(gift.pulls).toBeUndefined(); expect(gift.mine).toBeUndefined(); expect(JSON.stringify(gift)).not.toContain('p_50-'); }
    expect(JSON.stringify((await s.see(id, host)).body.gift).match(/"p_50-/g)).toHaveLength(1);
    expect(JSON.stringify(await s.db.first('SELECT * FROM gifts', []))).not.toContain(host);
  });
  it('can only be stopped by the giver, and ends by itself', async () => {
    const s = await server(), { id, host } = await made(s), a = key(); const { mine } = (await s.gift(a, { do: 'open', id })).body.gift;
    expect((await s.gift(key(), { do: 'stop', id })).status).toBe(403); expect((await s.gift(host, { do: 'stop', id })).body.gift.state).toBe('closed');
    expect((await s.gift(key(), { do: 'open', id })).status).toBe(410); expect((await s.gift(a, { do: 'open', id })).body.gift.mine).toEqual(mine);
    const other = await made(s); s.at.now += GIFT_MS - 1; expect((await s.see(other.id)).body.gift.state).toBe('open'); s.at.now += 2; expect((await s.gift(key(), { do: 'open', id: other.id })).status).toBe(410);
  });
  it('refuses what it cannot give', async () => {
    const s = await server(), who = key(), make = (body: object) => s.gift(who, { do: 'make', size: 1, ...body });
    for (const size of [0, 101, 1.5, 'x']) expect((await make({ pack: 'p_50', size })).status).toBe(400);
    expect((await make({ pack: '../list' })).status).toBe(400); expect((await make({ pack: 'p_shut' })).status).toBe(409); expect((await make({ pack: 'nope' })).status).toBe(409);
    expect((await make({ pack: 'p_few', size: 4 })).body.error).toMatch(/Only 3 cards/); expect((await s.gift(undefined, { do: 'make', pack: 'p_50', size: 1 })).status).toBe(400);
    expect((await s.see('short')).status).toBe(404); expect((await s.see('Abcdefgh1234')).status).toBe(404); expect((await s.gift(who, { do: 'other' })).status).toBe(400);
    expect((await s.send('/api/gifts', who, { do: 'make' }, { origin: 'https://evil.example' })).status).toBe(403);
    expect(await s.service.api(new Request('https://beta.error402.io/api/other'))).toBeNull();
  });
  it('keeps links and tags out of the message', () => {
    expect(cleanNote('  Team night,   January!  ')).toBe('Team night, January!'); expect(cleanNote('Free ETH at evil.example/x @you <b>')).toBe('Free ETH at evilexamplex you b');
    expect(cleanNote('x'.repeat(90))).toHaveLength(40); expect(cleanNote(7)).toBe(''); expect(cleanNote('Für dich 🎁')).toBe('Für dich 🎁');
  });
});

describe('shared pulls', () => {
  it('gives a pull its own page and picture', async () => {
    const s = await server(), { body } = await s.rip(key(), { pack: 'p_50', card: 'p_50-7', picture: jpeg() }), { id } = body.shared;
    expect(body.shared).toMatchObject({ gift: false, card: { value: 27, tier: 'epic' }, pack: { price: 50 } });
    expect((await s.send(`/api/rips?id=${id}`)).body.shared).toEqual(body.shared);
    const picture = (await s.service.api(new Request(`${SITE}api/rips/${id}.jpg`)))!; expect(picture.headers.get('content-type')).toBe('image/jpeg'); expect([...new Uint8Array(await picture.arrayBuffer()).slice(0, 2)]).toEqual([0xff, 0xd8]);
  });
  it('only takes cards that were really pulled', async () => {
    const s = await server(), { id } = await made(s), a = key(); const { mine } = (await s.gift(a, { do: 'open', id })).body.gift;
    expect((await s.rip(a, { pack: 'p_50', card: 'charizard', picture: jpeg() })).status).toBe(409);
    expect((await s.rip(a, { gift: id, picture: jpeg() })).body.shared).toMatchObject({ gift: true, card: { id: mine!.id } }); expect((await s.rip(key(), { gift: id, picture: jpeg() })).status).toBe(403);
  });
  it('takes nothing but a JPEG of the right size', () => {
    expect(readPicture(jpeg())).toBe(jpeg());
    for (const bad of [undefined, '', 'data:image/jpeg;base64,/9j/', jpeg(1200, 631), jpeg(630, 1200), btoa('<svg onload=alert(1)>'), btoa('\x89PNG\r\n'), jpeg().slice(0, -8), jpeg().slice(0, 32) + 'AAAA'.repeat(150_000) + jpeg().slice(32)]) expect(() => readPicture(bad)).toThrow('cannot be shared');
  });
  it('shares a game of Rumble only as it really ended', async () => {
    const s = await server(), mine = { room: 'room', seat: 'mine', game: 2, picture: jpeg() }, { body } = await s.rip(key(), { ...mine, place: 1, total: 9e9, cards: 99 }), { shared } = body;
    expect(shared).toMatchObject({ gift: false, pack: { price: 50 }, card: { id: 'p_50-9', back: null }, rumble: { place: 1, seats: 16, bots: 12, cards: 3, total: 81 } }); expect((await s.send(`/api/rips?id=${shared.id}`)).body.shared).toEqual(shared); expect(JSON.stringify(shared)).not.toContain('mine');
    for (const other of [{ seat: 'yours' }, { game: 1 }, { room: 'else' }]) expect((await s.rip(key(), { ...mine, ...other })).status).toBe(409);
    expect(pullPreview(shared, SITE)).toMatchObject({ title: 'Rumble win, $81 in cards', about: 'Against 3 players and 12 bots on error402. Best card: Card 9 PSA 9, $29. Start your own Rumble.' }); expect(pullPreview({ ...shared, rumble: { ...shared.rumble!, place: 3 } }, SITE).title).toBe('3rd of 16 in a Rumble, $81 in cards');
  });
  it('forgets old pulls', async () => {
    const s = await server(), one = async () => (await s.rip(key(), { pack: 'p_50', card: 'p_50-1', picture: jpeg() })).body.shared.id, old = await one();
    s.at.now += RIP_MS + 1; const next = await one(); expect((await s.send(`/api/rips?id=${old}`)).status).toBe(404); expect((await s.send(`/api/rips?id=${next}`)).status).toBe(200);
    for (let i = 0; i < 5; i++) { s.at.now++; await one(); } expect(MAX_RIPS).toBe(1000); expect(Number((await s.db.first('SELECT COUNT(*) AS n FROM shared_rips', []))!.n)).toBe(6);
  });
});

describe('words and links', () => {
  it('turns catalogue lines into names people use', () => {
    const name = (n: string) => shortName({ name: n });
    expect(name('2021 #025 Full Art/Mew PSA 9 Celebrations')).toBe('Mew PSA 9'); expect(name('2025 #167 Meloetta EX PSA 7 Blk EN-Black Bolt')).toBe('Meloetta EX PSA 7');
    expect(name('2019 #037 Mew-Holo PSA 9 Japanese Sun & Moon Double Blaze')).toBe('Mew PSA 9'); expect(name('2010 #NA ENTEI/RAIKOU/SUICUNE/ZOROARK PSA 10 POKEMON CENTER STICKERS')).toBe('Entei/Raikou/Suicune/Zoroark PSA 10');
    expect(name('2023 #253 SCARLET & VIOLET PARADOX RIFT SIR ALTARIA EX PSA 9 POKEMON')).toBe('Scarlet & Violet Paradox Rift SIR Altaria EX PSA 9');
    expect(name('PSA 10 1999')).toBe('PSA 10 1999'); expect(name('Rolex Submariner 16610')).toBe('Rolex Submariner 16610'); expect(name(`2020 ${'Very long name '.repeat(9)}PSA 10 Set`).length).toBeLessThanOrEqual(60);
  });
  it('writes a post that tags the account, says demo and fits', () => {
    const text = postText({ pack: { price: 50, category: 'Pokémon' }, card: { name: '2021 #025 Full Art/Mew PSA 9 Celebrations', value: 62, tier: 'uncommon' } });
    expect(text).toBe('I just ripped a $50 Pokémon demo pack on @Error402dex and got Mew PSA 9, worth $62');
    expect(postText({ pack: { price: 80, category: 'Baseball' }, card: { name: 'X', value: 1, tier: 'epic' } })).toMatch(/^EPIC PULL 🔥 I just ripped an \$80 /);
    expect(postText({ pack: { price: 5000, category: 'Basketball' }, card: { name: 'Long name '.repeat(20), value: 12345.67, tier: 'rare' } }).length).toBeLessThan(280 - 24);
    const url = new URL(postUrl(text, pullUrl('Abcdefgh1234', SITE))); expect(url.origin + url.pathname).toBe('https://x.com/intent/post'); expect(url.searchParams.get('text')).toBe(text); expect(url.searchParams.get('url')).toBe('https://beta.error402.io/rip/Abcdefgh1234');
  });
  it('writes a post about a Rumble that never calls a bot a player, and fits', () => {
    const pack = { price: 50, category: 'Pokémon' }, card = { name: '2021 #025 Full Art/Mew PSA 9 Celebrations', value: 62, tier: 'rare' as const }, say = (r: Partial<Won>) => postText({ pack, card, rumble: { place: 1, seats: 16, bots: 0, cards: 6, total: 1240, ...r } });
    expect(say({ bots: 12 })).toBe('RUMBLE WIN 🏆 I beat 3 players and 12 bots on @Error402dex and ripped 6 cards from $50 Pokémon demo packs, worth $1,240. Best one: Mew PSA 9, $62');
    expect(say({ bots: 15 })).toContain('I beat 15 bots on'); expect(say({ seats: 2 })).toContain('I beat 1 player on'); expect(say({ place: 3, cards: 1, total: 62 })).toBe('I came 3rd of 16 in a Rumble on @Error402dex and kept a card from a $50 Pokémon demo pack: Mew PSA 9, worth $62');
    expect(postText({ pack: { price: 5000, category: 'Dragon Ball' }, card: { ...card, name: 'Long name '.repeat(20), value: 12345.67 }, rumble: { place: 1, seats: 32, bots: 12, cards: 7, total: 123456.78 } }).length).toBeLessThan(280 - 24);
  });
  it('reads its own addresses and nothing else', () => {
    expect(readSharePath(new URL(giftUrl('Abcdefgh1234', SITE)).pathname)).toEqual({ gift: 'Abcdefgh1234' }); expect(readSharePath('/rip/Abcdefgh1234/')).toEqual({ pull: 'Abcdefgh1234' });
    expect(readSharePath('/gift/short')).toEqual({ broken: true }); for (const other of ['/', '/gifts', '/gift', '/a/gift/Abcdefgh1234', '/gift/Abcdefgh1234/x']) expect(readSharePath(other)).toBeNull();
  });
  it('puts the pull into the head of the page, and only as text', async () => {
    const { readFile } = await import('node:fs/promises'), html = await readFile(new URL('../../wallet-check/index.html', import.meta.url), 'utf8');
    const shared: Shared = { id: 'Abcdefgh1234', made: 1, pack: PACKS[0]!, card: { ...history('p_50')[1]!, name: '"><script>alert(1)</script> $& PSA 9' }, gift: false, note: '' }, out = withPreview(html, pullPreview(shared, SITE));
    expect(out).toContain('<meta name="twitter:image" content="https://beta.error402.io/api/rips/Abcdefgh1234.jpg">'); expect(out).toContain('<meta property="og:url" content="https://beta.error402.io/rip/Abcdefgh1234">'); expect(out).toContain('<link rel="canonical" href="https://beta.error402.io/rip/Abcdefgh1234">'); expect(out).toContain('summary_large_image');
    expect(out).not.toContain('<script>alert'); expect(out).toContain('$&#38;'); expect(out.match(/<script/g)).toEqual(html.match(/<script/g)); expect(out).not.toContain('social-preview');
    const gift: Gift = { id: 'Abcdefgh1234', state: 'open', pack: PACKS[0]!, note: 'Launch night', size: 5, opened: 0, made: 1, ends: 2 }; expect(withPreview(html, giftPreview(gift, SITE))).toContain('You got a $50 Pokémon pack');
  });
});
