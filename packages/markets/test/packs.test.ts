import { ed25519 } from '@noble/curves/ed25519';
import { describe, expect, it, vi } from 'vitest';
import { encode58 } from '../src/base58.js';
import { asker, buyPacks, checkPayment, checkSale, checkSigned, resume, sellCards, SHOP, trySale, Uncertain, waitingList, WAITING_KEY, type Asker, type Waiting } from '../src/rip.js';
import { PROGRAM, tokenAccount } from '../src/sol-message.js';
import type { Account } from '../src/sol-rpc.js';
import { createTill, type Sale } from '../src/till.js';
import { holding, key, le, message, place, signed, type Do, type Key } from './build.js';

// The shop of the test network gets a key of our own here, so that its signatures can be made in the test.
const shop = key(5), me = key(1), thief = key(2), usdc = place(20), nft = place(30); SHOP.devnet = { wallet: shop.address, usdc };
const memo = (n = 1) => `aaaaaaaa-0000-4000-8000-00000000000${n}`, pack = { code: 'pokemon_50', category: 'Pokémon', price: 50, buyback: 85 };
const transfer = (over: { to?: string; mint?: string; amount?: bigint; from?: Key } = {}): Do => ({ program: PROGRAM.token, accounts: [{ key: tokenAccount((over.from ?? me).address, usdc), writable: true }, { key: over.mint ?? usdc }, { key: tokenAccount(over.to ?? shop.address, usdc), writable: true }, { key: (over.from ?? me).address, signer: true }], data: [12, ...le(over.amount ?? 50_000_000n), 6] });
const note = (text: string): Do => ({ program: PROGRAM.memo, data: new TextEncoder().encode(text) });
const order = (list: Do[], by: (Key | null)[] = [shop, null]) => signed(message(shop.address, list), by);
const payment = (n = 1, amount = 50_000_000n) => order([{ program: PROGRAM.budget, data: [2, 0, 0, 0, 0] }, note(`${memo(n)}:open:v3:c0`), transfer({ amount })]);
const sign = (base64: string, who: Key = me) => { const raw = Uint8Array.from(atob(base64), c => c.charCodeAt(0)), m = raw.slice(1 + 64 * raw[0]!), out = raw.slice(); out.set(ed25519.sign(m, who.secret), 1 + 64); return btoa(String.fromCharCode(...out)); };
const about = { on: 'devnet' as const, wallet: me.address, price: 50, memo: memo() };

describe('the check before a pack is paid', () => {
  it('passes exactly the price, from this wallet to the shop', () => { expect(() => checkPayment(payment(), about)).not.toThrow(); });
  it('stops every other payment', () => {
    const wrong: [string, string][] = [
      [order([note(memo()), transfer({ amount: 50_000_001n })]), 'not the price'], [order([note(memo()), transfer({ to: thief.address })]), 'somewhere else'], [order([note(memo()), transfer({ mint: place(21) })]), 'somewhere else'],
      [order([note(memo()), transfer(), transfer()]), 'not complete'], [order([transfer()]), 'not complete'], [order([note(memo(2)), transfer()]), 'different pack'], [order([note(memo()), transfer()], [null, null]), 'does not come from'], [order([note(memo()), transfer()], [thief, null]), 'does not come from'],
      [order([note(memo()), transfer(), { program: PROGRAM.token, accounts: [{ key: tokenAccount(me.address, usdc), writable: true }, { key: thief.address }, { key: me.address, signer: true }], data: [4, ...le(9n)] }]), 'does more'],
      [order([note(memo()), transfer(), { program: PROGRAM.system, accounts: [{ key: me.address, signer: true, writable: true }, { key: thief.address, writable: true }], data: [2, 0, 0, 0, ...le(9n)] }]), 'does more'],
      [order([note(memo()), transfer({ from: thief })]), 'different wallet'], ['AAAA', 'could not be read'],
    ]; for (const [base64, why] of wrong) expect(() => checkPayment(base64, about), why).toThrow(why);
  });
  it('only accepts the same payment back from the wallet, and puts the shop’s signature back', () => {
    const p = payment(), back = checkSigned(p, sign(p), me.address); expect(() => checkSigned(p, p, me.address)).toThrow('did not sign'); expect(() => checkSigned(p, sign(payment(1, 60_000_000n)), me.address)).toThrow('changed');
    const raw = Uint8Array.from(atob(sign(p)), c => c.charCodeAt(0)); raw.fill(0, 1, 65); expect(checkSigned(p, btoa(String.fromCharCode(...raw)), me.address)).toEqual(back);
  });
});
const sale = (amount = 42_500_000, { seller = me.address, by = shop, extra = [] as Do[] } = {}): Sale => {
  const m = message(shop.address, [{ program: PROGRAM.token, accounts: [{ key: place(31), writable: true }, { key: me.address, signer: true }], data: [3, ...le(1n)] }, ...extra]), transaction = signed(m, [by, null]), signature = encode58(ed25519.sign(m, by.secret));
  return { transaction, amount, signature, receipt: encode58(ed25519.sign(new TextEncoder().encode(['collectorcrypt-buyback-v1', signature, seller, nft, seller, amount].join('\n')), shop.secret)) };
};
describe('the check before a card is sold back', () => {
  const ask = { on: 'devnet' as const, wallet: me.address, card: nft, least: 42_500_000 };
  it('passes the shop’s own signed offer', () => { expect(() => checkSale(sale(), ask)).not.toThrow(); });
  it('stops lower offers, other sellers and strangers', () => {
    expect(() => checkSale(sale(42_499_999), ask)).toThrow('less than you were offered'); expect(() => checkSale(sale(42_500_000, { seller: thief.address }), ask)).toThrow('different amount or person'); expect(() => checkSale({ ...sale(), amount: 99_000_000 }, ask)).toThrow('different amount or person'); expect(() => checkSale(sale(42_500_000, { by: thief }), ask)).toThrow('does not come from');
    expect(() => checkSale(sale(42_500_000, { extra: [{ program: PROGRAM.token, accounts: [{ key: place(31), writable: true }, { key: thief.address }, { key: me.address, signer: true }], data: [4, ...le(1n)] }] }), ask)).toThrow('control over your coins');
  });
});

/** A network that shows this wallet before a sale, and `after` when the sale is tried out. */
const purse = tokenAccount(me.address, usdc), sol = (lamports: bigint, owner: string = PROGRAM.system): Account => ({ lamports, owner, data: new Uint8Array() }), coins = (mint: string, amount: bigint, who = me.address, over = {}): Account => ({ lamports: 2_039_280n, owner: PROGRAM.token, data: holding(mint, who, amount, over) });
type State = Record<string, Account | null>;
const start: State = { [me.address]: sol(50_000_000n), [place(31)]: coins(nft, 1n) }, paidOut: State = { [me.address]: sol(50_000_000n), [purse]: coins(usdc, 42_500_000n) };
const chain = (over: State = {}, { was = {} as State, error = null as unknown, status = async () => 'unknown' as 'unknown' | 'waiting' | 'done' | 'failed', valid = async () => true } = {}) => { const before = { ...start, ...was }, after = { ...paidOut, ...over }, see = async (list: string[]) => list.map(a => before[a] ?? null); return { accounts: see, heads: see, simulate: async (_: string, list: string[]) => ({ error, logs: [], slot: 1, units: 1, accounts: list.map(a => after[a] ?? null) }), status, stillValid: valid }; };
describe('the test run of a sale', () => {
  const run = (node = chain(), s = sale()) => trySale(s, { on: 'devnet', wallet: me.address, card: nft, node });
  it('passes when the money arrives and only the card leaves', async () => { await expect(run()).resolves.toBeUndefined(); await expect(run(chain({ [purse]: coins(usdc, 100_000_000n) }, { was: { [purse]: coins(usdc, 57_500_000n) } }))).resolves.toBeUndefined(); });
  it('stops when less money arrives, or nothing', async () => { await expect(run(chain({ [purse]: coins(usdc, 42_499_999n) }))).rejects.toThrow('money did not arrive'); await expect(run(chain({ [purse]: null }))).rejects.toThrow('money did not arrive'); await expect(run(chain({ [purse]: coins(usdc, 42_500_000n, thief.address) }))).rejects.toThrow('money did not arrive'); });
  it('stops when the test run fails or takes something else along', async () => {
    await expect(run(chain({}, { error: { InstructionError: [0, 'x'] } }))).rejects.toThrow('test run of this sale failed'); await expect(run(chain({ [me.address]: sol(40_000_000n) }))).rejects.toThrow('also take SOL'); await expect(run(chain({ [me.address]: sol(50_000_000n, place(9)) }))).rejects.toThrow('controls your wallet');
    await expect(run(chain({ [purse]: coins(usdc, 42_500_000n, me.address, { delegate: true }) }))).rejects.toThrow('control over your coins');
    await expect(run(chain({}, { was: { [place(31)]: coins(place(32), 1n) } }))).rejects.toThrow('another coin or card');
  });
});

const memory = () => { const kept = new Map<string, string>(); return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), kept }; };
const card = { id: nft, name: 'Mew', grade: 'PSA 9', value: 90, tier: 'uncommon' as const, front: 'f', back: null };
/** A shop that answers from a script. A function decides, an Error is thrown. */
const fake = (script: Partial<Record<string, (body: any, call: number) => unknown>>) => { const calls: [string, any][] = [], ask = (async (action: string, body: any) => { calls.push([action, body]); const answer = script[action]?.(body, calls.filter(c => c[0] === action).length); if (answer instanceof Error) throw answer; return answer; }) as Asker; return { ask, calls }; };
const base = () => { const store = memory(), list = waitingList(() => store); return { store, list, wait: async () => {}, sign: async (t: string[]) => t.map(x => sign(x)), now: () => 1000, node: chain() }; };
const buy = { pack, count: 1, turbo: false, wallet: me.address, on: 'devnet' as const };

describe('buying and opening packs', () => {
  it('pays, waits for the shop and opens', async () => {
    const t = base(), { ask, calls } = fake({ order: () => ({ memo: memo(), transaction: payment() }), submit: () => { expect(t.list.read()).toHaveLength(1); return { state: 'sent', signature: 's' }; }, open: (_, n) => n < 3 ? { state: 'waiting' } : { state: 'open', card, sold: null, proof: null } });
    const steps: string[] = [], out = await buyPacks(buy, { ...t, ask, onStep: s => steps.push(s) }); expect(out).toMatchObject({ waiting: 0, note: '' }); expect(out.opened[0]!.card.name).toBe('Mew'); expect(t.list.read()).toEqual([]); expect(steps).toEqual(['ordering', 'signing', 'paying', 'opening']); expect(calls[0]).toEqual(['order', { wallet: me.address, pack: 'pokemon_50', turbo: false }]);
  });
  it('never opens the wallet for a wrong payment', async () => { const t = base(), wallet = vi.fn(t.sign), { ask } = fake({ order: () => ({ memo: memo(), transaction: payment(1, 500_000_000n) }) }); await expect(buyPacks(buy, { ...t, ask, sign: wallet })).rejects.toThrow('not the price'); expect(wallet).not.toHaveBeenCalled(); });
  it('sends nothing when the browser cannot remember the pack', async () => { const t = base(), { ask, calls } = fake({ order: () => ({ memo: memo(), transaction: payment() }) }); await expect(buyPacks(buy, { ...t, ask, list: waitingList(() => ({ getItem: () => null, setItem: () => { throw new Error('full'); } })) })).rejects.toThrow('nothing was paid'); expect(calls.some(c => c[0] === 'submit')).toBe(false); });
  it('forgets a pack only when the payment was certainly refused', async () => {
    const no = base(), refused = fake({ order: () => ({ memo: memo(), transaction: payment() }), submit: () => ({ state: 'refused', reason: 'There is not enough USDC in this wallet. Nothing was paid.' }) }); await expect(buyPacks(buy, { ...no, ask: refused.ask })).rejects.toThrow('not enough USDC'); expect(no.list.read()).toEqual([]);
    const lost = base(), unsure = fake({ order: () => ({ memo: memo(), transaction: payment() }), submit: () => new Uncertain('lost'), open: () => ({ state: 'waiting' }) }), out = await buyPacks(buy, { ...lost, ask: unsure.ask }); expect(out.waiting).toBe(1); expect(out.note).toContain('safe'); expect(lost.list.read()).toHaveLength(1);
  });
  it('opens several packs with one approval and keeps the rest safe', async () => {
    const t = base(), wallet = vi.fn(t.sign), { ask } = fake({ order: (_, n) => ({ memo: memo(n), transaction: payment(n) }), submit: (_, n) => n === 2 ? { state: 'refused', reason: 'no' } : { state: 'sent', signature: 's' }, open: b => b.memo === memo(3) ? { state: 'empty' } : { state: 'open', card, sold: 42.5, proof: null } });
    const out = await buyPacks({ ...buy, count: 3 }, { ...t, ask, sign: wallet }); expect(wallet).toHaveBeenCalledTimes(1); expect(out.opened).toHaveLength(1); expect(out.waiting).toBe(1); expect(out.note).toContain('1 of 3'); expect(t.list.read().map(w => w.memo)).toEqual([memo(3)]);
  });
  it('refuses the same pack sold twice', async () => { const t = base(), { ask } = fake({ order: () => ({ memo: memo(), transaction: payment() }) }); await expect(buyPacks({ ...buy, count: 2 }, { ...t, ask })).rejects.toThrow('same pack twice'); });
});
describe('a pack that was not opened yet', () => {
  const w: Waiting = { memo: memo(), on: 'devnet', wallet: me.address, pack: 'pokemon_50', category: 'Pokémon', price: 50, rate: 85, at: 0 };
  const later = async (status: object, now: number, open: object = { state: 'waiting' }) => { const t = base(); t.list.add([w]); const r = await resume(w, { ...t, now: () => now, ask: fake({ open: () => open, status: () => status }).ask }); return { ...r, left: t.list.read().length }; };
  it('opens it, or says honestly where the money is', async () => {
    expect(await later({}, 1, { state: 'open', card, sold: null, proof: null })).toMatchObject({ left: 0, opened: { memo: memo() } }); expect(await later({ paid: true, refunded: true }, 9e6)).toMatchObject({ left: 0, note: expect.stringContaining('refunded') });
    expect(await later({ paid: false }, 60_000)).toMatchObject({ left: 1, note: expect.stringContaining('not arrived') }); expect(await later({ paid: false }, 700_000)).toMatchObject({ left: 0, note: expect.stringContaining('never paid') }); expect(await later({ paid: true }, 9e6)).toMatchObject({ left: 1, note: expect.stringContaining('sends your money back') });
  });
  it('ignores damaged notes in the browser', () => { const s = memory(); s.setItem(WAITING_KEY, '[{"memo":5},null]'); expect(waitingList(() => s).read()).toEqual([]); s.setItem(WAITING_KEY, 'nonsense'); expect(waitingList(() => s).read()).toEqual([]); });
});
describe('selling cards back', () => {
  const cards = [{ id: nft, least: 42_500_000 }], seller = { cards, wallet: me.address, on: 'devnet' as const };
  it('sells with the shop’s offer and reports the money', async () => { expect(await sellCards(seller, { ...base(), ask: fake({ sell: () => sale(), submit: () => ({ state: 'sent', signature: 's' }) }).ask })).toEqual([{ card: nft, paid: 42.5, note: '' }]); });
  it('never opens the wallet for less than the offer on screen', async () => { const wallet = vi.fn(); await expect(sellCards(seller, { ...base(), sign: wallet, ask: fake({ sell: () => sale(1) }).ask })).rejects.toThrow('less than you were offered'); expect(wallet).not.toHaveBeenCalled(); });
  it('never opens the wallet when the money does not arrive in the test run', async () => { const wallet = vi.fn(); await expect(sellCards(seller, { ...base(), sign: wallet, node: chain({ [purse]: null }), ask: fake({ sell: () => sale() }).ask })).rejects.toThrow('money did not arrive'); expect(wallet).not.toHaveBeenCalled(); });
  it('asks the network when the answer got lost, and never guesses', async () => {
    const lost = (node: ReturnType<typeof chain>) => sellCards(seller, { ...base(), node, ask: fake({ sell: () => sale(), submit: () => new Uncertain('x') }).ask }); let n = 0;
    expect(await lost(chain({}, { status: async () => ++n < 3 ? 'unknown' : 'done' }))).toMatchObject([{ paid: 42.5 }]);
    expect(await lost(chain({}, { status: async () => 'failed' }))).toMatchObject([{ paid: null, note: expect.stringContaining('still have your card') }]); expect(await lost(chain({}, { valid: async () => false }))).toMatchObject([{ paid: null, note: expect.stringContaining('still have your card') }]);
    expect(await lost(chain())).toMatchObject([{ paid: null, note: expect.stringContaining('got lost') }]);
    // One slow computer in the network says "unknown" a moment too early. The next answer counts.
    let m = 0; expect(await lost(chain({}, { valid: async () => false, status: async () => ++m === 1 ? 'unknown' : 'done' }))).toMatchObject([{ paid: 42.5 }]);
  });
});

describe('our half of the shop', () => {
  const machine = { code: 'pokemon_50', name: 'Elite Pokemon Gacha Pack', price: 50, public: true, turboMode: true, instantBuyback: 85, odds: { common: .8, uncommon: .15, rare: .04, epic: .01 }, stock: { common: 1, uncommon: 1, rare: 1, epic: 1 }, tierRanges: { common: { start: 1, end: 2 }, uncommon: { start: 2, end: 3 }, rare: { start: 3, end: 4 }, epic: { start: 4, end: 5 } } };
  const till = (answers: Record<string, [number, object] | undefined>, settings: object = { LIVE_PACKS: 'devnet,mainnet', COLLECTOR_CRYPT_KEY: 'k-1' }) => { const calls: { url: string; init: RequestInit }[] = [], t = createTill({ settings: () => settings, fetch: (async (url: string, init: RequestInit) => { calls.push({ url, init }); const path = new URL(url).pathname.replace('/api', ''), a = path === '/machines' ? [200, { machines: [machine] }] : path === '/status' ? [200, { machineStatus: 'running', gachas: [{ code: 'pokemon_50', isOpen: true }] }] : answers[path]; if (!a) throw new Error('offline'); return Response.json(a[1], { status: a[0] as number }); }) as unknown as typeof fetch });
    return { calls, bought: t.bought, ask: async (action: string, body: object, headers: Record<string, string> = {}, method = 'POST') => { const r = (await t.api(new Request(`https://x.test/api/till/${action}`, { method, headers: { 'content-type': 'application/json', ...headers }, ...(method === 'POST' ? { body: JSON.stringify(body) } : {}) })))!; return { status: r.status, body: await r.json() as any, cache: r.headers.get('cache-control') }; } }; };
  const wanted = { on: 'mainnet', wallet: me.address, pack: 'pokemon_50' }, sold: [number, object] = [200, { memo: memo(), transaction: payment() }];
  it('orders only while it is switched on, and never tells the key', async () => {
    const on = till({ '/generatePack': sold }), r = await on.ask('order', wanted); expect(r).toMatchObject({ status: 200, body: { memo: memo() }, cache: 'no-store' }); expect(JSON.stringify(r.body)).not.toContain('k-1'); expect((on.calls.at(-1)!.init.headers as Record<string, string>)['x-api-key']).toBe('k-1');
    const test = till({ '/generatePack': sold }); await test.ask('order', { ...wanted, on: 'devnet' }); expect(JSON.stringify(test.calls)).not.toContain('k-1');
    for (const s of [{}, { LIVE_PACKS: 'devnet' }]) { const off = till({ '/generatePack': sold }, s); expect((await off.ask('order', wanted)).status).toBe(403); expect(off.calls).toEqual([]); }
  });
  it('still opens paid packs and buys cards back after it was switched off', async () => { const off = till({ '/openPack': [404, {}], '/buyback/available': [200, { available: true, amount: 5 }] }, {}); expect((await off.ask('open', { on: 'mainnet', memo: memo() })).body).toEqual({ state: 'waiting' }); expect((await off.ask('offer', { on: 'mainnet', card: nft })).body).toMatchObject({ open: true, amount: 5 }); });
  it('respects blocked countries', async () => { const t = till({ '/generatePack': sold }, { LIVE_PACKS: 'mainnet', PACKS_BLOCKED: 'GB, nl' }); expect((await t.ask('order', wanted, { 'cf-ipcountry': 'NL' })).status).toBe(451); expect((await t.ask('order', wanted, { 'cf-ipcountry': 'FR' })).status).toBe(200); });
  it('refuses other websites, other methods and nonsense', async () => {
    const t = till({ '/generatePack': sold }); for (const origin of ['https://evil.test', 'null']) expect((await t.ask('order', wanted, { origin })).status).toBe(403); expect((await t.ask('order', wanted, { origin: 'https://x.test' })).status).toBe(200); expect((await t.ask('order', wanted, {}, 'GET')).status).toBe(405);
    for (const [action, body] of [['order', { ...wanted, wallet: 'x' }], ['order', { ...wanted, pack: '../machines' }], ['order', { ...wanted, on: 'x' }], ['submit', { on: 'devnet', transaction: '<b>' }], ['open', { on: 'devnet', memo: '?a=b' }], ['offer', { on: 'devnet', card: 'x&y' }]] as const) expect((await t.ask(action, body)).status, action).toBe(400);
    expect((await t.ask('constructor', { on: 'devnet' })).status).toBe(404); expect((await t.ask('order', { ...wanted, pack: 'closed_pack' })).status).toBe(409);
  });
  it('calls a payment refused only when that is certain', async () => {
    const send = async (a: [number, object] | undefined) => (await till({ '/submitTransaction': a }).ask('submit', { on: 'devnet', transaction: payment() }));
    expect((await send([200, { success: true, signature: 's' }])).body).toEqual({ state: 'sent', signature: 's' }); expect((await send([400, { code: 'BLOCKHASH_EXPIRED' }])).body).toMatchObject({ state: 'refused' }); for (const a of [undefined, [500, {}], [400, { code: 'TIMEOUT' }], [200, {}]] as const) expect((await send(a as never)).status).toBe(502);
  });
  it('never repeats the shop’s raw words', async () => { const r = await till({ '/generatePack': [500, { error: '<script>secret</script>', details: 'Machine is empty' }] }).ask('order', wanted); expect(r.body.error).toContain('sold out'); expect(r.body.error).not.toContain('script'); });
  it('confirms a shared pull only for a pack that was bought', async () => {
    const image = `https://d1xpxki1g4htqu.cloudfront.net/${'a'.repeat(43)}`, opened: [number, object] = [200, { success: true, nft_address: nft, rarity: 'rare', insuredValue: 120, nftWon: { content: { metadata: { name: 'Mew' }, files: [{ uri: image, cc_cdn: image }], links: { image } } } }], state = (id: string): [number, object] => [200, { pack: { pack_type: 'pokemon_50', status: 'confirmed' }, send: { nft_address: id } }];
    expect(await till({ '/openPack': opened, '/pack/status': state(place(31)) }).bought(memo())).toBeNull(); expect(await till({ '/openPack': [404, {}], '/pack/status': state(nft) }).bought(memo())).toBeNull(); expect(await till({}).bought('nonsense')).toBeNull();
  });
});
describe('talking to our server', () => {
  it('keeps clear refusals apart from lost answers', async () => {
    const via = (r: Response | Error) => asker('devnet', (async () => { if (r instanceof Error) throw r; return r; }) as unknown as typeof fetch)('x', {});
    await expect(via(new Error('off'))).rejects.toBeInstanceOf(Uncertain); await expect(via(Response.json({ error: 'a' }, { status: 502 }))).rejects.toBeInstanceOf(Uncertain); await expect(via(new Response('<html>'))).rejects.toBeInstanceOf(Uncertain); await expect(via(Response.json({ error: 'No.' }, { status: 409 }))).rejects.toMatchObject({ name: 'SwapError', message: 'No.' });
  });
});
