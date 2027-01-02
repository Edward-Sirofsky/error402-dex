import { describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { ed25519 } from '@noble/curves/ed25519';
import { decodeFunctionData, encodeFunctionData, erc20Abi, getAddress, parseTransaction, recoverTransactionAddress, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { bytesToHex } from '@noble/hashes/utils';
import { encode58, fromBase64, toBase64 } from '../../../packages/markets/src/base58';
import { PROGRAM, readTransaction, signedBy, tokenAccount } from '../../../packages/markets/src/sol-message';
import { SOL, USDC } from '../../../packages/markets/src/jupiter';
import { AVALANCHE_COINS, AVAX, KYBER_ROUTER } from '../../../packages/markets/src/kyber';
import type { Coin } from '../../../packages/markets/src/types';
import { bitcoinAddress, evmAddress, solanaAddress } from '../src/core/keys';
import { signEvm, signSolana, type EvmTransaction } from '../src/core/sign';
import { groups, isWallet, lookalike, readAddress, short } from '../src/net/address';
import { dollars, have, nice, readAmount } from '../src/net/amount';
import { bitcoinPayments, isBitcoin, mostOf, plan, signBitcoin, type Piece } from '../src/net/bitcoin';
import { evmPayments } from '../src/net/evm';
import { BTC, ETH, ETHEREUM_COINS } from '../src/net/networks';
import { readReceiver } from '../src/net/request';
import { solanaPayments } from '../src/net/solana';
import { buildPayment, checkPayment, compile, NETWORK_FEE, type Payment } from '../src/net/solana-tx';

const evmKey = new Uint8Array(randomBytes(32)), me = evmAddress(evmKey), solKey = new Uint8Array(randomBytes(32)), sol = solanaAddress(solKey), friend = solanaAddress(new Uint8Array(randomBytes(32))), them = evmAddress(new Uint8Array(randomBytes(32)));
const hash58 = encode58(new Uint8Array(randomBytes(32))), usdc = AVALANCHE_COINS[1]!, t22: Coin = { ...USDC, id: friend, program: PROGRAM.token2022 };

describe('signing on Avalanche', () => {
  const tx: EvmTransaction = { chainId: 43114, to: them, data: '0x', value: 5n, gas: 21000n, nonce: 7, maxFeePerGas: 30_000_000_000n, maxPriorityFeePerGas: 1_000_000_000n };
  it('gives byte for byte what a second library gives', async () => { const other = privateKeyToAccount(`0x${bytesToHex(evmKey)}`); for (let i = 0; i < 40; i++) { const t = { ...tx, nonce: i, value: BigInt(`0x${randomBytes(9).toString('hex')}`), data: `0x${randomBytes(i).toString('hex')}` as Hex }, ours = await signEvm(t, evmKey, me); expect(ours.raw).toBe(await other.signTransaction({ type: 'eip1559', ...t })); } });
  it('is only valid on Avalanche and only from this account', async () => { const { raw } = await signEvm(tx, evmKey, me); expect(parseTransaction(raw).chainId).toBe(43114); expect(await recoverTransactionAddress({ serializedTransaction: raw as never })).toBe(me); await expect(signEvm(tx, evmKey, them)).rejects.toThrow('did not match'); });
});

describe('payments on Solana', () => {
  const pay = (coin: Coin, amount = 1_234_567n): Payment => ({ from: sol, to: friend, coin, amount });
  it.each([['SOL', SOL], ['USDC', USDC], ['a Token-2022 coin', t22]])('builds a payment in %s that reads back as exactly that', (_, coin) => {
    const p = coin === t22 ? { ...pay(coin), to: solanaAddress(new Uint8Array(32).fill(9)) } : pay(coin), base64 = buildPayment(p, hash58); expect(checkPayment(base64, p).blockhash).toBe(hash58); const t = readTransaction(base64); expect(t.parsed.payer).toBe(sol); expect(t.signatures.length).toBe(1); expect(t.parsed.writable).toContain(p.to === p.from || coin.native ? p.to : tokenAccount(p.to, coin.id, coin.program));
  });
  it('notices when anything in it was changed', () => {
    const p = pay(USDC), base64 = buildPayment(p, hash58); for (const wrong of [{ ...p, amount: p.amount + 1n }, { ...p, to: sol }, { ...p, coin: { ...USDC, decimals: 9 } }, { ...p, coin: t22 }, { ...p, from: friend }, { ...p, coin: SOL }]) expect(() => checkPayment(base64, wrong)).toThrow();
    const raw = fromBase64(base64); let noticed = 0; const body = raw.slice(65), at = body.length - 9; for (let i = at; i < body.length; i++) { const bad = raw.slice(); bad[65 + i]! ^= 1; try { checkPayment(toBase64(bad), p); } catch { noticed++; } } expect(noticed).toBe(9);
  });
  it('refuses an extra instruction', () => { const p = pay(SOL), extra = compile(sol, [{ program: PROGRAM.system, keys: [{ address: sol, signer: true, writable: true }, { address: friend, writable: true }], data: Uint8Array.of(2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0) }], hash58); expect(() => checkPayment(extra, p)).toThrow('network fee'); });
  it('signs for the right account and nothing else', () => { const base64 = buildPayment(pay(SOL), hash58), signed = signSolana(base64, solKey, sol); expect(signedBy(readTransaction(signed), sol)).toBe(true); expect(readTransaction(signed).message).toEqual(readTransaction(base64).message); expect(() => signSolana(base64, solKey, friend)).toThrow('did not match'); expect(() => signSolana(buildPayment({ ...pay(SOL), from: friend, to: sol }, hash58), solKey, sol)).toThrow('does not ask'); });

  /** A pretend Solana network that carries out payments, or cheats when told to. */
  const network = ({ balance = 1_000_000_000n, tokens = 5_000_000n, receiverOpen = true, cheat = 0n, error = null as unknown, owner = PROGRAM.system as string, statuses = ['confirmed'] as (string | null)[], sendError = '' } = {}) => {
    const token = (who: string, amount: bigint) => { const d = new Uint8Array(165); d.set(fromBase64(toBase64(Uint8Array.from(raw(USDC.id)))), 0); d.set(raw(who), 32); new DataView(d.buffer).setBigUint64(64, amount, true); d[108] = 1; return { lamports: 2_039_280, owner: PROGRAM.token, data: [toBase64(d), 'base64'] }; }, plain = (n: bigint, o = PROGRAM.system as string) => ({ lamports: Number(n), owner: o, data: ['', 'base64'] });
    const calls: string[] = []; let asked = 0;
    const get = (async (_: string, init: RequestInit) => {
      const { method, params } = JSON.parse(init.body as string) as { method: string; params: any[] }; calls.push(method); const say = (result: unknown) => Response.json({ result });
      if (method === 'getLatestBlockhash') return say({ value: { blockhash: hash58 } });
      if (method === 'getMultipleAccounts') return say({ value: (params[0] as string[]).map((a, i) => i === 0 ? plain(balance) : i === 1 ? plain(5n, owner) : i === 2 ? token(sol, tokens) : receiverOpen ? token(friend, 10n) : null) });
      if (method === 'simulateTransaction') { const t = readTransaction(params[0] as string), own = t.parsed.instructions.at(-1)!, isToken = own.program === PROGRAM.token, amount = isToken ? new DataView(own.data.buffer, own.data.byteOffset).getBigUint64(1, true) : new DataView(own.data.buffer, own.data.byteOffset).getBigUint64(4, true); return say({ context: { slot: 1 }, value: { err: error, logs: [], accounts: isToken ? [plain(balance - NETWORK_FEE - cheat - (receiverOpen ? 0n : 2_039_280n)), plain(5n), token(sol, tokens - amount), token(friend, (receiverOpen ? 10n : 0n) + amount)] : [plain(balance - amount - NETWORK_FEE - cheat), plain(5n + amount)] } }); }
      if (method === 'sendTransaction') return sendError ? Response.json({ error: { message: sendError } }) : say('id'); if (method === 'isBlockhashValid') return say({ value: false });
      if (method === 'getSignatureStatuses') { const s = statuses[Math.min(asked++, statuses.length - 1)]; return say({ value: [s === null ? null : s === 'failed' ? { err: 1, confirmationStatus: 'confirmed' } : { err: null, confirmationStatus: s }] }); } throw new Error(method);
    }) as typeof fetch; return { calls, api: solanaPayments('https://node', get) };
  };
  const raw = (address: string) => { const out = [...Array(32).keys()].map(() => 0), text = address; let n = 0n; for (const c of text) n = n * 58n + BigInt('123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'.indexOf(c)); for (let i = 31; i >= 0; i--) { out[i] = Number(n & 255n); n >>= 8n; } return Uint8Array.from(out); };
  it('prepares a payment and says what it costs', async () => { const r = await network().api.prepare(pay(SOL)); expect([r.fee, r.opening, r.arrives, r.fresh]).toEqual([NETWORK_FEE, 0n, 1_234_567n, false]); const q = await network({ receiverOpen: false }).api.prepare(pay(USDC)); expect(q.opening).toBe(2_039_280n); expect(q.arrives).toBe(1_234_567n); });
  it('stops when the test run shows something else', async () => {
    await expect(network({ cheat: 1n }).api.prepare(pay(SOL))).rejects.toThrow('more would leave'); await expect(network({ cheat: 1n }).api.prepare(pay(USDC))).rejects.toThrow('more would leave'); await expect(network({ error: { InstructionError: [2, 'x'] } }).api.prepare(pay(SOL))).rejects.toThrow('test run'); await expect(network({ tokens: 5n }).api.prepare(pay(USDC))).rejects.toThrow('that much USDC');
    await expect(network({ balance: 10n }).api.prepare(pay(SOL))).rejects.toThrow('after the network fee'); await expect(network({ owner: PROGRAM.token }).api.prepare(pay(SOL))).rejects.toThrow('not to a wallet');
  });
  const now = async () => {};
  it('follows a payment to its end', async () => {
    await expect(network({ statuses: [null, 'processed', 'confirmed'] }).api.send('AA==', 'id', hash58, now)).resolves.toBeUndefined(); await expect(network({ statuses: ['failed'] }).api.send('AA==', 'id', hash58, now)).rejects.toMatchObject({ sent: false }); await expect(network({ statuses: [null] }).api.send('AA==', 'id', hash58, now)).rejects.toMatchObject({ sent: false, message: expect.stringContaining('too busy') });
    await expect(network({ statuses: [null], sendError: 'Blockhash not found' }).api.send('AA==', 'id', hash58, now)).rejects.toThrow('too long'); await expect(network({ statuses: ['processed'] }).api.send('AA==', 'id', hash58, now)).rejects.toMatchObject({ sent: true, id: 'id' });
  });
});

describe('payments on Avalanche', () => {
  const chain = (over: Record<string, unknown> = {}) => { const sent: Hex[] = []; const c = { estimateFeesPerGas: async () => ({ maxFeePerGas: 30_000_000_000n, maxPriorityFeePerGas: 1n }), getBalance: async () => 10n ** 18n, readContract: async () => 5_000_000n, getCode: async () => undefined, getTransactionCount: async () => 3, call: async () => ({ data: `0x${'1'.padStart(64, '0')}` }), estimateGas: async () => 21_000n, sendRawTransaction: async ({ serializedTransaction }: { serializedTransaction: Hex }) => { sent.push(serializedTransaction); return (await signedHash(serializedTransaction)); }, ...over }; return { sent, api: evmPayments('avalanche', c as never) }; };
  const signedHash = async (raw: Hex) => { const { keccak256 } = await import('viem'); return keccak256(raw); }, sign = (t: EvmTransaction) => signEvm(t, evmKey, me);
  it('prepares AVAX and coins', async () => {
    const a = await chain().api.prepare({ from: me, to: them, coin: AVAX, amount: 100n }); expect([a.tx.to, a.tx.value, a.tx.data, a.tx.gas, a.fresh]).toEqual([them, 100n, '0x', 21_000n, false]);
    const b = await chain({ estimateGas: async () => 40_000n }).api.prepare({ from: me, to: them, coin: usdc, amount: 100n }), d = decodeFunctionData({ abi: erc20Abi, data: b.tx.data }); expect([b.tx.to, b.tx.value, b.tx.gas, d.functionName, d.args]).toEqual([usdc.id, 0n, 50_000n, 'transfer', [them, 100n]]);
  });
  it('stops before signing when something is off', async () => {
    const p = { from: me, to: them, coin: AVAX, amount: 100n }; await expect(chain({ getBalance: async () => 99n }).api.prepare(p)).rejects.toThrow('that much AVAX'); await expect(chain({ getBalance: async () => 200n }).api.prepare(p)).rejects.toThrow('after the network fee'); await expect(chain({ estimateFeesPerGas: async () => ({ maxFeePerGas: 10n ** 13n, maxPriorityFeePerGas: 1n }) }).api.prepare(p)).rejects.toThrow('more expensive'); await expect(chain({ estimateGas: async () => 10n ** 8n }).api.prepare(p)).rejects.toThrow('too much network fee');
    await expect(chain().api.prepare({ ...p, coin: usdc, to: usdc.id as Address })).rejects.toThrow('itself'); await expect(chain({ call: async () => ({ data: `0x${'0'.repeat(64)}` }) }).api.prepare({ ...p, coin: usdc })).rejects.toThrow('test run');
  });
  it('keeps the network fee back when everything is sent', async () => { expect(await chain().api.most(me, them)).toBe(10n ** 18n - 21_000n * 30_000_000_000n); expect(await chain({ getBalance: async () => 5n }).api.most(me, them)).toBe(0n); });
  it('hands the same signed payment over again after a lost answer, and never signs twice', async () => {
    const signed = await sign({ chainId: 43114, to: them, data: '0x', value: 1n, gas: 21000n, nonce: 1, maxFeePerGas: 1n, maxPriorityFeePerGas: 1n }); let n = 0; expect(await chain({ sendRawTransaction: async () => { if (!n++) throw new Error('fetch failed'); return signed.hash; } }).api.broadcast(signed)).toBe(signed.hash); expect(n).toBe(2);
    expect(await chain({ sendRawTransaction: async () => { throw new Error('already known'); } }).api.broadcast(signed)).toBe(signed.hash); await expect(chain({ sendRawTransaction: async () => { throw new Error('fetch failed'); }, getTransaction: async () => { throw new Error('none'); } }).api.broadcast(signed)).rejects.toMatchObject({ sent: true, id: signed.hash }); await expect(chain({ sendRawTransaction: async () => { throw new Error('nonce too low'); } }).api.broadcast(signed)).rejects.toMatchObject({ sent: false });
  });
  it('lets the swap engine do this swap and nothing else', async () => {
    const swap = { from: usdc, input: 700n }, { api, sent } = chain(), wallet = api.swapper(me, swap, sign), ask = (over: object) => wallet.request({ method: 'eth_sendTransaction', params: [{ from: me, to: KYBER_ROUTER, data: '0x12', value: '0x0', gas: '0x5208', chainId: '0xa86a', ...over }] }), approve = (spender: Address, amount: bigint) => ({ to: usdc.id, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [spender, amount] }) });
    expect(await wallet.request({ method: 'eth_accounts' })).toEqual([me]); await expect(wallet.request({ method: 'personal_sign' })).rejects.toMatchObject({ code: 4200 });
    expect(await ask(approve(KYBER_ROUTER, 700n))).toMatch(/^0x/); expect(await ask({})).toMatch(/^0x/); expect(sent.length).toBe(2);
    for (const bad of [approve(KYBER_ROUTER, 701n), approve(them, 700n), { to: them }, { value: '0x1' }, { from: them }, { chainId: '0x1' }, { gas: '0xffffff' }, { to: usdc.id, data: encodeFunctionData({ abi: erc20Abi, functionName: 'transfer', args: [them, 1n] }) }, { to: AVALANCHE_COINS[2]!.id, data: approve(KYBER_ROUTER, 700n).data }]) await expect(ask(bad)).rejects.toMatchObject({ code: 4200 }); expect(sent.length).toBe(2);
  });
});

describe('payments on Ethereum', () => {
  const usdt = ETHEREUM_COINS[2]!, c = (over: object = {}) => evmPayments('ethereum', { estimateFeesPerGas: async () => ({ maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1n }), getBalance: async () => 10n ** 18n, readContract: async () => 5_000_000n, getCode: async () => undefined, getTransactionCount: async () => 3, call: async () => ({ data: undefined }), estimateGas: async () => 50_000n, ...over } as never);
  it('sends coins that answer a good transfer with nothing, like USDT', async () => { const r = await c().prepare({ from: me, to: them, coin: usdt, amount: 100n }); expect([r.chain, r.tx.chainId, r.tx.to]).toEqual(['ethereum', 1, usdt.id]); });
  it('names its own coin and network in every message', async () => { await expect(c({ getBalance: async () => 1n }).prepare({ from: me, to: them, coin: usdt, amount: 100n })).rejects.toThrow('more ETH'); await expect(c({ estimateFeesPerGas: async () => { throw new Error('x'); } }).prepare({ from: me, to: them, coin: ETH, amount: 1n })).rejects.toThrow('Ethereum network'); });
  it('stops a payment that would burn a fortune in fees', async () => { await expect(c({ estimateGas: async () => 2_000_000n }).prepare({ from: me, to: them, coin: usdt, amount: 100n })).rejects.toThrow('too much network fee'); });
});

describe('payments on Bitcoin', () => {
  const key = new Uint8Array(randomBytes(32)), from = bitcoinAddress(key), txid = (n: number) => n.toString(16).padStart(64, 'a'), piece = (n: number, amount: bigint): Piece => ({ txid: txid(n), index: n, amount }), mine = [piece(1, 50_000n), piece(2, 200_000n), piece(3, 600n)];
  const kinds = { 'bc1q': bitcoinAddress(new Uint8Array(randomBytes(32))), 'bc1p': 'bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr', '1…': '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa', '3…': '3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy' };
  it.each(Object.entries(kinds))('pays to an address that starts with %s, and the rest comes back', (_, to) => {
    const p = plan({ from, to, amount: 100_000n }, mine, 5); expect(p.pieces).toEqual([mine[1]]); expect(p.amount + p.change + p.fee).toBe(200_000n); const { raw, id } = signBitcoin(p, key), size = raw.length / 2; expect(id).toMatch(/^[0-9a-f]{64}$/); expect(Number(p.fee)).toBeGreaterThan(5 * 130); expect(Number(p.fee)).toBeLessThan(5 * size);
  });
  it('pays at least the rate it promised, for any number of pieces', async () => { const { Transaction } = await import('@scure/btc-signer'); for (const n of [1, 2, 5, 20]) for (const rate of [1, 3.3, 40]) { const p = plan({ from, to: kinds['bc1p'], amount: BigInt(n) * 100_000n - 90_000n }, Array.from({ length: n }, (_, i) => piece(i + 1, 100_000n)), rate), t = Transaction.fromRaw(Uint8Array.from(Buffer.from(signBitcoin(p, key).raw, 'hex'))); expect(Number(p.fee) / t.vsize).toBeGreaterThanOrEqual(rate * .99); expect(Number(p.fee) / t.vsize).toBeLessThan(rate * 1.06 + 550 / t.vsize); } });
  it('never spends tiny pieces, which can carry collectibles', () => { expect(() => plan({ from, to: kinds['bc1q'], amount: 249_900n }, mine, 1)).toThrow('after the network fee'); expect(mostOf(kinds['bc1q'], mine, 1)).toBeLessThan(250_000n); });
  it('can send everything', () => { const all = mostOf(kinds['bc1q'], mine, 2), p = plan({ from, to: kinds['bc1q'], amount: all }, mine, 2); expect(p.change).toBe(0n); expect(p.amount + p.fee).toBe(250_000n); signBitcoin(p, key); });
  it('refuses what does not add up', () => {
    const p = plan({ from, to: kinds['bc1q'], amount: 100_000n }, mine, 5); expect(() => signBitcoin({ ...p, amount: p.amount + 1n }, key)).toThrow('add up'); expect(() => signBitcoin({ ...p, change: 0n, fee: p.fee + p.change }, key)).not.toThrow(); expect(() => signBitcoin({ ...p, from: kinds['bc1q'] }, key)).toThrow('did not match'); expect(() => signBitcoin({ ...p, pieces: [{ ...p.pieces[0]!, amount: 9_000_000n }], fee: 8_900_000n - p.change }, key)).toThrow('add up');
    expect(() => plan({ from, to: kinds['bc1q'], amount: 545n }, mine, 5)).toThrow('too little'); expect(() => plan({ from, to: kinds['bc1q'], amount: 1000n }, mine, 4000)).toThrow('more expensive'); expect(() => plan({ from, to: kinds['bc1q'], amount: 900_000n }, mine, 1)).toThrow('that much BTC');
  });
  const server = (o: { utxo?: unknown[]; post?: () => Response; status?: () => Response } = {}) => { const posts: string[] = []; const get = (async (url: string, init?: RequestInit) => { if (init?.method === 'POST') { posts.push(init.body as string); return o.post?.() ?? new Response('id'); } if (url.endsWith('/utxo')) return Response.json(o.utxo ?? [{ txid: txid(1), vout: 0, value: 80_000, status: { confirmed: true } }, { txid: txid(2), vout: 1, value: 70_000, status: { confirmed: false } }]); if (url.endsWith('/status')) return o.status?.() ?? new Response('no', { status: 404 }); if (url.endsWith('recommended')) return Response.json({ halfHourFee: 2 }); return Response.json({ chain_stats: { funded_txo_sum: 100, spent_txo_sum: 40 }, mempool_stats: { funded_txo_sum: 5, spent_txo_sum: 0 } }); }) as typeof fetch; return { posts, api: bitcoinPayments(['https://one', 'https://two'], get, async () => {}) }; };
  const pay = (amount: bigint) => ({ from, to: kinds['bc1q'], amount, coin: { symbol: 'BTC' } as never });
  it('waits for money that is still arriving, but not for its own change', async () => { const { api } = server(); expect(await api.balance(from)).toBe(65n); await expect(api.prepare(pay(100_000n), new Set())).rejects.toThrow('still arriving'); const r = await api.prepare(pay(100_000n), new Set([txid(2)])); expect(r.plan.pieces.length).toBe(2); expect(r.fresh).toBe(false); });
  it('says clearly whether a payment went out', async () => {
    await expect(server().api.send({ raw: '00', id: 'id' })).resolves.toBeUndefined(); await expect(server({ post: () => new Response('txn-already-in-mempool', { status: 400 }) }).api.send({ raw: '00', id: 'id' })).resolves.toBeUndefined(); await expect(server({ post: () => new Response('bad-txns-inputs-missingorspent', { status: 400 }) }).api.send({ raw: '00', id: 'id' })).rejects.toMatchObject({ sent: false, message: expect.stringContaining('already used') });
    await expect(server({ post: () => { throw new Error('offline'); }, status: () => { throw new Error('offline'); } }).api.send({ raw: '00', id: 'id' })).rejects.toMatchObject({ sent: true, id: 'id' }); await expect(server({ post: () => { throw new Error('cut off'); }, status: () => Response.json({ confirmed: false }) }).api.send({ raw: '00', id: 'id' })).resolves.toBeUndefined();
  });
  it('refuses nonsense from a server', async () => { for (const value of [-5, 1.5, 'x', 2 ** 60]) await expect(server({ utxo: [{ txid: txid(1), vout: 0, value, status: { confirmed: true } }] }).api.prepare(pay(1000n), new Set())).rejects.toThrow('makes no sense'); });
  it('reads Bitcoin addresses and explains mistakes', () => {
    for (const a of Object.values(kinds)) { expect(isBitcoin(a)).toBe(true); expect(readAddress(a, 'bitcoin').address).toBe(a); expect(readAddress(a, 'ethereum').problem).toContain('Bitcoin'); expect(readAddress(a, 'solana').problem).toContain('Bitcoin'); } expect(readReceiver(`bitcoin:${from.toUpperCase()}?amount=1`, 'bitcoin', BTC)).toEqual({ address: from, problem: null, amount: 100_000_000n });
    expect(readAddress(from.slice(0, -1) + (from.endsWith('q') ? 'p' : 'q'), 'bitcoin').problem).toContain('typing mistake'); expect(readAddress('tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx', 'bitcoin').problem).toContain('test network'); expect(readAddress(me, 'bitcoin').problem).toContain('Ethereum'); expect(readAddress(sol, 'bitcoin').problem).toContain('Solana'); expect(readAddress('hello', 'bitcoin').problem).toContain('bc1'); expect(short(from)).toBe(`${from.slice(0, 6)}…${from.slice(-4)}`);
  });
});

describe('addresses and amounts', () => {
  it('reads addresses for the right network and explains mistakes', () => {
    expect(readAddress(` ${me} `, 'avalanche')).toEqual({ address: me, problem: null }); expect(readAddress(me.toLowerCase(), 'avalanche').address).toBe(me); expect(readReceiver(`ethereum:${me}@43114`, 'avalanche', AVAX)).toEqual({ address: me, problem: null, amount: null }); expect(readReceiver(`ethereum:${me}@1`, 'avalanche', AVAX).problem).toContain('on Ethereum'); expect(readReceiver(`solana:${sol}?amount=5`, 'solana', SOL).amount).toBe(5_000_000_000n); expect(readReceiver(`solana:${sol}?amount=5&spl-token=${USDC.id}`, 'solana', SOL).problem).toContain('another coin'); expect(readAddress(`solana:${sol}`, 'solana').problem).toContain('payment link');
    expect(readAddress(sol, 'avalanche').problem).toContain('Solana'); expect(readAddress(me, 'solana').problem).toContain('Ethereum'); expect(readAddress('0x0000000000000000000000000000000000000001', 'avalanche').problem).toContain('lost'); expect(readAddress('', 'solana').problem).toBe('Enter an address.'); expect(readAddress('X-avax1abc', 'avalanche').problem).toContain('0x');
    const letters = [...me.slice(2)].findIndex(c => /[a-f]/i.test(c)) + 2, wrong = me.slice(0, letters) + (me[letters] === me[letters]!.toLowerCase() ? me[letters]!.toUpperCase() : me[letters]!.toLowerCase()) + me.slice(letters + 1); expect(readAddress(wrong, 'avalanche').problem).toContain('typing mistake');
    expect(readAddress(tokenAccount(sol, USDC.id), 'solana').problem).toContain('not to a wallet'); expect(isWallet(encode58(ed25519.getPublicKey(solKey)))).toBe(true);
  });
  it('spots addresses that only look like a known one', () => { const real = getAddress('0x1234567890abcdef1234567890abcdef12345678'), fake = '0x1234ffffffffffffffffffffffffffffffff5678'; expect(lookalike(fake, [real])).toBe(real); expect(lookalike(real, [real])).toBeNull(); expect(lookalike(real.toLowerCase(), [real])).toBeNull(); expect(lookalike(them, [real])).toBeNull(); });
  it('splits and shortens addresses', () => { expect(groups(me).join('')).toBe(me); expect(groups(me)[0]).toBe('0x'); expect(groups(sol).join('')).toBe(sol); expect(short(me)).toBe(`${me.slice(0, 6)}…${me.slice(-4)}`); });
  it('never rounds what is sent, and only ever shows less', () => {
    expect(readAmount('0,5', 6)).toBe(500_000n); expect(readAmount('.5', 6)).toBe(500_000n); expect(readAmount('1.', 6)).toBe(1_000_000n); for (const t of ['', '0', '1.0000001', '1e5', '-1', '1,000.5', 'abc', ' 1']) expect(readAmount(t, 6), t).toBeNull(); expect(readAmount('0.123456789012345678', 18)).toBe(123456789012345678n);
    expect(nice(1_999_999n, 6)).toBe('1.99999'); expect(nice(1_234_567_890_000n, 6)).toBe('1,234,567.89'); expect(nice(1n, 18)).toBe('0.000000000000000001'); expect(nice(0n, 6)).toBe('0'); expect(have(12n, 18)).toBe('< 0.00000001'); expect(have(10n ** 10n, 18)).toBe('0.00000001'); expect(have(1n, 8)).toBe('0.00000001'); expect(have(0n, 18)).toBe('0'); expect(dollars(0.001)).toBe('< $0.01'); expect(dollars(0)).toBe('$0.00');
  });
});
