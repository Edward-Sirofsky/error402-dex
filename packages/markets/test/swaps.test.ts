import { encodeFunctionData, type Address } from 'viem';
import { describe, expect, it, vi } from 'vitest';
import { createCharts, heights, history, KRAKEN, KRAKEN_API, loadHistory, markets } from '../src/charts.js';
import { execute, POPULAR, quote as jupiter, search, SOL, USDC, USDT } from '../src/jupiter.js';
import { AVALANCHE_COINS, AVAX, buildAvalanche, checkCall, keepMinimum, KYBER_ROUTER, listed, NATIVE, quoteAvalanche, routerAbi, searchAvalanche } from '../src/kyber.js';
import { blockedIn, CLOSED, parseLive, readLive } from '../src/live.js';

const me: Address = '0x1111111111111111111111111111111111111111', thief: Address = '0x2222222222222222222222222222222222222222', usdc = AVALANCHE_COINS[1]!;
const answer = (body: unknown, status = 200) => vi.fn(async (..._: any[]) => Response.json(body, { status })) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
const desc = (over: object = {}) => ({ srcToken: NATIVE, dstToken: usdc.id as Address, srcReceivers: [], srcAmounts: [], feeReceivers: [] as Address[], feeAmounts: [] as bigint[], dstReceiver: me, amount: 10n ** 18n, minReturnAmount: 5_900_000n, flags: 0n, permit: '0x' as `0x${string}`, ...over });
const swap = (over: object = {}) => encodeFunctionData({ abi: routerAbi, functionName: 'swap', args: [{ callTarget: thief, approveTarget: thief, targetData: '0x', desc: desc(over), clientData: '0x' }] });
const agreed = { from: AVAX, to: usdc, input: 10n ** 18n, minimum: 5_900_000n };

describe('the check before an Avalanche swap', () => {
  const call = (over: object = {}, whole: object = {}) => ({ to: KYBER_ROUTER, value: 10n ** 18n, data: swap(over), ...whole });
  it('passes exactly what was agreed', () => { expect(() => checkCall(call(), { quote: agreed, wallet: me })).not.toThrow(); expect(() => checkCall(call({ minReturnAmount: 6_000_000n, flags: 0x200n }), { quote: agreed, wallet: me })).not.toThrow(); });
  it('stops everything else', () => {
    const wrong: [object, object, string][] = [[{}, { to: thief }, 'contract this page does not know'], [{}, { value: 10n ** 18n + 1n }, 'different amount of AVAX'], [{}, { data: '0x12345678' }, 'could not be read'], [{ dstReceiver: thief }, {}, 'pay somebody else'], [{ srcToken: usdc.id }, {}, 'different coins'], [{ dstToken: thief }, {}, 'different coins'],
      [{ amount: 2n }, {}, 'different amount'], [{ minReturnAmount: 5_899_999n }, {}, 'worse price'], [{ permit: '0x01' }, {}, 'spending permission'], [{ flags: 1n }, {}, 'does not allow'], [{ flags: 0x208n }, {}, 'does not allow'], [{ feeReceivers: [thief], feeAmounts: [1n] }, {}, 'fee we did not ask for']];
    for (const [over, whole, why] of wrong) expect(() => checkCall(call(over, whole), { quote: agreed, wallet: me }), why).toThrow(why);
    expect(() => checkCall({ ...call(), value: 0n, data: swap() }, { quote: { ...agreed, from: usdc }, wallet: me })).toThrow('different coins');
  });
  it('only allows our own fee when one was set', () => { const own = call({ feeReceivers: [thief], feeAmounts: [30n] }); expect(() => checkCall(own, { quote: agreed, wallet: me, fee: { receiver: thief, bps: 30 } })).not.toThrow(); expect(() => checkCall(own, { quote: agreed, wallet: me, fee: { receiver: me, bps: 30 } })).toThrow('fee'); });
  it('reads the simple form of the call too', () => { const data = encodeFunctionData({ abi: routerAbi, functionName: 'swapSimpleMode', args: [thief, desc({ dstReceiver: thief }), '0x', '0x'] }); expect(() => checkCall({ to: KYBER_ROUTER, value: 10n ** 18n, data }, { quote: agreed, wallet: me })).toThrow('pay somebody else'); });
});
describe('Avalanche prices', () => {
  const summary = { tokenIn: NATIVE, tokenOut: usdc.id, amountIn: '1000000000000000000', amountOut: '6000001', amountInUsd: '6.1', amountOutUsd: '6', gas: '200000', gasPrice: '1000000000', route: [[{ exchange: 'pharaoh' }]] }, good = { data: { routeSummary: summary, routerAddress: KYBER_ROUTER } };
  const ask = { from: AVAX, to: usdc, input: 10n ** 18n };
  it('counts the minimum the way the router does', async () => { const q = await quoteAvalanche({ ...ask, get: answer(good) }); expect(q).toMatchObject({ output: 6_000_001n, minimum: 5_970_000n, slippageBps: 50, via: 'KyberSwap, pharaoh', ourFeeBps: 0 }); expect(q.networkFee).toBeCloseTo(0.0002); expect(q.impact).toBeCloseTo(1 - 6 / 6.1); });
  it('refuses answers for another swap or another contract', async () => {
    await expect(quoteAvalanche({ ...ask, get: answer({ data: { routeSummary: { ...summary, amountIn: '1' }, routerAddress: KYBER_ROUTER } }) })).rejects.toThrow('different swap'); await expect(quoteAvalanche({ ...ask, get: answer({ data: { routeSummary: summary, routerAddress: thief } }) })).rejects.toThrow('does not know'); await expect(quoteAvalanche({ ...ask, get: answer({}, 429) })).rejects.toThrow('busy'); await expect(quoteAvalanche({ ...ask, to: AVAX })).rejects.toThrow('two different');
  });
  it('never lets slippage or our fee grow past the limits', async () => { const get = answer(good), q = await quoteAvalanche({ ...ask, slippageBps: 9999, fee: { receiver: thief, bps: 900 }, get }); expect(q.slippageBps).toBe(1000); expect(String(get.mock.calls[0]![0])).toContain('feeAmount=100&'); });
  it('keeps the agreed minimum when the price is refreshed', async () => { const q = await quoteAvalanche({ ...ask, get: answer(good) }), low = { ...q, output: 5_990_001n, minimum: 5_960_050n }; expect(keepMinimum(q, 5_970_000n)).toBe(q); const kept = keepMinimum(low, 5_970_000n); expect(kept.minimum).toBeGreaterThanOrEqual(5_970_000n); expect(kept.slippageBps).toBeLessThan(50); expect(() => keepMinimum({ ...q, output: 5_970_100n, minimum: 1n }, 5_970_000n)).toThrow('past your limit'); });
  it('builds the call and checks it before anybody sees it', async () => { const q = await quoteAvalanche({ ...ask, slippageBps: 100, get: answer(good) }); await expect(buildAvalanche({ quote: q, wallet: me, get: answer({ data: { data: swap({ minReturnAmount: q.minimum }), routerAddress: KYBER_ROUTER } }) })).resolves.toMatchObject({ to: KYBER_ROUTER, value: 10n ** 18n }); await expect(buildAvalanche({ quote: q, wallet: me, get: answer({ data: { data: swap({ dstReceiver: thief, minReturnAmount: q.minimum }), routerAddress: KYBER_ROUTER } }) })).rejects.toThrow('somebody else'); });
  it('never lets a stranger’s coin look like a well-known one', async () => {
    const raw = { address: thief, symbol: 'USDC', name: 'USD Coin', decimals: 6, isWhitelisted: true, logoURI: 'https://evil.test/a.png' }; expect(listed(raw)).toMatchObject({ verified: true, icon: null }); expect(listed({ ...raw, isHoneypot: true })!.verified).toBe(false); expect(listed({ ...raw, isFOT: true })!.verified).toBe(false); expect(listed({ ...raw, address: 'x' })).toBeNull(); expect(listed({ ...raw, symbol: 'US\u202eDC\n' })!.symbol).toBe('USDC');
    const found = await searchAvalanche('usdc', answer({ data: { tokens: [raw] } })); expect(found[0]!.id).toBe(usdc.id); expect(found.find(c => c.id === thief)!.verified).toBe(false);
  });
});
describe('Solana prices', () => {
  const body = { inputMint: SOL.id, outputMint: USDC.id, inAmount: '1000000000', outAmount: '60000000', otherAmountThreshold: '59700000', slippageBps: 50, router: 'iris', transaction: 'AAAA', requestId: 'r', feeBps: 2 }, ask = { from: SOL, to: USDC, input: 1_000_000_000n, wallet: 'w' };
  it('reads the price, the minimum and the order', async () => { expect(await jupiter({ ...ask, get: answer(body) })).toMatchObject({ output: 60_000_000n, minimum: 59_700_000n, problem: null, order: { requestId: 'r', router: 'iris' } }); });
  it('never asks anybody to agree to a very loose minimum', async () => { const q = await jupiter({ ...ask, get: answer({ ...body, otherAmountThreshold: '50000000' }) }); expect(q.order).toBeNull(); expect(q.problem).toContain('over 10% less'); const none = await jupiter({ ...ask, get: answer({ ...body, otherAmountThreshold: '0' }) }); expect(none.minimum).toBe(59_700_000n); });
  it('refuses answers for another swap', async () => { await expect(jupiter({ ...ask, get: answer({ ...body, outputMint: SOL.id }) })).rejects.toThrow('different swap'); await expect(jupiter({ ...ask, get: answer({ error: 'No routes found' }) })).rejects.toThrow('Nobody trades'); });
  it('tells a refused swap apart from one that may have been sent', async () => {
    const order = { transaction: 'AAAA', requestId: 'r', router: 'iris' }; await expect(execute(order, 'AAAA', 'id', answer({ status: 'Failed', code: -2 }))).rejects.toMatchObject({ sent: false }); await expect(execute(order, 'AAAA', 'id', answer({ status: 'Failed', code: -1000 }))).rejects.toMatchObject({ sent: true, id: 'id' });
    await expect(execute(order, 'AAAA', 'id', (async () => { throw new Error('off'); }) as unknown as typeof fetch)).rejects.toMatchObject({ sent: true, id: undefined }); expect(await execute(order, 'AAAA', 'id', answer({ status: 'Success', signature: 's', totalOutputAmount: '5' }))).toEqual({ signature: 's', input: null, output: 5n });
  });
});
describe('the launch switch', () => {
  it('is closed until it is opened on purpose', () => { expect(readLive({})).toEqual(CLOSED); expect(readLive({ LIVE_SWAPS: 'Solana, avalanche', LIVE_PACKS: 'devnet' })).toMatchObject({ swaps: { solana: true, avalanche: true }, packs: { mainnet: false, devnet: true } }); for (const odd of [null, 'yes', {}, { swaps: { solana: 'true' }, packs: 1 }]) expect(parseLive(odd)).toEqual(CLOSED); });
  it('only takes a small fee to a real address', () => { expect(readLive({ AVALANCHE_FEE: `${me}:10:30`, SOLANA_FEE: `${SOL.id}:10:30` }).fees).toEqual({ avalanche: { receiver: me, top: 10, other: 30 }, solana: { receiver: SOL.id, top: 10, other: 30 } }); expect(readLive({ SOLANA_FEE: `${SOL.id}:20` }).fees.solana).toEqual({ receiver: SOL.id, top: 20, other: 20 }); expect(readLive({ SOLANA_FEE: `${me}:10:30` }).fees.solana).toBeNull(); expect(parseLive({ fees: readLive({ SOLANA_FEE: `${SOL.id}:10:30` }).fees }).fees.solana).toEqual({ receiver: SOL.id, top: 10, other: 30 }); expect(parseLive({ fees: { solana: { receiver: SOL.id, bps: 20 } } }).fees.solana).toBeNull(); expect(readLive({ AVALANCHE_FEE: `${me}:20` }).fees.avalanche).toEqual({ receiver: me, top: 20, other: 20 }); for (const good of [`${me}:10:30`, `${me}:20`]) expect(parseLive({ fees: readLive({ AVALANCHE_FEE: good }).fees }).fees.avalanche).toEqual(readLive({ AVALANCHE_FEE: good }).fees.avalanche);
    for (const bad of [`${me}:101`, `${me}:-5`, 'x:30', me, `${me}:10:101`, `${me}:30:10`, `${me}:0:30`, `${me}:10:30:50`, `${me}:10:`, `x:10:30`]) expect(readLive({ AVALANCHE_FEE: bad }).fees.avalanche).toBeNull(); for (const odd of [{ receiver: me, bps: 20 }, { receiver: me, top: 10, other: 500 }, { receiver: me, top: 10 }, { receiver: 'x', top: 10, other: 30 }]) expect(parseLive({ fees: { avalanche: odd } }).fees.avalanche).toBeNull(); });
  it('knows blocked countries', () => { expect(blockedIn({ PACKS_BLOCKED: 'GB,NL' }, 'nl')).toBe(true); expect(blockedIn({ PACKS_BLOCKED: 'GB' }, 'FR')).toBe(false); expect(blockedIn({}, 'GB')).toBe(false); });
});
describe('charts and prices', () => {
  const pools = { data: [{ attributes: { address: 'P'.repeat(43), name: 'SOL / USDC', reserve_in_usd: '9', volume_usd: { h24: '5' } }, relationships: { base_token: { data: { id: `solana_${SOL.id}` } } } }] }, bars = { data: { attributes: { ohlcv_list: [[200, 2, 3, 1, 2, 10], [100, 1, 2, 1, 2, 10]] } } };
  const gecko = (broken = () => false) => vi.fn(async (url: string) => broken() ? new Response('busy', { status: 429 }) : Response.json(String(url).includes('ohlcv') ? bars : pools)) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
  const chart = (q: string) => new Request(`https://x.test/api/charts?${q}`), good = `chain=solana&coin=${SOL.id}&period=1h`;
  it('asks once for many visitors and shows the last chart while the source is busy', async () => {
    let now = 0, down = false; const get = gecko(() => down), api = createCharts({ fetch: get, now: () => now }), first = (await api(chart(good)))!; expect(first.status).toBe(200); const asked = get.mock.calls.length; await api(chart(good)); expect(get.mock.calls.length).toBe(asked);
    now = 120_000; down = true; expect((await api(chart(good)))!.status).toBe(200); now = 9 * 3600_000; expect((await api(chart(good)))!.status).toBe(502);
  });
  it('refuses nonsense before asking anybody', async () => { const get = gecko(), api = createCharts({ fetch: get }); for (const q of ['', `chain=solana&coin=../x&period=1h`, `chain=constructor&coin=${SOL.id}&period=1h`, `chain=solana&coin=${SOL.id}&period=toString`, `chain=avalanche&coin=${SOL.id}&period=1h`]) expect((await api(chart(q)))!.status).toBe(400); expect(get).not.toHaveBeenCalled(); expect(await api(new Request('https://x.test/other'))).toBeNull(); });
  it('takes the main coins from Kraken, in dollars, and all others from GeckoTerminal', async () => {
    const row = (time: number, close: string) => [time, '60', '61', '59', close, '60', '5', 9], asked: string[] = [], get = (async (url: string) => { asked.push(String(url)); return Response.json(String(url).includes('kraken') ? { error: [], result: { SOLUSD: [row(1, '60'), row(2, '60.5')], last: 2 } } : String(url).includes('ohlcv') ? bars : pools); }) as unknown as typeof fetch;
    const main = await history('solana', SOL.id, '1h', get); expect(main).toMatchObject({ source: 'Kraken', pair: 'SOL / USD' }); expect(main.candles.at(-1)).toEqual({ time: 2, open: 60, high: 61, low: 59, close: 60.5, volume: 300 }); expect(asked).toEqual([`${KRAKEN_API}?pair=SOLUSD&interval=60`]);
    const other = '27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4'; expect(await history('solana', other, '1h', get)).toMatchObject({ source: 'GeckoTerminal' }); expect(asked.slice(1).every(u => u.includes('geckoterminal'))).toBe(true);
    // Wrapped AVAX is what the chart of AVAX asks for, in whatever way the address is written.
    for (const coin of AVALANCHE_COINS.filter(c => ['WAVAX', 'USDC', 'USDT', 'WETH.e', 'BTC.b'].includes(c.symbol))) expect(KRAKEN.avalanche[coin.id.toLowerCase()]).toBeTruthy(); for (const coin of [SOL, USDC, USDT]) expect(KRAKEN.solana[coin.id]).toBeTruthy();
  });
  it('draws a stablecoin calmly and leaves real moves alone', () => { const [a, b] = heights(.9997, .9999); expect(b - a).toBeCloseTo(.009998, 6); expect((a + b) / 2).toBeCloseTo(.9998, 9); expect(heights(50, 60)).toEqual([50, 60]); expect(heights(0, 0)).toEqual([0, 0]); });
  it('asks the second source when the first is down', async () => { const get = (async (url: string) => String(url).includes('kraken') ? Response.json({ error: ['EService:Unavailable'] }) : Response.json(String(url).includes('ohlcv') ? bars : pools)) as unknown as typeof fetch; expect(await history('solana', SOL.id, '1h', get)).toMatchObject({ source: 'GeckoTerminal' }); });
  it('tries again by itself while everything is busy, but not for a coin without a chart or a page nobody looks at', async () => {
    let down = 2; const source = gecko(() => down > 0), get = (async (url: string, init: RequestInit) => url.startsWith('/api') ? (down--, new Response('{}', { status: 502 })) : source(url, init)) as unknown as typeof fetch;
    expect((await loadHistory('solana', SOL.id, '1h', get, { waits: [1, 1, 1] })).candles).toHaveLength(2);
    let rounds = 0; const never = (async (url: string) => { if (url.startsWith('/api')) rounds++; return new Response('{}', { status: 429 }); }) as unknown as typeof fetch;
    await expect(loadHistory('solana', SOL.id, '1h', never, { waits: [1, 1] })).rejects.toThrow('did not load'); expect(rounds).toBe(3);
    rounds = 0; await expect(loadHistory('solana', SOL.id, '1h', never, { waits: [1, 1], wanted: () => false })).rejects.toThrow('did not load'); expect(rounds).toBe(1);
    rounds = 0; const none = (async (url: string) => { if (url.startsWith('/api')) rounds++; return url.startsWith('/api') ? new Response('{}', { status: 502 }) : Response.json({ data: [] }); }) as unknown as typeof fetch;
    await expect(loadHistory('solana', '27G8MtK7VtTcCHkpASjSDdkWWYfoqT6ggEuKidVJidD4', '1h', none, { waits: [1, 1] })).rejects.toThrow('no chart'); expect(rounds).toBe(1);
  });
  it('goes to the source itself when our server cannot help', async () => { const source = gecko(), get = (async (url: string, init: RequestInit) => url.startsWith('/api') ? new Response('<html>', { status: 200 }) : source(url, init)) as unknown as typeof fetch; expect((await loadHistory('solana', SOL.id, '1h', get)).candles).toHaveLength(2); });
  it('keeps prices when one of the two sources is down', async () => {
    const id = usdc.id.toLowerCase(), llama = { coins: { [`avax:${id}`]: { price: 1, confidence: .99 } } }, only = (part: string, body: unknown) => (async (url: string) => String(url).includes(part) ? Response.json(String(url).includes('percentage') ? { coins: { [`avax:${id}`]: 2 } } : body) : new Response('', { status: 429 })) as unknown as typeof fetch;
    expect((await markets('avalanche', [id], only('llama', llama))).get(id)).toMatchObject({ price: 1, change: 2, volume: null }); expect((await markets('avalanche', [id], only('gecko', { data: { attributes: { token_prices: { [id]: '1.01' } } } }))).get(id)).toMatchObject({ price: 1.01 }); await expect(markets('avalanche', [id], only('nobody', {}))).rejects.toThrow('did not load');
  });
});
describe('the coins on Solana', () => {
  const made = (id: string, symbol: string, isVerified: boolean, liquidity: number) => ({ id, symbol, name: symbol, decimals: 6, tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', isVerified, liquidity });
  it('lists only SOL, USDC and USDT', () => { expect(POPULAR).toEqual([SOL.id, USDC.id, USDT.id]); });
  it('finds the coin with exactly that name first, but never a copy of it', async () => {
    const get = (async () => Response.json([made(SOL.id, 'jlUSDC', true, 379e6), made(USDC.id, 'JUP', false, 900e6), made(USDT.id, 'JUP', true, 3e6)])) as unknown as typeof fetch;
    expect((await search('jup', get)).map(c => c.id)).toEqual([USDT.id, SOL.id, USDC.id]);
  });
});
