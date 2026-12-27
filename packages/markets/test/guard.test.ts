import { describe, expect, it } from 'vitest';
import { decode58, encode58, isSolanaAddress } from '../src/base58.js';
import { checkSwap, LIGHTHOUSE, MAX_EXTRA_SOL, readSigned, UnknownRoute } from '../src/sol-guard.js';
import { PROGRAM, readTransaction, tokenAccount, WRAPPED_SOL } from '../src/sol-message.js';
import { solanaNode, type Account } from '../src/sol-rpc.js';
import type { Coin } from '../src/types.js';
import { holding, key, le, message, place, signed, type Do } from './build.js';

const ROUTE = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', me = key(1), thief = key(2), maker = key(3), usdc = place(11), bonk = place(12), sol = WRAPPED_SOL;
const coin = (id: string, native = false): Coin => ({ id, native, symbol: native ? 'SOL' : id === usdc ? 'USDC' : 'BONK', name: '', decimals: 6, icon: null, verified: true, price: null, change: null, liquidity: null, volume: null, program: native ? undefined : PROGRAM.token });
const wallet = (lamports: bigint): Account => ({ lamports, owner: PROGRAM.system, data: new Uint8Array() }), token = (data: Uint8Array): Account => ({ lamports: 2_039_280n, owner: PROGRAM.token, data });
type State = Record<string, Account | null>;
/** A network that shows `before`, and `after` when a transaction is tried out. */
const network = (before: State, after: State, error: unknown = null, logs: string[] = []) => ({ accounts: async (list: string[]) => list.map(a => before[a] ?? null), heads: async (list: string[]) => list.map(a => before[a] ?? null), simulate: async (_: string, list: string[]) => ({ error, logs, accounts: list.map(a => after[a] ?? null), slot: 1, units: 1 }) });
const mine = { usdc: tokenAccount(me.address, usdc), bonk: tokenAccount(me.address, bonk) };
const route = (extra: Do['accounts'] = []): Do => ({ program: ROUTE, accounts: [{ key: me.address, signer: true, writable: true }, { key: mine.usdc, writable: true }, { key: mine.bonk, writable: true }, ...extra!], data: [1, 2, 3] });
const tx = (instructions: Do[]) => signed(message(me.address, instructions), [null]);
const before: State = { [me.address]: wallet(1_000_000_000n), [mine.usdc]: token(holding(usdc, me.address, 100n)), [mine.bonk]: token(holding(bonk, me.address, 5n)) };
const good: State = { [me.address]: wallet(999_990_000n), [mine.usdc]: token(holding(usdc, me.address, 40n)), [mine.bonk]: token(holding(bonk, me.address, 905n)) };
const quote = { from: coin(usdc), to: coin(bonk), input: 60n, minimum: 890n };
const check = (over: Partial<Parameters<typeof checkSwap>[0]> = {}) => checkSwap({ base64: tx([route()]), wallet: me.address, quote, node: network(before, good), ...over });

describe('addresses', () => {
  it('reads and writes Base58 the same way', () => {
    for (const bytes of [new Uint8Array(32), Uint8Array.of(0, 0, 1, 255), new Uint8Array(64).fill(255)]) expect(decode58(encode58(bytes))).toEqual(bytes);
    expect(decode58('0OIl')).toBeNull(); expect(isSolanaAddress(me.address)).toBe(true); expect(isSolanaAddress('hello')).toBe(false); expect(isSolanaAddress(`${me.address}1`)).toBe(false);
  });
  it('finds the known USDC account of a known wallet', () => { expect(tokenAccount('GachaNgyXTU3zFogQ8Z5jR2BLXs8215X2AtEH18VxJq3', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v')).toBe('D9CEogjHA6CpS12F8St9zpSco7pQKJB5uR1RqDsuzQZk'); });
  it('refuses damaged transactions instead of guessing', () => {
    const whole = tx([route()]); expect(readTransaction(whole).parsed.payer).toBe(me.address);
    expect(() => readTransaction(whole.slice(0, 200))).toThrow(); expect(() => readTransaction('%%%')).toThrow();
    const m = message(me.address, [route()]), more = new Uint8Array(m.length + 1); more.set(m); expect(() => readTransaction(signed(more, [null]))).toThrow('unexpected data');
    const next = Uint8Array.from([129, ...m]); expect(() => readTransaction(signed(next, [null]))).toThrow('newer');
  });
});

describe('the check before a Solana swap', () => {
  it('passes an honest swap and reports what moves', async () => { expect(await check()).toEqual({ sol: -10_000n, paid: 60n, received: 900n }); });
  it('stops a swap that takes more than agreed', async () => { await expect(check({ node: network(before, { ...good, [mine.usdc]: token(holding(usdc, me.address, 39n)) }) })).rejects.toThrow('take more USDC'); });
  it('stops a swap that gives less than the minimum', async () => { await expect(check({ node: network(before, { ...good, [mine.bonk]: token(holding(bonk, me.address, 894n)) }) })).rejects.toThrow('less BONK'); });
  it('stops a swap that burns SOL on the side', async () => { await expect(check({ node: network(before, { ...good, [me.address]: wallet(1_000_000_000n - MAX_EXTRA_SOL - 1n) }) })).rejects.toThrow('far more SOL'); });
  it('stops a swap that takes another coin of the wallet, also wrapped SOL', async () => {
    const other = place(40), base64 = tx([route([{ key: other, writable: true }])]), run = (mint: string, is: Account | null, who = me.address) => check({ base64, node: network({ ...before, [other]: token(holding(mint, who, 7n)) }, { ...good, [other]: is }) });
    for (const mint of [place(41), sol]) { await expect(run(mint, token(holding(mint, me.address, 6n)))).rejects.toThrow('take another coin'); await expect(run(mint, null)).rejects.toThrow('take another coin'); await expect(run(mint, token(holding(mint, thief.address, 7n)))).rejects.toThrow('somebody else spend'); await expect(run(mint, token(holding(mint, me.address, 7n, { delegate: true })))).rejects.toThrow('somebody else spend'); }
    // A route may pass through it, and accounts of others, such as the exchange's own, are none of our business.
    await expect(run(place(41), token(holding(place(41), me.address, 7n)))).resolves.toBeTruthy(); await expect(run(place(41), null, maker.address)).resolves.toBeTruthy();
  });
  it('sees accounts that are hidden in a lookup table', async () => {
    const other = place(40), table = place(50), data = new Uint8Array(56 + 64); data.set(decode58(place(60))!, 56); data.set(decode58(other)!, 88);
    const base64 = signed(message(me.address, [route([{ key: 'lookup:0' }])], { version: 0, lookups: [{ table, writable: [1], readonly: [] }] }), [null]), state = { ...before, [table]: { lamports: 1n, owner: place(51), data }, [other]: token(holding(place(41), me.address, 7n)) };
    await expect(check({ base64, node: network(state, good) })).rejects.toThrow('take another coin');
    await expect(check({ base64, node: network(before, good) })).rejects.toThrow('could not be checked fully');
  });
  it('stops approvals, new owners and closing accounts to somebody else', async () => {
    for (const kind of [4, 6, 13, 26]) await expect(check({ base64: tx([route(), { program: PROGRAM.token, accounts: [{ key: mine.usdc, writable: true }, { key: thief.address }, { key: me.address, signer: true }], data: [kind, ...le(1n)] }]) })).rejects.toThrow('control over your coins');
    const close = (to: string): Do => ({ program: PROGRAM.token, accounts: [{ key: mine.usdc, writable: true }, { key: to, writable: true }, { key: me.address, signer: true }], data: [9] });
    await expect(check({ base64: tx([route(), close(thief.address)]) })).rejects.toThrow('close one of your accounts'); await expect(check({ base64: tx([route(), close(me.address)]) })).resolves.toBeTruthy();
    await expect(check({ base64: tx([route(), { program: PROGRAM.system, accounts: [{ key: me.address, signer: true, writable: true }], data: [1, 0, 0, 0] }]) })).rejects.toThrow('control over your wallet');
  });
  it('stops a swap after which somebody else may spend the coins or owns the wallet', async () => {
    await expect(check({ node: network(before, { ...good, [mine.bonk]: token(holding(bonk, me.address, 905n, { delegate: true })) }) })).rejects.toThrow('somebody else spend');
    await expect(check({ node: network(before, { ...good, [mine.bonk]: token(holding(bonk, me.address, 905n, { closer: true })) }) })).rejects.toThrow('somebody else spend');
    await expect(check({ node: network(before, { ...good, [mine.bonk]: token(holding(bonk, thief.address, 905n)) }) })).rejects.toThrow('somebody else spend');
    await expect(check({ node: network(before, { ...good, [me.address]: { lamports: 999_990_000n, owner: ROUTE, data: new Uint8Array() } }) })).rejects.toThrow('controls your wallet');
  });
  it('refuses programs it does not know, and knows the guard some wallets add', async () => {
    const strange: Do = { program: place(77), accounts: [], data: [1] }, guard: Do = { program: LIGHTHOUSE, accounts: [], data: [1] };
    await expect(check({ base64: tx([route(), strange]) })).rejects.toBeInstanceOf(UnknownRoute); await expect(check({ base64: tx([route(), guard]) })).rejects.toBeInstanceOf(UnknownRoute); await expect(check({ base64: tx([route(), guard]), guarded: true })).resolves.toBeTruthy();
  });
  it('refuses a transaction made for another wallet, and one without a minimum', async () => { await expect(check({ wallet: thief.address })).rejects.toThrow('different wallet'); await expect(check({ quote: { ...quote, minimum: 0n } })).rejects.toThrow('could not be checked'); });
  it('explains a failed test run in plain words', async () => {
    await expect(check({ node: network(before, good, { InstructionError: [2, { Custom: 6001 }] }) })).rejects.toThrow('slippage limit'); await expect(check({ node: network(before, good, 'x', ['insufficient lamports 5']) })).rejects.toThrow('more SOL'); await expect(check({ node: network(before, good, { InstructionError: [2, { Custom: 77 }] }) })).rejects.toThrow('test run');
  });
  it('counts wrapped SOL as SOL in both directions', async () => {
    const out = { ...quote, from: coin(sol, true), to: coin(bonk), input: 500_000_000n }, spent = (left: bigint) => network({ ...before, [mine.usdc]: null }, { ...good, [me.address]: wallet(left), [mine.usdc]: null });
    expect((await check({ quote: out, node: spent(497_000_000n) })).paid).toBe(503_000_000n); await expect(check({ quote: out, node: spent(480_000_000n) })).rejects.toThrow('take more SOL');
    const back = { ...quote, from: coin(usdc), to: coin(sol, true), minimum: 400_000_000n }, got = (now: bigint) => network({ ...before, [mine.bonk]: null }, { ...good, [me.address]: wallet(now), [mine.bonk]: null });
    expect((await check({ quote: back, node: got(1_400_000_000n) })).received).toBe(400_000_000n); await expect(check({ quote: back, node: got(1_300_000_000n) })).rejects.toThrow('less SOL');
    // A tiny swap may never end with nothing, however small its minimum is.
    await expect(check({ quote: { ...back, minimum: 1_000_000n }, node: got(1_000_000_000n) })).rejects.toThrow('less SOL');
  });
});

describe('questions to the Solana network', () => {
  const list = Array.from({ length: 23 }, (_, i) => place(i + 1)), row = (n: number) => ({ lamports: n, owner: PROGRAM.system, data: ['', 'base64'] });
  it('asks for ten accounts at a time and keeps their order', async () => {
    const asked: any[] = [], node = solanaNode('https://node.test', (async (_: string, init: RequestInit) => { const q = JSON.parse(String(init.body)); asked.push(q.params); return Response.json({ result: { value: q.params[0].map((a: string) => row(list.indexOf(a))) } }); }) as unknown as typeof fetch);
    expect((await node.heads(list)).map(a => Number(a!.lamports))).toEqual(list.map((_, i) => i)); expect(asked.map(p => p[0].length)).toEqual([10, 10, 3]); expect(asked[0][1].dataSlice).toEqual({ offset: 0, length: 165 }); expect(await node.accounts([])).toEqual([]);
  });
  it('refuses an answer that leaves accounts out', async () => { const node = solanaNode('https://node.test', (async () => Response.json({ result: { value: [row(1)] } })) as unknown as typeof fetch); await expect(node.heads(list)).rejects.toThrow('did not answer fully'); });
});
describe('what a wallet gives back', () => {
  const m = message(me.address, [route()]);
  it('accepts its signature and knows the transaction id', () => { const r = readSigned(signed(m, [null]), signed(m, [me]), me.address); expect(r.changed).toBe(false); expect(r.id).toMatch(/^[1-9A-HJ-NP-Za-km-z]{80,90}$/); });
  it('notices when the wallet changed something', () => { const more = message(me.address, [route(), { program: LIGHTHOUSE, data: [1] }]); expect(readSigned(signed(m, [null]), signed(more, [me]), me.address).changed).toBe(true); });
  it('refuses a missing or wrong signature', () => { expect(() => readSigned(signed(m, [null]), signed(m, [null]), me.address)).toThrow('did not sign'); expect(() => readSigned(signed(m, [null]), signed(m, [thief]), me.address)).toThrow('did not sign'); expect(() => readSigned(signed(m, [null]), 'x', me.address)).toThrow('cannot read'); });
  it('does not name an id while the market maker still has to sign first', () => { const two = message(maker.address, [route()]); expect(readSigned(signed(two, [null, null]), signed(two, [null, me]), me.address).id).toBeNull(); });
});
