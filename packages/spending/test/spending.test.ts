import { encodeFunctionData, stringToHex } from 'viem';
import { describe, expect, it } from 'vitest';
import { nodeSqlite } from '../../agent-wallet/src/node-sqlite.js';
import { AVALANCHE_COINS, KYBER_ROUTER, NATIVE, routerAbi } from '../../markets/src/kyber.js';
import { WRAPPED_SOL } from '../../markets/src/sol-message.js';
import { cleanWallet, readGoal, readReport, SPENT_API } from '../src/rules.js';
import { createSpending } from '../src/service.js';

const me = '0x9f8c163cBA728e99993ABe7495F06c0A3c8Ac8b9', other = '0x233440C6155E0aD350Ebcf33013BC9b52aD37793', boss = '0x5947BB275c521040051D82396192181b413227A3', sol = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', JUP = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', SOL_USDT = 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', SOL_USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', ODD = '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R';
const usdc = AVALANCHE_COINS.find(c => c.symbol === 'USDC')!.id, usdt = AVALANCHE_COINS.find(c => c.symbol === 'USDT')!.id, strange = '0x1111111111111111111111111111111111111111', NOW = 1_800_000_000_000, hash = (n: number) => `0x${n.toString(16).padStart(64, '0')}`, sig = (n: number) => 'S'.repeat(86) + '123456789'[n] + 'S';
type Made = { from?: string; to?: string; src?: string; dst?: string; amount?: bigint; least?: bigint; fee?: string; source?: string; ok?: boolean; at?: number };
const avax = ({ from = me, to = KYBER_ROUTER, src = NATIVE, dst = usdc, amount = 10n ** 18n, least = 5_000_000n, fee = boss, source = 'elsewhere', ok = true, at = NOW - 60_000 }: Made = {}) => ({
  tx: { from, to, input: encodeFunctionData({ abi: routerAbi, functionName: 'swap', args: [{ callTarget: other, approveTarget: other, targetData: '0x', clientData: stringToHex(JSON.stringify({ Source: source })), desc: { srcToken: src, dstToken: dst, srcReceivers: [], srcAmounts: [], feeReceivers: fee ? [fee] : [], feeAmounts: fee ? [20n] : [], dstReceiver: from, amount, minReturnAmount: least, flags: 0n, permit: '0x' } }] as never }) },
  receipt: { status: ok ? '0x1' : '0x0', blockNumber: '0x1', logs: [] }, at });
const solana = ({ before = [100n, 0n], after = [0n, 99n], mint = SOL_USDC, gives = ODD, change = -5_000, program = JUP, err = null as unknown, signer = sol } = {}) => ({ blockTime: NOW / 1000 - 60, transaction: { message: { header: { numRequiredSignatures: 1 }, accountKeys: [signer, program], instructions: [{ programIdIndex: 1 }] } },
  meta: { err, preBalances: [2_000_000_000, 0], postBalances: [2_000_000_000 + change, 0], preTokenBalances: [mint, gives].map((m, i) => ({ mint: m, owner: sol, uiTokenAmount: { amount: String(before[i]! * 1_000_000n) } })), postTokenBalances: [mint, gives].map((m, i) => ({ mint: m, owner: sol, uiTokenAmount: { amount: String(after[i]! * 1_000_000n) } })) } });
async function desk(chain: Record<string, ReturnType<typeof avax> | ReturnType<typeof solana>> = {}, sales: Record<string, { wallet: string; price: number; refunded: boolean }> = {}, settings: object = {}) {
  let down = false, asked = 0;
  const get = (async (url: string, init?: RequestInit) => {
    asked++; if (down) throw new Error('off'); const u = String(url);
    if (/avax\.network|publicnode\.com/.test(u)) { const raw = JSON.parse(String(init!.body)), one = (q: { id: number; method: string; params: string[] }) => { const t = chain[q.params[0]!] as ReturnType<typeof avax> | undefined; return { id: q.id, result: q.method === 'eth_getTransactionByHash' ? t?.tx ?? null : q.method === 'eth_getTransactionReceipt' ? t?.receipt ?? null : q.method === 'getTransaction' ? t ?? null : { timestamp: `0x${Math.floor((Object.values(chain)[0] as ReturnType<typeof avax>).at / 1000).toString(16)}` } }; }; return Response.json(Array.isArray(raw) ? raw.map(one) : one(raw)); }
    if (/jup\.ag/.test(u)) return Response.json([{ id: SOL_USDC, usdPrice: 1, isVerified: true, decimals: 6 }, { id: WRAPPED_SOL, usdPrice: 60, isVerified: true, decimals: 9 }, { id: ODD, usdPrice: 9_000_000, isVerified: false, decimals: 6 }].map(c => ({ ...c, symbol: 'X', name: 'X', tokenProgram: 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA' })));
    if (/llama/.test(u)) return Response.json({ coins: Object.fromEntries(AVALANCHE_COINS.map(c => [`avax:${c.id}`, { price: c.symbol === 'WAVAX' ? 6 : 1, confidence: 0.99 }])) });
    if (/ks-setting/.test(u)) return Response.json({ data: { tokens: [{ address: strange, symbol: 'MINE', name: 'Mine', decimals: 18, isWhitelisted: false }] } });
    return Response.json({}, { status: 404 });
  }) as typeof fetch;
  const db = await nodeSqlite(), { api } = createSpending({ settings: () => ({ AVALANCHE_FEE: `${boss}:20`, ...settings }), open: () => db, sale: async memo => sales[memo] ?? null, get, now: () => NOW }), at = `https://beta.error402.io${SPENT_API}`;
  const tell = async (kind: string, id: string, wallet: string, headers: Record<string, string> = {}) => { const r = await api(new Request(at, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ kind, id, wallet }) })); return { status: r!.status, body: await r!.json() as { state?: string; usd?: number; error?: string; wallet?: string } }; };
  const total = async (...wallets: string[]) => (await (await api(new Request(`${at}?${new URLSearchParams(wallets.map(w => ['wallet', w]))}`)))!.json()) as { goal: number; wallets: Record<string, number> };
  return { tell, total, api, at, asked: () => asked, off: (v: boolean) => { down = v; } };
}
describe('swaps on Avalanche', () => {
  it('counts what was paid, once, whoever asks', async () => {
    const d = await desk({ [hash(1)]: avax({ amount: 200n * 10n ** 18n }) }); expect(await d.tell('avalanche', hash(1), me)).toEqual({ status: 200, body: { state: 'counted', wallet: me, usd: 1200 } });
    await d.tell('avalanche', hash(1), me.toLowerCase()); await d.tell('avalanche', hash(1).toUpperCase().replace('0X', '0x'), me); expect(await d.total(me.toLowerCase())).toEqual({ goal: 10_000, wallets: { [me]: 1200 } });
  });
  it('knows a swap of ours by our fee, or by our name when a sponsor paid the fee', async () => {
    for (const [made, status] of [[{}, 200], [{ fee: '', source: 'error402' }, 200], [{ fee: '' }, 409], [{ fee: other }, 409]] as [Made, number][]) expect((await (await desk({ [hash(1)]: avax(made) })).tell('avalanche', hash(1), me)).status, JSON.stringify(made)).toBe(status);
  });
  it('refuses swaps of others, failed ones, old ones and anything that is not a swap', async () => {
    for (const made of [{ from: other }, { ok: false }, { at: NOW - 8 * 86_400_000 }, { to: other }] as Made[]) expect((await (await desk({ [hash(1)]: avax(made) })).tell('avalanche', hash(1), me)).status, JSON.stringify(made, (_, v) => typeof v === 'bigint' ? String(v) : v)).toBe(409);
  });
  it('leaves out free stablecoin swaps, which could go back and forth for ever', async () => {
    for (const [src, dst] of [[usdc, usdt], [usdt, usdc.toLowerCase()]]) { const r = await (await desk({ [hash(1)]: avax({ src, dst, fee: '', source: 'error402' }) })).tell('avalanche', hash(1), me); expect(r.status).toBe(409); expect(r.body.error).toContain('do not count'); }
  });
  it('never believes the price of a coin that nobody checked', async () => {
    expect((await (await desk({ [hash(1)]: avax({ src: strange, dst: other }) })).tell('avalanche', hash(1), me)).status).toBe(409);
    expect((await (await desk({ [hash(1)]: avax({ src: strange, dst: usdc, least: 25_000_000n }) })).tell('avalanche', hash(1), me)).body.usd).toBe(25);
  });
  it('asks again later while the network does not know it, or does not answer', async () => {
    const d = await desk({}); expect(await d.tell('avalanche', hash(1), me)).toEqual({ status: 200, body: { state: 'waiting' } }); d.off(true); expect((await d.tell('avalanche', hash(1), me)).status).toBe(502); expect((await d.total(me)).wallets[me]).toBe(0);
  });
});
describe('swaps on Solana', () => {
  it('counts what left the wallet', async () => { const d = await desk({ [sig(0)]: solana() as never }); const { body } = await d.tell('solana', sig(0), sol); expect(body).toMatchObject({ state: 'counted', wallet: sol }); expect(body.usd).toBeCloseTo(100, 2); });
  it('uses what came back when the paid coin has no checked price', async () => { expect((await (await desk({ [sig(0)]: solana({ before: [0n, 500n], after: [40n, 0n] }) as never })).tell('solana', sig(0), sol)).body.usd).toBe(40); });
  it('leaves out stablecoin swaps, also when a bit of SOL moves along', async () => {
    for (const change of [-5_000, 0, 2_000_000]) expect((await (await desk({ [sig(0)]: solana({ gives: SOL_USDT, change }) as never })).tell('solana', sig(0), sol)).status, String(change)).toBe(409);
  });
  it('needs our fee in it once there is a fee address', async () => {
    const settings = { SOLANA_FEE: `${ODD}:10:30` }, paid = (from: string, to: string, owner = ODD) => { const t = solana(); t.meta.preTokenBalances.push({ mint: SOL_USDC, owner, uiTokenAmount: { amount: from } }); t.meta.postTokenBalances.push({ mint: SOL_USDC, owner, uiTokenAmount: { amount: to } }); return t; };
    for (const [t, status] of [[paid('5', '9'), 200], [solana(), 409], [paid('9', '9'), 409], [paid('5', '9', JUP), 409]] as const) expect((await (await desk({ [sig(0)]: t as never }, {}, settings)).tell('solana', sig(0), sol)).status).toBe(status);
  });
  it('refuses plain payments, failed swaps and swaps of somebody else', async () => {
    for (const t of [solana({ program: ODD }), solana({ err: { x: 1 } }), solana({ signer: ODD }), solana({ after: [0n, 0n] })]) expect((await (await desk({ [sig(0)]: t as never })).tell('solana', sig(0), sol)).status).toBe(409);
  });
});
describe('card packs', () => {
  it('counts the price for the wallet that the card shop names, and nothing for a refund', async () => {
    const d = await desk({}, { 'memo-0001': { wallet: sol, price: 250, refunded: false }, 'memo-0002': { wallet: sol, price: 250, refunded: true } });
    expect((await d.tell('pack', 'memo-0001', ODD)).body).toEqual({ state: 'counted', wallet: sol, usd: 250 }); expect((await d.tell('pack', 'memo-0002', sol)).status).toBe(409); expect((await d.tell('pack', 'memo-0003', sol)).body.state).toBe('waiting'); expect((await d.total(sol, ODD)).wallets).toEqual({ [sol]: 250, [ODD]: 0 });
  });
});
describe('the door', () => {
  it('only takes readable questions from our own pages', async () => {
    const d = await desk(); expect((await d.tell('avalanche', 'x', me)).status).toBe(400); expect((await d.tell('solana', sig(0), me)).status).toBe(400); expect((await d.tell('avalanche', hash(1), sol)).status).toBe(400); expect((await d.tell('avalanche', hash(1), me, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await d.api(new Request(`${d.at}?wallet=nonsense`)))!.status).toBe(400); expect((await d.api(new Request(`${d.at}?${Array(11).fill(`wallet=${me}`).join('&')}`)))!.status).toBe(400); expect(await d.api(new Request('https://beta.error402.io/other'))).toBeNull(); expect(d.asked()).toBe(0);
  });
  it('reads wallets, reports and the goal strictly', () => {
    expect(cleanWallet(me.toLowerCase())).toBe(me); expect(cleanWallet('0x12')).toBeNull(); expect(readReport({ kind: 'toString', id: hash(1), wallet: me })).toBeNull(); expect(readReport(null)).toBeNull();
    expect([undefined, '', '0', '-5', 'x', '25'].map(EMBER_GOAL => readGoal({ EMBER_GOAL }))).toEqual([10_000, 10_000, 10_000, 10_000, 10_000, 25]);
  });
});
