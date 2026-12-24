import { encodeFunctionData, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { beforeEach, describe, expect, it } from 'vitest';
import { nodeSqlite } from '../../agent-wallet/src/node-sqlite.js';
import { AVALANCHE_COINS, AVAX, KYBER_ROUTER, routerAbi } from '../../markets/src/kyber.js';
import type { LiveSettings } from '../../markets/src/live.js';
import { cleanLink, covers, DOLLAR, feeOn, HOLD_MS, most, NO_OFFER, poolOf, reach, reviewText, SPONSOR_API, sponsorFor, STABLES, wishText, wrongWish, type Offer, type Sponsor, type Wish } from '../src/rules.js';
import { createSponsors, readLogo } from '../src/service.js';

const team = privateKeyToAccount(`0x${'11'.repeat(32)}`), boss = privateKeyToAccount(`0x${'22'.repeat(32)}`), thief = privateKeyToAccount(`0x${'33'.repeat(32)}`), me = '0x00000000000000000000000000000000000000a1';
const LINK = AVALANCHE_COINS.find(c => c.symbol === 'LINK.e')!.id, USDC = STABLES.USDC, JOE = '0x6e84a6216eA6dACC71eE8E6b0a5B7322EEbC0fDd', SCAM = '0x00000000000000000000000000000000000000Fe', SITE = 'beta.error402.io';
const hash = (n: number) => `0x${n.toString(16).padStart(64, '0')}` as Hex, pad = (a: string) => `0x${a.slice(2).toLowerCase().padStart(64, '0')}`;
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
type Fake = { from: string; to: string; input: Hex; status?: string; logs?: object[]; at?: number };
let clock = 0, chain = new Map<string, Fake>(), prices: Record<string, number> = {}, down = false, settings: LiveSettings, api: (path: string, body?: object, init?: RequestInit) => Promise<{ code: number; body: any; raw: Response }>;
const get = (async (url: string, init?: RequestInit) => {
  if (url.includes('llama')) return url.includes('/prices/') ? Response.json({ coins: Object.fromEntries(Object.entries(prices).map(([id, price]) => [`avax:${id}`, { price, confidence: 0.99 }])) }) : Response.json({ coins: {} });
  if (url.includes('kyberswap')) return Response.json({ data: { tokens: [{ address: JOE, symbol: 'JOE', name: 'JoeToken', decimals: 18, isWhitelisted: true }, { address: SCAM, symbol: 'JOE', name: 'JoeToken', decimals: 18, isWhitelisted: false }] } });
  if (init?.method === 'POST') {
    if (down) throw new Error('down');
    return Response.json((JSON.parse(String(init.body)) as { id: number; method: string; params: string[] }[]).map(({ id, method, params }) => { const t = chain.get(params[0]!); return { id, result: method === 'eth_getBlockByNumber' ? { timestamp: params[0] } : !t ? null : method === 'eth_getTransactionByHash' ? { from: t.from, to: t.to, input: t.input } : { status: t.status ?? '0x1', blockNumber: `0x${Math.floor((t.at ?? clock) / 1000).toString(16)}`, logs: t.logs ?? [] } }; }));
  }
  throw new Error('not here');
}) as typeof fetch;
const wish = (over: Partial<Wish> = {}): Wish => ({ coin: LINK, name: 'Link Friends', link: 'link.example', contact: 'team@link.example', logo: null, budget: 1000, daily: 500, stable: 'USDC', ...over });
const askFor = async (w: Wish, who = team, symbol = 'LINK.e') => api('', { do: 'ask', wish: w, wallet: who.address, at: clock, signature: await who.signMessage({ message: wishText(SITE, who.address, w, symbol, clock) }) });
const decide = async (id: string, to: string, who = boss) => api('', { do: 'decide', id, to, at: clock, signature: await who.signMessage({ message: reviewText(SITE, boss.address, clock) }) });
const pays = (n: number, dollars: number, over: { from?: string; to?: string; token?: string; at?: number; status?: string } = {}) => { chain.set(hash(n), { from: team.address, to: over.token ?? USDC, input: '0x', at: over.at, status: over.status, logs: [{ address: over.token ?? USDC, topics: [TRANSFER, pad(over.from ?? team.address), pad(over.to ?? boss.address)], data: `0x${(dollars * DOLLAR).toString(16)}` }] }); return hash(n); };
const swaps = (n: number, { from = AVAX.id, to = LINK, amount = 10n ** 18n, least = 1n, fee = 0n, wallet = me, ...over }: { from?: string; to?: string; amount?: bigint; least?: bigint; fee?: bigint; wallet?: string; status?: string; at?: number; target?: string } = {}) => {
  const desc = { srcToken: from as Hex, dstToken: to as Hex, srcReceivers: [], srcAmounts: [], feeReceivers: fee ? [boss.address] : [], feeAmounts: fee ? [fee] : [], dstReceiver: wallet as Hex, amount, minReturnAmount: least, flags: 0n, permit: '0x' as Hex };
  chain.set(hash(n), { from: wallet, to: over.target ?? KYBER_ROUTER, status: over.status, at: over.at, input: encodeFunctionData({ abi: routerAbi, functionName: 'swap', args: [{ callTarget: boss.address, approveTarget: boss.address, targetData: '0x', desc, clientData: '0x' }] }) }); return hash(n);
};
const hold = (id: string, over: object = {}) => api('', { do: 'hold', id, wallet: me, from: AVAX.id, to: LINK, input: String(10n ** 18n), output: '1', ...over });
async function live(over: Partial<Wish> = {}, n = 1): Promise<{ id: string; key: string }> { const made = (await askFor(wish(over), team, over.coin === JOE ? 'JOE' : over.coin === USDC ? 'USDC' : 'LINK.e')).body, id = made.status.id as string; await decide(id, 'approved'); expect((await api('', { do: 'paid', key: made.key, tx: pays(n, over.budget ?? 1000) })).code).toBe(200); return { id, key: made.key }; }
const statusOf = async (key: string) => (await api('', { do: 'status', key })).body.status;

beforeEach(async () => {
  clock = Date.UTC(2027, 0, 10); chain = new Map(); down = false; settings = { LIVE_SWAPS: 'avalanche', LIVE_SPONSORS: 'avalanche', AVALANCHE_FEE: `${boss.address}:20` };
  prices = { [AVALANCHE_COINS.find(c => c.symbol === 'WAVAX')!.id.toLowerCase()]: 100, [LINK.toLowerCase()]: 20, [USDC.toLowerCase()]: 1 };
  const db = await nodeSqlite(), service = createSponsors({ settings: () => settings, open: () => db, get, now: () => clock });
  api = async (path, body, init = {}) => { const raw = (await service.api(new Request(`https://${SITE}${SPONSOR_API}${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), ...init })))!; return { code: raw.status, raw, body: raw.headers.get('content-type')?.includes('json') ? await raw.json() : null }; };
});

describe('the rules', () => {
  const s = (coin: string, over: Partial<Sponsor> = {}) => ({ id: 'x', coin: { id: coin }, left: 1, room: 1, ...over }) as Sponsor;
  it('keeps 10% and covers fees with the rest', () => { expect(poolOf(1000 * DOLLAR)).toBe(900 * DOLLAR); expect(reach(1000, 20)).toBe(450_000); expect(feeOn(100 * DOLLAR, 20)).toBe(200_000); expect(most({ left: DOLLAR, room: 9999 * DOLLAR }, 20)).toBe(500 * DOLLAR); expect(most({ left: DOLLAR, room: DOLLAR }, 20)).toBe(DOLLAR); });
  it('covers buying and selling, but only against a well-known coin', () => { expect(covers(s(JOE), AVAX.id, JOE)).toBe(true); expect(covers(s(JOE), JOE, USDC)).toBe(true); expect(covers(s(JOE), JOE, SCAM)).toBe(false); expect(covers(s(JOE), AVAX.id, USDC)).toBe(false); expect(sponsorFor([s(JOE, { left: 0 }), s(JOE, { id: 'y' })], JOE, USDC)?.id).toBe('y'); expect(sponsorFor([s(JOE, { room: 0 })], JOE, USDC)).toBeNull(); });
  it('only takes plain web addresses', () => { expect(cleanLink('link.example/')).toBe('https://link.example'); expect(cleanLink('https://a.example/x?y=1#z')).toBe('https://a.example/x'); for (const bad of ['http://a.example', 'javascript:alert(1)', 'https://me@a.example', 'https://1.2.3.4', 'https://localhost', 'data:text/html,x', '', null]) expect(cleanLink(bad), String(bad)).toBeNull(); });
  it('says what is missing', () => { expect(wrongWish(wish())).toBeNull(); for (const [over, why] of [[{ coin: '' }, 'coin'], [{ name: 'x' }, 'name'], [{ link: 'x' }, 'website'], [{ contact: 'a' }, 'reach you'], [{ budget: 99 }, 'budget'], [{ budget: 150.5 }, 'budget'], [{ budget: 1e9 }, 'budget'], [{ daily: 3 }, 'daily'], [{ stable: 'DAI' as never }, 'USDC']] as const) expect(wrongWish(wish(over))).toContain(why); });
});
describe('becoming a sponsor', () => {
  it('goes from request to approval to payment to covering swaps', async () => {
    const { body: made } = await askFor(wish()); expect(made.status).toMatchObject({ state: 'asked', receiver: null, pool: 0 }); expect((await api('')).body.sponsors).toEqual([]);
    expect((await api('', { do: 'paid', key: made.key, tx: pays(1, 1000) })).code).toBe(409); expect((await decide(made.status.id, 'approved')).body.requests[0]).toMatchObject({ state: 'approved', contact: 'team@link.example' });
    expect((await statusOf(made.key)).receiver).toBe(boss.address); expect((await api('', { do: 'paid', key: made.key, tx: hash(77) })).code).toBe(202);
    expect((await api('', { do: 'paid', key: made.key, tx: hash(1) })).body.status).toMatchObject({ state: 'live', pool: 900 * DOLLAR, paid: hash(1), receiver: null });
    expect((await api('')).body).toMatchObject({ on: true, top: 20, other: 20, sponsors: [{ name: 'Link Friends', left: 900 * DOLLAR, room: 500 * DOLLAR }] });
  });
  it('never shows the contact, the wallet or the private link to everybody', async () => { const { key } = await live(); const all = JSON.stringify((await api('')).body); for (const secret of [key, 'team@link.example', team.address.toLowerCase(), team.address]) expect(all).not.toContain(secret); expect((await api('', { do: 'status', key: (await api('')).body.sponsors[0].id })).code).toBe(404); });
  it('needs the signature of the paying wallet, for exactly these words, and a fresh one', async () => {
    const w = wish(), signature = await thief.signMessage({ message: wishText(SITE, team.address, w, 'LINK.e', clock) }); expect((await api('', { do: 'ask', wish: w, wallet: team.address, at: clock, signature })).code).toBe(403);
    const mine = await team.signMessage({ message: wishText(SITE, team.address, w, 'LINK.e', clock) }); expect((await api('', { do: 'ask', wish: { ...w, budget: 5000 }, wallet: team.address, at: clock, signature: mine })).code).toBe(403);
    clock += 11 * 60_000; expect((await api('', { do: 'ask', wish: w, wallet: team.address, at: clock - 11 * 60_000, signature: mine })).code).toBe(401);
  });
  it('takes the coin from the checked list and nothing the browser says about it', async () => { expect((await askFor(wish({ coin: JOE }), team, 'JOE')).body.status.coin).toMatchObject({ symbol: 'JOE', verified: true }); expect((await askFor(wish({ coin: SCAM }), team, 'JOE')).code).toBe(409); expect((await askFor(wish({ coin: '0x00000000000000000000000000000000000000Ab' }))).code).toBe(409); });
  it('lets one wallet keep only a few requests waiting', async () => { for (let i = 0; i < 3; i++) expect((await askFor(wish())).code).toBe(200); expect((await askFor(wish())).code).toBe(429); expect((await askFor(wish(), thief)).code).toBe(200); });
  it('only lets the wallet that receives the money decide', async () => {
    const { status } = (await askFor(wish())).body; expect((await decide(status.id, 'approved', thief)).code).toBe(403); expect((await decide(status.id, 'live')).code).toBe(409); expect((await decide(status.id, 'refused')).code).toBe(200);
    const signature = await boss.signMessage({ message: reviewText(SITE, boss.address, clock) }), at = clock; clock += 31 * 60_000; expect((await api('', { do: 'review', at, signature })).code).toBe(401);
  });
  it('refuses payments that are not one', async () => {
    const { key, status } = (await askFor(wish())).body; await decide(status.id, 'approved'); const bad = async (tx: Hex, why: string) => { const r = await api('', { do: 'paid', key, tx }); expect(r.code).toBe(409); expect(r.body.error).toContain(why); };
    await bad(pays(2, 1000, { from: thief.address }), 'not a payment'); await bad(pays(3, 1000, { to: thief.address }), 'not a payment'); await bad(pays(4, 1000, { token: LINK }), 'not a payment'); await bad(pays(5, 1000, { status: '0x0' }), 'not a payment'); await bad(pays(6, 1000, { at: clock - 3_600_000 }), 'not a payment'); await bad(pays(7, 999), 'was agreed');
    expect((await api('', { do: 'paid', key, tx: 'hello' })).code).toBe(400); down = true; expect((await api('', { do: 'paid', key, tx: hash(2) })).code).toBe(502); down = false; expect((await api('', { do: 'paid', key, tx: pays(8, 1000, { token: STABLES.USDT }) })).body.status.state).toBe('live');
  });
  it('counts one payment for one request only', async () => { await live(); const { key, status } = (await askFor(wish())).body; await decide(status.id, 'approved'); expect((await api('', { do: 'paid', key, tx: hash(1) })).body.error).toContain('already used'); });
  it('only stores a logo of the size the page draws', () => {
    const png = (w: number, h: number, end = 'IEND') => btoa(`\x89PNG\r\n\x1a\n\0\0\0\rIHDR${String.fromCharCode(0, 0, 0, w, 0, 0, 0, h)}xxxx${end}\xaeB\x60\x82`);
    expect(readLogo(png(96, 96))).toBeTruthy(); expect(readLogo(null)).toBeNull(); for (const bad of [png(96, 97), png(96, 96, 'XXXX'), btoa('<svg onload=alert(1)>'), 'not base64!', 5, 'A'.repeat(60_000)]) expect(() => readLogo(bad)).toThrow();
  });
});
describe('covering a swap', () => {
  it('takes the fee this coin would have had from the budget, and nothing for a swap that is free anyway', async () => {
    settings = { ...settings, AVALANCHE_FEE: `${boss.address}:10:30` }; expect((await api('')).body).toMatchObject({ top: 10, other: 30 }); prices[JOE.toLowerCase()] = 1;
    const link = await live(), joe = await live({ coin: JOE }, 2), usdc = await live({ coin: USDC, name: 'Stable Friends' }, 3), rate = async (id: string, over: object) => { const r = await hold(id, over); expect(r.code).toBe(200); return r.body.fee / DOLLAR; };
    expect(await rate(link.id, {})).toBeCloseTo(100 * .001, 6); expect(await rate(joe.id, { to: JOE })).toBeCloseTo(100 * .003, 6); expect(await rate(usdc.id, { to: USDC })).toBeCloseTo(100 * .001, 6);
    const free = await hold(usdc.id, { from: USDC, to: STABLES.USDT, input: '50000000' }); expect(free.code).toBe(409); expect(sponsorFor((await api('')).body.sponsors, USDC, STABLES.USDT)).toBeNull();
  });
  it('sets the fee aside, then takes it from the budget once the network shows the swap', async () => {
    const { id, key } = await live(), h = (await hold(id)).body; expect(h.fee).toBe(200_000); expect((await api('')).body.sponsors[0].left).toBe(900 * DOLLAR - 200_000); expect((await statusOf(key)).used).toBe(0);
    expect((await api('', { do: 'swapped', hold: h.hold, tx: hash(50) })).body).toEqual({ state: 'waiting' }); expect((await api('', { do: 'swapped', hold: h.hold, tx: swaps(50) })).body).toEqual({ state: 'done', fee: 200_000 }); await api('', { do: 'swapped', hold: h.hold, tx: hash(50) });
    expect(await statusOf(key)).toMatchObject({ used: 200_000, volume: 100 * DOLLAR, swaps: 1, wallets: 1 }); expect((await api(`?wallet=${me}`)).body.sponsors[0].room).toBe(400 * DOLLAR);
  });
  it('counts one swap once, and only the swap that was agreed', async () => {
    const { id } = await live(), a = (await hold(id)).body.hold, b = (await hold(id)).body.hold; await api('', { do: 'swapped', hold: a, tx: swaps(60) }); const refused = async (tx: Hex) => expect((await api('', { do: 'swapped', hold: b, tx })).code).toBe(409);
    await refused(hash(60)); await refused(swaps(61, { amount: 5n })); await refused(swaps(62, { to: USDC })); await refused(swaps(63, { wallet: thief.address })); await refused(swaps(64, { fee: 5n })); await refused(swaps(65, { target: boss.address })); await refused(swaps(66, { at: clock - 3_600_000 }));
    expect((await api('', { do: 'swapped', hold: b, tx: swaps(67, { status: '0x0' }) })).body.state).toBe('failed'); expect((await api('', { do: 'swapped', hold: b, tx: swaps(68) })).code).toBe(404);
  });
  it('measures selling by what the swap guaranteed, not by what the browser says', async () => {
    const { id, key } = await live({ coin: JOE }), sell = { from: JOE, to: USDC, input: '5', output: String(400 * DOLLAR) }, h = (await hold(id, sell)).body; expect(h.fee).toBe(feeOn(400 * DOLLAR, 20));
    expect((await api('', { do: 'swapped', hold: h.hold, tx: swaps(70, { from: JOE, to: USDC, amount: 5n, least: BigInt(100 * DOLLAR) }) })).body.fee).toBe(feeOn(100 * DOLLAR, 20)); expect((await statusOf(key)).volume).toBe(100 * DOLLAR);
    const low = (await hold(id, { ...sell, output: String(DOLLAR) })).body; expect((await api('', { do: 'swapped', hold: low.hold, tx: swaps(71, { from: JOE, to: USDC, amount: 5n, least: BigInt(300 * DOLLAR) }) })).body.fee).toBe(low.fee);
  });
  it('stops at the daily limit of a wallet and opens again a day later', async () => {
    const { id } = await live(), five = { input: String(5n * 10n ** 18n) }; expect((await hold(id, { input: String(51n * 10n ** 17n) })).code).toBe(409); expect((await hold(id, five)).code).toBe(200); expect((await hold(id)).code).toBe(409); expect((await hold(id, { wallet: thief.address })).code).toBe(200);
    clock += HOLD_MS + 1000; const again = (await hold(id, five)).body.hold; await api('', { do: 'swapped', hold: again, tx: swaps(80, { amount: 5n * 10n ** 18n }) }); expect((await hold(id)).code).toBe(409); clock += 86_400_000; expect((await hold(id)).code).toBe(200);
  });
  it('never spends more than the budget, also when many people swap at once', async () => {
    const { id, key } = await live({ budget: 100, daily: 5000 }), wallets = Array.from({ length: 14 }, (_, i) => `0x${(i + 1).toString(16).padStart(40, '0')}`);
    const holds = await Promise.all(wallets.map(wallet => hold(id, { wallet, input: String(50n * 10n ** 18n) }))); const good = holds.filter(h => h.code === 200); expect(good).toHaveLength(9);
    await Promise.all(holds.map((h, i) => h.code === 200 && api('', { do: 'swapped', hold: h.body.hold, tx: swaps(100 + i, { wallet: wallets[i], amount: 50n * 10n ** 18n }) }))); expect(await statusOf(key)).toMatchObject({ used: 90 * DOLLAR, pool: 90 * DOLLAR, swaps: 9 }); expect((await api('')).body.sponsors).toEqual([]);
  });
  it('gives a fee back when the wallet says no, and pauses at once', async () => { const { id } = await live({ daily: 250 }), two = { input: String(2n * 10n ** 18n) }, h = (await hold(id, two)).body.hold; expect((await hold(id, two)).code).toBe(409); await api('', { do: 'release', hold: h }); expect((await hold(id, two)).code).toBe(200); await decide(id, 'paused'); expect((await hold(id, { wallet: thief.address })).code).toBe(409); expect((await api('')).body.sponsors).toEqual([]); await decide(id, 'live'); expect((await hold(id, { wallet: thief.address })).code).toBe(200); });
  it('covers nothing when there is no price', async () => { const { id } = await live(); prices = {}; expect((await hold(id)).code).toBe(502); });
});
describe('the switch', () => {
  it('is off without the setting, the swaps or the fee', async () => { for (const off of [{ LIVE_SPONSORS: undefined }, { AVALANCHE_FEE: undefined }, { LIVE_SWAPS: 'solana' }]) { const kept = settings; settings = { ...settings, ...off }; expect((await api('')).body).toEqual(NO_OFFER); expect((await hold('Abcdefgh1234')).code).toBe(503); expect((await askFor(wish())).code).toBe(503); settings = kept; } });
  it('refuses other websites and other ways of asking', async () => { expect((await api('', undefined, { headers: { origin: 'https://evil.example' } })).code).toBe(403); expect((await api('', undefined, { method: 'DELETE' })).code).toBe(405); expect((await api('', { do: 'nonsense' })).code).toBe(400); expect((await api('?wallet=x')).code).toBe(400); expect((await api('/logo?id=Abcdefgh1234')).code).toBe(404); });
  it('shows the made-up sponsor only on a computer without a fee, and never next to real ones', async () => {
    const db = await nodeSqlite(), at = (set: LiveSettings, example: boolean) => createSponsors({ settings: () => set, open: () => db, get, now: () => clock, example }), read = async (s: ReturnType<typeof at>) => (await (await s.api(new Request(`https://${SITE}${SPONSOR_API}`)))!.json()) as Offer;
    const shown = await read(at({ LIVE_SWAPS: 'avalanche' }, true)); expect(shown).toMatchObject({ on: true, receiver: null, sponsors: [{ name: 'Example project', example: true }] }); expect((await read(at(settings, true))).sponsors).toEqual([]); expect(await read(at({ LIVE_SWAPS: 'avalanche', LIVE_SPONSORS: 'avalanche' }, false))).toEqual(NO_OFFER);
  });
});
