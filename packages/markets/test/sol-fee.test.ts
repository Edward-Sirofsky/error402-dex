import { describe, expect, it, vi } from 'vitest';
import { decode58 } from '../src/base58.js';
import { assemble, FEE_COINS, feeDesk, quoteOurs, SOL, USDC, type Order } from '../src/jupiter.js';
import { buildTransaction, unitLimit, unitPrice, unitPriceOf, type Part } from '../src/sol-build.js';
import { PROGRAM, readTransaction, tokenAccount } from '../src/sol-message.js';
import { solanaNode, type Account } from '../src/sol-rpc.js';
import { land } from '../src/sol-send.js';
import { holding, key, place } from './build.js';

const me = key(1).address, boss = key(2).address, ROUTE = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', hash = place(9), b64 = (...n: number[]) => btoa(String.fromCharCode(...n));
const part = (keys: string[], more: Partial<Part> = {}): Part => ({ programId: ROUTE, accounts: [{ pubkey: me, isSigner: true, isWritable: true }, ...keys.map(pubkey => ({ pubkey, isSigner: false, isWritable: true }))], data: b64(1, 2, 3), ...more });
describe('a Solana transaction put together here', () => {
  it('can be read back, with long lists behind lookup tables', () => {
    const table = place(50), hidden = Array.from({ length: 30 }, (_, i) => place(100 + i)), t = readTransaction(buildTransaction({ payer: me, blockhash: hash, parts: [unitLimit(1000), unitPrice(5n), part([place(3), ...hidden.slice(4, 24)])], tables: { [table]: hidden, [place(51)]: [place(80)] } })).parsed;
    expect(t).toMatchObject({ payer: me, blockhash: hash, signers: 1 }); expect(t.instructions.map(i => i.program)).toEqual([PROGRAM.budget, PROGRAM.budget, ROUTE]); expect(t.instructions[2]!.accounts).toHaveLength(22);
    expect(t.lookups).toHaveLength(1); expect(t.lookups[0]).toMatchObject({ table, writable: hidden.slice(4, 24).map((_, i) => i + 4), readonly: [] }); expect(t.keys).toContain(place(3)); expect(t.keys).not.toContain(hidden[5]);
  });
  it('never asks somebody else to sign, and never grows past what the network takes', () => {
    expect(() => buildTransaction({ payer: me, blockhash: hash, parts: [part([], { accounts: [{ pubkey: boss, isSigner: true, isWritable: false }] })] })).toThrow('somebody else');
    expect(() => buildTransaction({ payer: me, blockhash: hash, parts: [part(Array.from({ length: 40 }, (_, i) => place(60 + i)))] })).toThrow('too long'); expect(() => buildTransaction({ payer: 'x', blockhash: hash, parts: [] })).toThrow('unreadable');
  });
  it('writes and reads the price of the work', () => { for (const n of [0n, 1n, 100_000n, 2n ** 40n]) expect(unitPriceOf([part([]), unitPrice(n)])).toBe(n); expect(unitPriceOf([])).toBe(0n); });
});

const bonk = { ...USDC, id: place(12), symbol: 'BONK', decimals: 5, price: 0.00001 }, sol = { ...SOL, price: 60 }, usdc = { ...USDC, price: 1 }, fee = { receiver: boss, bps: 10 }, account = tokenAccount(boss, USDC.id);
const built = (over: object = {}) => ({ inputMint: SOL.id, outputMint: USDC.id, inAmount: '1000000000', outAmount: '59940000', otherAmountThreshold: '59640300', slippageBps: 50, priceImpactPct: '0.0004', computeBudgetInstructions: [unitPrice(13_000n)], setupInstructions: [], swapInstruction: part([place(3), account]), cleanupInstruction: null, otherInstructions: [], addressesByLookupTableAddress: null, blockhashWithMetadata: { blockhash: [...decode58(hash)!] }, ...over });
const answer = (body: unknown, status = 200) => vi.fn(async (..._: any[]) => Response.json(body, { status })) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
describe('a Solana price with our own fee', () => {
  const ask = { from: sol, to: usdc, input: 1_000_000_000n, wallet: me, fee, account };
  it('asks for exactly our fee, into our account, and shows it', async () => {
    const get = answer(built()), q = await quoteOurs({ ...ask, get }), url = new URL(String(get.mock.calls[0]![0]));
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ platformFeeBps: '10', feeAccount: account, taker: me, slippageBps: 'rtse', amount: '1000000000' }); expect(url.pathname).toBe('/swap/v2/build');
    expect(q).toMatchObject({ output: 59_940_000n, minimum: 59_640_300n, feeBps: 10, ourFeeBps: 10, problem: null, inputUsd: 60, outputUsd: 59.94, impact: 0.0004 }); expect((q.order as Order).requestId).toBeNull();
    const t = readTransaction((q.order as Order).transaction).parsed; expect(t.payer).toBe(me); expect(t.keys).toContain(account);
  });
  it('leaves room for more work than the test run used', async () => { const { route } = (await quoteOurs({ ...ask, get: answer(built()) })).order as Order, limit = (t: string) => { const d = readTransaction(t).parsed.instructions[0]!.data; return d[1]! + d[2]! * 256 + d[3]! * 65_536; }; expect(limit(assemble(route!))).toBe(1_400_000); expect(limit(assemble(route!, 150_000))).toBe(285_000); expect(limit(assemble(route!, 1_300_000))).toBe(1_400_000); });
  it('counts what the network costs, also a new account', async () => { const plain = await quoteOurs({ ...ask, get: answer(built()) }), opening = await quoteOurs({ ...ask, opening: 754_475n, get: answer(built()) }); expect(plain.networkFee).toBeCloseTo(0.000035, 6); expect(opening.networkFee! - plain.networkFee!).toBeCloseTo(0.000754475, 9); });
  it('only shows a price without a wallet', async () => { const get = answer(built()), q = await quoteOurs({ ...ask, wallet: undefined, get }); expect(q).toMatchObject({ order: null, problem: null, networkFee: null }); expect(String(get.mock.calls[0]![0])).toContain(`taker=${boss}`); });
  it('refuses answers for another swap, broken ones and very loose ones', async () => {
    for (const [body, why] of [[built({ outputMint: SOL.id }), 'different swap'], [{ error: 'No routes found' }, 'Nobody trades'], [built({ blockhashWithMetadata: null }), 'did not answer properly'], [built({ swapInstruction: part([], { accounts: [{ pubkey: boss, isSigner: true, isWritable: true }] }) }), 'somebody else']] as const) await expect(quoteOurs({ ...ask, get: answer(body) }), why).rejects.toThrow(why);
    const loose = await quoteOurs({ ...ask, get: answer(built({ otherAmountThreshold: '50000000' })) }); expect(loose.order).toBeNull(); expect(loose.problem).toContain('over 10% less');
  });
  it('never lets slippage or our fee grow past the limits', async () => { const get = answer(built()); await quoteOurs({ ...ask, slippageBps: 9999, fee: { receiver: boss, bps: 900 }, get }); expect(String(get.mock.calls[0]![0])).toContain('slippageBps=1000&platformFeeBps=100&'); });
});
describe('where our fee goes', () => {
  const token = (mint: string, owner = boss, frozen = false): Account => { const data = holding(mint, owner, 0n); if (frozen) data[108] = 2; return { lamports: 1n, owner: PROGRAM.token, data }; }, [U, T, S] = FEE_COINS as [string, string, string];
  const desk = (state: Record<string, Account>, now = { at: 0 }) => { const accounts = vi.fn(async (l: string[]) => l.map(a => state[a] ?? null)); return { accounts, now, find: feeDesk({ accounts }, () => now.at) }; };
  it('takes the dollar side first, and nothing when no side fits', async () => { const d = desk(Object.fromEntries([U, T, S].map(m => [tokenAccount(boss, m), token(m)]))); expect(await d.find(boss, S, U)).toBe(tokenAccount(boss, U)); expect(await d.find(boss, bonk.id, S)).toBe(tokenAccount(boss, S)); expect(await d.find(boss, T, bonk.id)).toBe(tokenAccount(boss, T)); expect(await d.find(boss, bonk.id, place(13))).toBeNull(); });
  it('skips an account that is missing, frozen or not ours', async () => {
    const at = tokenAccount(boss, U), s = { [tokenAccount(boss, S)]: token(S) }; for (const bad of [{}, { [at]: token(U, boss, true) }, { [at]: token(U, me) }, { [at]: token(T) }]) { expect(await desk({ ...s, ...bad } as Record<string, Account>).find(boss, S, U)).toBe(tokenAccount(boss, S)); expect(await desk(bad as Record<string, Account>).find(boss, S, U)).toBeNull(); }
    expect(await feeDesk({ accounts: async () => { throw new Error('off'); } })(boss, S, U)).toBeNull();
  });
  it('remembers what it saw, and looks again soon for a missing one', async () => { const state: Record<string, Account> = {}, d = desk(state); await d.find(boss, bonk.id, U); await d.find(boss, bonk.id, U); expect(d.accounts).toHaveBeenCalledTimes(1); state[tokenAccount(boss, U)] = token(U); d.now.at = 61_000; expect(await d.find(boss, bonk.id, U)).toBe(tokenAccount(boss, U)); d.now.at = 300_000; await d.find(boss, bonk.id, U); expect(d.accounts).toHaveBeenCalledTimes(2); });
});

describe('sending a signed swap', () => {
  type State = 'unknown' | 'waiting' | 'done' | 'failed';
  const run = (states: State[], { said = { result: 'sig' } as object, valid = true } = {}) => { let i = 0; const get = vi.fn(async (_: string, init: RequestInit) => init.mode === 'no-cors' ? Promise.reject(new Error('unreadable')) : Response.json(said)); return { get, done: land({ url: 'https://node', also: ['https://fast'], signed: 'AAAA', id: 'sig', blockhash: 'h', wait: async () => {}, get: get as never, node: { status: async () => states[Math.min(i++, states.length - 1)]!, stillValid: async () => valid } }) }; };
  it('hands it over until it is there', async () => { const r = run(['unknown', 'unknown', 'waiting', 'done']); await r.done; const to = r.get.mock.calls.map(c => c[0]); expect(to.filter(u => u === 'https://node')).toHaveLength(4); expect(to.filter(u => u === 'https://fast')).toHaveLength(2); });
  it('says when nothing was sent, and does not pass on what was refused', async () => { for (const [message, why] of [['Transaction simulation failed: custom program error', 'did not take this swap'], ['Blockhash not found', 'took too long']] as const) { const r = run(['unknown'], { said: { error: { message } } }); await expect(r.done).rejects.toMatchObject({ message: expect.stringContaining(why), sent: false }); expect(r.get.mock.calls.some(c => c[0] === 'https://fast')).toBe(false); } });
  it('knows a failed swap, an expired one and one that nobody can tell yet', async () => { await expect(run(['waiting', 'failed']).done).rejects.toMatchObject({ message: expect.stringContaining('turned this swap down'), sent: false }); await expect(run(['unknown'], { valid: false }).done).rejects.toMatchObject({ message: expect.stringContaining('too busy'), sent: false }); await expect(run(['unknown']).done).rejects.toMatchObject({ sent: true, id: 'sig' }); });
  it('reads what a swap really moved', async () => {
    const held = (mint: string, amount: string, owner = me) => ({ mint, owner, uiTokenAmount: { amount } }), t = { transaction: { message: { accountKeys: [me, boss] } }, meta: { fee: 5000, preBalances: [1_000_000, 0], postBalances: [900_000, 0], preTokenBalances: [held(USDC.id, '10')], postTokenBalances: [held(USDC.id, '70'), held(USDC.id, '5', boss)] } };
    const moved = await solanaNode('https://node', answer({ result: t })).moved('s', me); expect(moved.get(USDC.id)).toBe(60n); expect(moved.get(SOL.id)).toBe(-95_000n); await expect(solanaNode('https://node', answer({ result: null })).moved('s', me)).rejects.toThrow('does not show');
  });
});
