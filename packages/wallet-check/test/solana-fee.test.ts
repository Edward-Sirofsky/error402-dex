// A whole Solana swap with our own fee, against a stand-in network: price, test run, signature, sending, result.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toBase64 } from '../../markets/src/base58';
import { FEE_COINS, SOL, USDC, type Order } from '../../markets/src/jupiter';
import { unitPrice } from '../../markets/src/sol-build';
import { decode58 } from '../../markets/src/base58';
import { PROGRAM, readTransaction, tokenAccount } from '../../markets/src/sol-message';
import { holding, key, place, signed } from '../../markets/test/build';
import type { Account } from '../../markets/src/sol-rpc';
import { counted, ENGINES, queue, type Balances, type Wallet } from '../src/live/engines';
import { openAccounts, spots } from '../src/live/fee-accounts';

const me = key(1), boss = key(2).address, hash = place(9), ROUTE = 'JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4', mine = tokenAccount(me.address, USDC.id), ours = tokenAccount(boss, USDC.id);
type State = Record<string, Account>;
const wallet = (lamports: bigint): Account => ({ lamports, owner: PROGRAM.system, data: new Uint8Array() }), usdc = (owner: string, amount: bigint): Account => ({ lamports: 2_039_280n, owner: PROGRAM.token, data: holding(USDC.id, owner, amount) });
const before: State = { [me.address]: wallet(5_000_000_000n), [mine]: usdc(me.address, 0n), [ours]: usdc(boss, 0n) }, after: State = { ...before, [me.address]: wallet(3_999_960_000n), [mine]: usdc(me.address, 59_900_000n) };
const raw = (a?: Account) => a ? { lamports: Number(a.lamports), owner: a.owner, data: [toBase64(a.data), 'base64'] } : null;
/** Everything the page asks for on the way. `runs`: how the test runs end, the last one for all that follow. */
function world({ runs = [null] as unknown[], state = before, sendError = '', least = ['59640300'], busy = 0 } = {}) {
  const calls: string[] = [], sent: string[] = []; let n = 0, asked = 0;
  const get = async (url: string | URL, init?: RequestInit) => {
    const u = String(url); if (u.includes('/swap/v2/build')) { calls.push('build'); if (busy-- > 0) return new Response('Too many', { status: 429 }); return Response.json({ inputMint: SOL.id, outputMint: USDC.id, inAmount: '1000000000', outAmount: '59940000', otherAmountThreshold: least[Math.min(asked++, least.length - 1)], slippageBps: 50, computeBudgetInstructions: [unitPrice(1n)], setupInstructions: [], swapInstruction: { programId: ROUTE, accounts: [[me.address, true], [mine, false], [ours, false]].map(([pubkey, isSigner]) => ({ pubkey, isSigner, isWritable: true })), data: 'AQID' }, otherInstructions: [], blockhashWithMetadata: { blockhash: [...decode58(hash)!] } }); }
    if (u.includes('/swap/v2/order')) { calls.push('order'); return Response.json({ inputMint: SOL.id, outputMint: USDC.id, inAmount: '1000000000', outAmount: '59990000', otherAmountThreshold: '59690000', slippageBps: 50, router: 'iris', transaction: 'AAAA', requestId: 'r' }); }
    const { method, params } = JSON.parse(String(init!.body)) as { method: string; params: any[] }; if (init!.mode === 'no-cors') { calls.push('fast'); throw new Error('unreadable'); } calls.push(method); const ok = (result: unknown) => Response.json({ result });
    if (method === 'getMultipleAccounts') return ok({ value: params[0].map((a: string) => raw(state[a])) });
    if (method === 'simulateTransaction') { const err = runs[Math.min(n++, runs.length - 1)]; return ok({ context: { slot: 1 }, value: { err, logs: [], accounts: params[1].accounts.addresses.map((a: string) => raw(after[a])), unitsConsumed: 150_000 } }); }
    if (method === 'sendTransaction') { sent.push(params[0]); return sendError ? Response.json({ error: { message: sendError } }) : ok('sig'); }
    if (method === 'getSignatureStatuses') return ok({ value: [sendError ? null : { err: null, confirmationStatus: 'confirmed' }] });
    if (method === 'getTransaction') return ok({ transaction: { message: { accountKeys: [me.address] } }, meta: { fee: 5000, preBalances: [5e9], postBalances: [3_999_995_000], preTokenBalances: [], postTokenBalances: [{ mint: USDC.id, owner: me.address, uiTokenAmount: { amount: '59912345' } }] } });
    if (method === 'getMinimumBalanceForRentExemption') return ok(754_475); return ok({ value: true });
  };
  vi.stubGlobal('fetch', vi.fn(get)); return { calls, sent };
}
const connected = (sign = async (list: string[]) => list.map(t => signed(readTransaction(t).message, [me]))) => ({ chain: 'solana', name: 'Test', icon: null, address: me.address, watch: () => () => {}, close: () => {}, sign: vi.fn(sign) }) as unknown as Wallet & { sign: ReturnType<typeof vi.fn> };
const ask = { from: { ...SOL, price: 60 }, to: { ...USDC, price: 1 }, input: 1_000_000_000n, wallet: me.address, slippageBps: null, fee: { receiver: boss, bps: 10 } };
/** Lets twenty seconds pass at once while something waits. */
const soon = async <T>(work: Promise<T>): Promise<T> => { work.catch(() => {}); await vi.advanceTimersByTimeAsync(20_000); return work; };
beforeEach(() => { queue.clear(); const kept = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } }); vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 }); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('a Solana swap with our fee', () => {
  it('goes from price to result, with exactly one signature', async () => {
    const w = world(), quote = await ENGINES.solana.quote(ask), me2 = connected(), steps: string[] = []; expect(quote).toMatchObject({ ourFeeBps: 10, feeBps: 10, problem: null });
    const result = await ENGINES.solana.swap({ quote, wallet: me2, fee: ask.fee, onStep: s => steps.push(s) });
    expect(result).toMatchObject({ paid: 1_000_000_000n, received: 59_912_345n }); expect(steps).toEqual(['checking', 'signing', 'sending']); expect(me2.sign).toHaveBeenCalledTimes(1);
    // What was signed is what was tried out: room for the work, our account in it, and nothing sent before the signature.
    const t = readTransaction(w.sent[0]!).parsed; expect(t.keys).toContain(ours); const d = t.instructions[0]!.data; expect(d[1]! + d[2]! * 256 + d[3]! * 65_536).toBe(285_000); expect(w.calls.indexOf('sendTransaction')).toBeGreaterThan(w.calls.lastIndexOf('simulateTransaction')); expect(w.calls).toContain('fast'); expect(w.calls).not.toContain('order');
  });
  it('tries a second time when prices jumped during the test run', async () => { world({ runs: [null, { InstructionError: [2, { Custom: 6001 }] }, null] }); const quote = await ENGINES.solana.quote(ask), me2 = connected(); await expect(ENGINES.solana.swap({ quote, wallet: me2, fee: ask.fee, onStep: () => {} })).resolves.toMatchObject({ received: 59_912_345n }); });
  it('takes another way when the first one no longer works, but only for the agreed minimum', async () => {
    const bad = { InstructionError: [2, { Custom: 6001 }] }, w = world({ runs: [bad, bad, bad, null] }), quote = await ENGINES.solana.quote(ask), me2 = connected(); await expect(ENGINES.solana.swap({ quote, wallet: me2, fee: ask.fee, onStep: () => {} })).resolves.toMatchObject({ received: 59_912_345n }); expect(w.calls.filter(c => c === 'build')).toHaveLength(2); expect(me2.sign).toHaveBeenCalledTimes(1);
    const less = world({ runs: [bad, bad, bad, null], least: ['59640300', '59640299'] }), again = await ENGINES.solana.quote(ask), me3 = connected(); await expect(ENGINES.solana.swap({ quote: again, wallet: me3, fee: ask.fee, onStep: () => {} })).rejects.toThrow('price moved'); expect(me3.sign).not.toHaveBeenCalled(); expect(less.sent).toEqual([]);
  });
  it('asks again when Jupiter is busy, instead of going without our fee', async () => {
    const w = world({ busy: 2 }), rough: unknown[] = [], quote = await soon(ENGINES.solana.quote({ ...ask, onRough: q => rough.push(q) })); expect(quote).toMatchObject({ ourFeeBps: 10, output: 59_940_000n }); expect(w.calls.filter(c => c === 'build')).toHaveLength(3); expect(rough).toEqual([expect.objectContaining({ rough: true, order: null, ourFeeBps: 10, output: 59_990_000n * 9990n / 10_000n })]); expect(quote.rough).toBeUndefined();
  });
  it('keeps swaps possible when Jupiter stays busy', async () => { const w = world({ busy: 99 }); await expect(soon(ENGINES.solana.quote(ask))).resolves.toMatchObject({ ourFeeBps: 0 }); expect(w.calls.filter(c => c === 'build')).toHaveLength(4); });
  it('asks at most five times in ten seconds, and only for the newest amount', async () => {
    const w = world(); for (let i = 0; i < 5; i++) await ENGINES.solana.quote(ask); const old = ENGINES.solana.quote(ask).catch(e => (e as Error).message), last = ENGINES.solana.quote(ask);
    await vi.advanceTimersByTimeAsync(5000); await expect(old).resolves.toContain('newer price'); expect(w.calls.filter(c => c === 'build')).toHaveLength(5); await expect(soon(last)).resolves.toMatchObject({ ourFeeBps: 10 }); expect(w.calls.filter(c => c === 'build')).toHaveLength(6);
  });
  it('counts a swap in until the balances have caught up', () => {
    const of = (sol: bigint, usd: bigint): Balances => ({ of: c => c.id === SOL.id ? sol : c.id === USDC.id ? usd : 0n, coins: [{ coin: SOL, amount: sol }, { coin: USDC, amount: usd }].filter(c => c.amount), hidden: 0 }), moved = { from: USDC, to: SOL, paid: 1_474_637n, received: 24_442_300n, was: 1_474_637n, until: 1000 };
    const old = counted(of(5_947_100n, 1_474_637n), moved, 500); expect(old.of(USDC)).toBe(0n); expect(old.of(SOL)).toBe(30_389_400n); expect(old.coins.map(c => c.amount)).toEqual([30_389_400n]);
    const fresh = of(30_389_400n, 0n); expect(counted(fresh, moved, 500)).toBe(fresh); const late = of(1n, 1_474_637n); expect(counted(late, moved, 2000)).toBe(late); expect(counted(of(0n, 1_474_637n), moved, 500).coins).toEqual([{ coin: SOL, amount: 24_442_300n }]);
  });
  it('never opens the wallet when the test runs keep failing', async () => { const w = world({ runs: [{ InstructionError: [2, { Custom: 6001 }] }] }), quote = await ENGINES.solana.quote(ask), me2 = connected(); await expect(ENGINES.solana.swap({ quote, wallet: me2, fee: ask.fee, onStep: () => {} })).rejects.toThrow('price moved past your slippage'); expect(me2.sign).not.toHaveBeenCalled(); expect(w.sent).toEqual([]); });
  it('says that nothing was sent when the network refuses it, and does not block the next swap', async () => { world({ sendError: 'custom program error' }); const quote = await ENGINES.solana.quote(ask); await expect(ENGINES.solana.swap({ quote, wallet: connected(), fee: ask.fee, onStep: () => {} })).rejects.toMatchObject({ sent: false }); expect(localStorage.getItem('error402-open-swaps') ?? '[]').toBe('[]'); });
  it('takes the way without a fee when our account is not there', async () => { const none = key(5).address, w = world(), quote = await ENGINES.solana.quote({ ...ask, fee: { receiver: none, bps: 10 } }); expect(quote.ourFeeBps).toBe(0); expect((quote.order as Order).requestId).toBe('r'); expect(w.calls).toContain('order'); });
});

describe('opening the fee accounts', () => {
  const made = Object.fromEntries(FEE_COINS.map(mint => [tokenAccount(boss, mint), { lamports: 1n, owner: PROGRAM.token, data: holding(mint, boss, 0n) }])) as State;
  const node = (after: State, had = 10_000_000n, left = 8_000_000n, error: unknown = null) => ({ rent: async () => 754_475n, accounts: async (l: string[]) => l.map(a => a === me.address ? wallet(had) : null), simulate: vi.fn(async (_: string, l: string[]) => ({ error, logs: [], slot: 1, units: 1, accounts: l.map(a => a === me.address ? wallet(left) : after[a] ?? null) })) });
  const run = async (n: ReturnType<typeof node>, sign = async (t: string) => signed(readTransaction(t).message, [me])) => openAccounts({ payer: me.address, receiver: boss, missing: await spots(boss, n), node: n, blockhash: hash, sign });
  it('opens all three for the fee wallet, paid by any other', async () => {
    const out = await run(node(made)), t = readTransaction(out.base64).parsed; expect(t.payer).toBe(me.address); expect(t.signers).toBe(1); expect(out.blockhash).toBe(hash);
    const steps = t.instructions.filter(i => i.program === PROGRAM.associated); expect(steps.map(i => i.accounts[1])).toEqual(FEE_COINS.map(m => tokenAccount(boss, m))); for (const s of steps) { expect(s.accounts[2]).toBe(boss); expect([...s.data]).toEqual([1]); }
  });
  it('stops before the wallet opens when anything is odd', async () => {
    const sign = vi.fn(async (t: string) => t), thief = { ...made, [tokenAccount(boss, USDC.id)]: usdc(me.address, 0n) };
    for (const [n, why] of [[node({}), 'something else'], [node(thief), 'something else'], [node(made, 10_000_000n, 1_000_000n), 'something else'], [node(made, 1n, 1n, 'InsufficientFundsForRent'), 'needs about'], [node(made, 1n, 1n, 'Odd'), 'test run failed']] as const) await expect(run(n, sign)).rejects.toThrow(why); expect(sign).not.toHaveBeenCalled();
    await expect(run(node(made), sign)).rejects.toThrow('did not sign');
  });
});
