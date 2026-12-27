import { describe, expect, it, vi } from 'vitest';
import { averageReturn, drawPull, drawPulls, sellBack } from '../src/demo.js';
import { MAX_PACKS, readRipLink, ripUrl } from '../src/handoff.js';
import { chains, edition, packs, pulls } from '../src/normalize.js';
import { createPacksService } from '../src/service.js';

const image = (letter: string) => `https://d1xpxki1g4htqu.cloudfront.net/${letter.repeat(43)}`;
const machine = (extra: object = {}) => ({ code: 'pokemon_50', name: 'Elite Pokémon Gacha Pack', public: true, isPartner: false, price: 50, instantBuyback: 85, ev: 54.8,
  odds: { common: 0.8, uncommon: 0.15, rare: 0.04, epic: 0.01 }, stock: { common: 305, uncommon: 179, rare: 207, epic: 199 },
  tierRanges: { common: { start: 25, end: 60 }, uncommon: { start: 60, end: 110 }, rare: { start: 110, end: 250 }, epic: { start: 250, end: 5000 } }, ...extra });
const status = (codes: string[], machineStatus = 'running') => ({ machineStatus, gachas: codes.map(code => ({ code, isOpen: true })) });
const winner = (extra: object = {}) => ({ winner: 'BBRauaJNCEZARWCQ81AKXgreejE4BaCGxXEcU6mL3wjq', nft_address: 'card-1', insuredValue: '37', prize_tier: 4, created_at: '2026-12-22T09:45:47.330Z',
  nft: { content: { files: [{ cc_cdn: image('a') }, { cc_cdn: image('b') }], metadata: { name: 'Cut to 32', json_name: '2005 Celebi CGC 6.5', attributes: [{ trait_type: 'Grading Company', value: 'CGC' }, { trait_type: 'The Grade', value: 'EX/NM+ 6.5' }] } } }, ...extra });
const answer = (body: unknown, init: ResponseInit = {}) => new Response(JSON.stringify(body), init);

describe('pack list', () => {
  it('keeps public packs, names them and marks which are open', () => {
    const list = packs({ machines: [machine(), machine({ code: 'onepiece_50', name: 'One Piece Ocean Blue Pack' }), machine({ code: 'ejup_poke_250' }), machine({ code: 'pokemon_30', public: false })] }, status(['pokemon_50']));
    expect(list.map(p => [p.code, p.category, p.edition, p.open])).toEqual([['pokemon_50', 'Pokémon', 'Elite', true], ['onepiece_50', 'One Piece', 'Ocean Blue', false]]);
  });
  it('leaves Anime and Winter packs out', () => {
    const list = packs({ machines: [machine(), machine({ code: 'anime_50', name: 'Anime 50' }), machine({ code: 'christmas_500', name: 'Christmas $500' }), machine({ code: 'winter_50', name: 'Winter 50' })] }, status(['pokemon_50', 'anime_50', 'christmas_500', 'winter_50']));
    expect(list.map(p => p.code)).toEqual(['pokemon_50']);
  });
  it('treats every pack as closed when the supplier is not running', () => { expect(packs({ machines: [machine()] }, status(['pokemon_50'], 'paused'))[0]!.open).toBe(false); });
  it.each([['odds that do not add up', { odds: { common: 0.8, uncommon: 0.1, rare: 0.04, epic: 0.01 } }], ['a missing tier', { stock: { common: 1 } }], ['a negative price', { price: -5 }],
    ['an impossible buyback', { instantBuyback: 140 }], ['an empty value range', { tierRanges: { ...machine().tierRanges, epic: { start: 10, end: 10 } } }]])('drops a pack with %s instead of guessing', (_, extra) => {
    expect(packs({ machines: [machine(extra)] }, status(['pokemon_50']))).toEqual([]);
  });
  it('shows no average when the supplier has not worked one out', () => { expect(packs({ machines: [machine({ ev: null })] }, status([]))[0]!.average).toBeNull(); });
  it('names editions from the supplier name, or the price when there is none', () => {
    expect([edition('Celestial Pokémon Gacha Pack', 'Pokémon', 5000), edition('Lorcana 50', 'Lorcana', 50), edition('Dragonball 250', 'Dragon Ball', 250), edition('PSA 10 ONLY 500', 'Pokémon', 500), edition('Basketball 250 Pack', 'Sports', 250), edition('Christmas $500', 'Winter', 500), edition('WATCH 500', 'Watches', 500)])
      .toEqual(['Celestial', '$50', '$250', 'PSA 10', 'Basketball', 'Christmas', '$500']);
  });
});

describe('real pulls', () => {
  it('reads the full card name, grade, value and tier, and shortens the wallet', () => {
    expect(pulls({ data: [winner()] })).toEqual([{ id: 'card-1', name: '2005 Celebi CGC 6.5', grade: 'CGC EX/NM+ 6.5', value: 37, tier: 'common', front: 'a'.repeat(43), back: 'b'.repeat(43), at: '2026-12-22T09:45:47.330Z', wallet: 'BBRa…3wjq' }]);
  });
  it('drops rows without a trusted picture, a value or a known tier', () => {
    const outside = { content: { files: [{ cc_cdn: 'https://example.com/x.png' }], metadata: { name: 'x' } } };
    expect(pulls({ data: [winner({ nft: outside }), winner({ insuredValue: null }), winner({ prize_tier: 9 }), null] })).toEqual([]);
  });
  it('a demo rip picks evenly from the whole history and never outside it', () => {
    const history = pulls({ data: Array.from({ length: 4 }, (_, i) => winner({ nft_address: `card-${i}` })) });
    expect([0, 0.25, 0.5, 0.999999, 1].map(r => drawPull(history, () => r).id)).toEqual(['card-0', 'card-1', 'card-2', 'card-3', 'card-3']);
    expect(() => drawPull([])).toThrow('No past pulls');
    expect(history).toContain(drawPull(history));
  });
  it('several packs never hand out the same card twice, and refuse when there are too few', () => {
    const history = pulls({ data: Array.from({ length: 12 }, (_, i) => winner({ nft_address: `card-${i}` })) });
    for (const random of [() => 0, () => 0.999999, Math.random]) expect(new Set(drawPulls(history, MAX_PACKS, random).map(p => p.id)).size).toBe(MAX_PACKS);
    expect(history).toHaveLength(12); expect(() => drawPulls(history.slice(0, 2), 3)).toThrow('Only 2 past pulls'); expect(() => drawPulls([], 1)).toThrow('No past pulls');
  });
  it('sell-back amounts round down to the cent', () => {
    expect([sellBack(37, 85), sellBack(50, 85), sellBack(33.33, 90), sellBack(1.1, 90)]).toEqual([31.45, 42.5, 29.99, 0.99]);
    expect(averageReturn(52.5, 50, 90)).toBeCloseTo(94.5); expect(averageReturn(null, 50, 90)).toBeNull();
  });
});

describe('links that fill in the Packs page', () => {
  const intent = { pack: 'pokemon_50', count: 3, autoSell: true }, link = (value: unknown) => `#rip=${encodeURIComponent(JSON.stringify(value))}`;
  it('round-trips a pack, a quantity and the auto-sell choice in the fragment', () => {
    const url = new URL(ripUrl(intent, 'https://beta.error402.io/')); expect(url.search).toBe(''); expect(readRipLink(url.hash)).toEqual({ open: true, intent });
    expect(readRipLink('#packs')).toEqual({ open: true }); expect(readRipLink('#trade=x').open).toBe(false); expect(readRipLink('').open).toBe(false);
  });
  it.each([['more packs than allowed', { ...intent, count: MAX_PACKS + 1 }], ['no packs', { ...intent, count: 0 }], ['part of a pack', { ...intent, count: 1.5 }], ['a strange pack code', { ...intent, pack: '../wallet' }], ['a wallet', { ...intent, wallet: 'attacker' }], ['a missing choice', { pack: 'pokemon_50', count: 1 }], ['a list', [intent]], ['nothing', null]])('refuses a link with %s', (_, value) => {
    const read = readRipLink(link(value)); expect(read.intent).toBeUndefined(); expect(read.error).toBeTruthy();
  });
  it('refuses broken and oversized links', () => { for (const hash of ['#rip=%', '#rip={', `#rip=${'a'.repeat(600)}`]) expect(readRipLink(hash)).toMatchObject({ open: true, error: expect.any(String) }); expect(() => ripUrl({ ...intent, count: 99 }, 'https://beta.error402.io/')).toThrow(); });
});

it('lists only chains that can really sell a pack', () => {
  const chain = (extra: object) => ({ chainId: 8453, name: 'Base', ready: true, paused: false, mintGuardContract: '0x1', scopesPaused: {}, tokens: [{ symbol: 'USDC', default: true }], ...extra });
  expect(chains({ chains: [chain({}), chain({ chainId: 1, paused: true }), chain({ chainId: 2, mintGuardContract: null }), chain({ chainId: 3, scopesPaused: { generatePack: true } })] }).map(c => c.id)).toEqual(['solana', 8453]);
});

describe('service', () => {
  const request = (path: string, method = 'GET') => new Request(`http://local/api/packs/${path}`, { method });
  it('ignores other addresses and refuses anything but reading', async () => {
    const get = vi.fn(), handle = createPacksService({ fetch: get });
    expect(await handle(new Request('http://local/api/ai/preview'))).toBeNull();
    expect((await handle(request('list', 'POST')))!.status).toBe(405);
    expect(get).not.toHaveBeenCalled();
  });
  it('refuses unknown packs, tiers and picture addresses without contacting anyone', async () => {
    const get = vi.fn(), handle = createPacksService({ fetch: get });
    for (const path of ['pulls?pack=../../x', 'pulls', 'cards?pack=pokemon_50&tier=legendary', 'image/https://example.com/a.png', 'image/short', `image/${'a'.repeat(43)}/../x`]) expect((await handle(request(path)))!.status, path).toBeGreaterThanOrEqual(400);
    expect(get).not.toHaveBeenCalled();
  });
  it('shares one supplier request between visitors and reuses the answer', async () => {
    const get = vi.fn(async () => answer({ data: [winner()] })), handle = createPacksService({ fetch: get as never });
    const [first, second] = await Promise.all([handle(request('pulls?pack=pokemon_50')), handle(request('pulls?pack=pokemon_50'))]);
    expect((await first!.json()).data).toHaveLength(1); expect(second!.status).toBe(200);
    await handle(request('pulls?pack=pokemon_50')); expect(get).toHaveBeenCalledTimes(1);
  });
  it('keeps showing the last answer, marked old, during an outage, then reports the failure', async () => {
    let time = 0, down = false;
    const handle = createPacksService({ now: () => time, fetch: (async () => { if (down) throw new Error('offline'); return answer({ data: [winner()] }); }) as never });
    await handle(request('pulls?pack=pokemon_50')); down = true; time = 60_000;
    expect(await (await handle(request('pulls?pack=pokemon_50')))!.json()).toMatchObject({ stale: true, at: 0 });
    time = 16 * 60_000; const failed = (await handle(request('pulls?pack=pokemon_50')))!;
    expect(failed.status).toBe(502); expect(await failed.json()).toEqual({ error: 'The card supplier did not answer. Try again in a moment.' });
  });
  it('passes pictures through only when they are pictures', async () => {
    const type = (value: string) => createPacksService({ fetch: (async () => new Response('x', { headers: { 'content-type': value } })) as never })(request(`image/${'a'.repeat(43)}`));
    expect((await type('image/webp'))!.status).toBe(200); expect((await type('text/html'))!.status).toBe(502); expect((await type('image/svg+xml'))!.status).toBe(502);
    const halfway = createPacksService({ fetch: (async () => new Response(new ReadableStream({ start: c => { c.enqueue(new Uint8Array(4)); c.error(new Error('stopped')); } }), { headers: { 'content-type': 'image/webp' } })) as never });
    expect((await halfway(request(`image/${'a'.repeat(43)}`)))!.status).toBe(502);
    // Cloudflare Workers throw on redirect: 'error', which once broke every picture on the live site.
    const seen: RequestInit[] = [], moved = createPacksService({ fetch: (async (_: string, init: RequestInit) => { seen.push(init); return new Response(null, { status: 302, headers: { location: 'https://evil.example/', 'content-type': 'image/webp' } }); }) as never });
    expect((await moved(request(`image/${'a'.repeat(43)}`)))!.status).toBe(502); expect(seen[0]!.redirect).toBe('manual');
  });
});
