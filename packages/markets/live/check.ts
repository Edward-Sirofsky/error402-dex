// Checks both engines against the live networks without a wallet, a key or money: it asks for real swaps on behalf of a
// large public wallet, and runs the same checks as the website. Nothing is signed or sent.
//   npx tsx packages/markets/live/check.ts
import { createPublicClient, erc20Abi, http, maxUint256, type Address } from 'viem';
import { avalanche } from 'viem/chains';
import { feeFor } from '../src/fees.js';
import { assemble, feeDesk, FEE_COINS, popular, quote, quoteOurs, SOL, USDC, type Order } from '../src/jupiter.js';
import { AVALANCHE_COINS, buildAvalanche, KYBER_ROUTER, quoteAvalanche } from '../src/kyber.js';
import { checkSwap, readHolding } from '../src/sol-guard.js';
import { tokenAccount } from '../src/sol-message.js';
import { solanaNode, SOLANA_RPC } from '../src/sol-rpc.js';

const pause = (ms: number) => new Promise(done => setTimeout(done, ms)), show = (n: bigint, d: number) => (Number(n) / 10 ** d).toPrecision(6);
async function solana() {
  const wallet = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM', node = solanaNode(SOLANA_RPC.mainnet), list = await popular();
  console.log('Solana coins', list.map(c => `${c.symbol}${c.verified ? '' : '?'}`).join(' '));
  const usdt = list.find(c => c.symbol === 'USDT')!, jup = list.find(c => c.symbol === 'JUP')!;
  for (const [from, to, input] of [[SOL, USDC, 1_000_000_000n], [USDC, SOL, 25_000_000n], [USDC, jup, 100_000_000n], [usdt, SOL, 50_000_000n], [SOL, jup, 10_000_000n]] as const) {
    try {
      const q = await quote({ from, to, input, wallet }), order = q.order as Order | null;
      if (!order) { console.log(`${from.symbol} -> ${to.symbol}`, q.problem); continue; }
      const m = await checkSwap({ base64: order.transaction, wallet, quote: q, node });
      console.log(`OK ${from.symbol} -> ${to.symbol} via ${q.via} (${order.router}): pays ${show(m.paid, from.decimals)}, gets ${show(m.received, to.decimals)}, least ${show(q.minimum, to.decimals)}, SOL ${show(m.sol, 9)}, fee ${q.feeBps} bps, slippage ${q.slippageBps}, impact ${q.impact}`);
    } catch (error) { console.log(`REFUSED ${from.symbol} -> ${to.symbol}: ${(error as Error).message}`, (error as { program?: string }).program ?? ''); }
    await pause(2100);
  }
}
/** The same with our own fee, collected by another public wallet: does the fee arrive, and is it exactly what was said? */
async function ours() {
  const rich = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM', tether = 'ASTyfSima4LLAdDgoFGkgqoKowG1LZFDr9fAQrg7iaJZ', receiver = '2ojv9BAiHUrvsm9gxDe7fJSzbNZSJcxZvf8dqmWGHG8S', node = solanaNode(SOLANA_RPC.mainnet), desk = feeDesk(node), list = await popular(), by = (s: string) => list.find(c => c.symbol === s)!;
  const sol = by('SOL'), usdc = by('USDC'), JUP = by('JUP'), USDT = by('USDT'), BONK = by('Bonk'), BTC = by('cbBTC'); await pause(3000);
  for (const [from, to, input] of [[sol, usdc, 1_000_000_000n], [usdc, sol, 25_000_000n], [JUP, sol, 50_000_000n], [sol, BONK, 200_000_000n], [USDT, BTC, 50_000_000n], [JUP, usdc, 100_000_000n]] as const) {
    const wallet = from === USDT ? tether : rich;
    if (!from || !to) { console.log('A coin is missing from the list'); continue; }
    try {
      const fee = feeFor(from.id, to.id, { receiver, top: 10, other: 30 })!, account = await desk(receiver, from.id, to.id); if (!account) { console.log(`NO FEE ACCOUNT ${from.symbol} -> ${to.symbol}`); continue; }
      const mint = FEE_COINS.find(m => tokenAccount(receiver, m) === account)!, q = await quoteOurs({ from, to, input, wallet, fee, account }), order = q.order as Order; if (!order) { console.log(`${from.symbol} -> ${to.symbol}`, q.problem); continue; }
      const { units } = await node.simulate(order.transaction, []), base64 = assemble(order.route!, units), m = await checkSwap({ base64, wallet, quote: q, node });
      const [was, run] = await Promise.all([node.accounts([account]), node.simulate(base64, [account])]), landed = readHolding(run.accounts[0] ?? null)!.amount - readHolding(was[0] ?? null)!.amount, base = mint === from.id ? input : q.output + landed;
      console.log(`OK ${from.symbol} -> ${to.symbol}: fee said ${fee.bps / 100}%, landed ${(Number(landed) / Number(base) * 100).toFixed(4)}% in ${list.find(c => c.id === mint)?.symbol}; gets ${show(m.received, to.decimals)}, least ${show(q.minimum, to.decimals)}, slippage ${q.slippageBps}, value kept ${q.inputUsd && q.outputUsd ? (q.outputUsd / q.inputUsd * 100).toFixed(2) + '%' : '?'}, work ${units}, ${atob(base64).length} bytes, network ${q.networkFee}`);
    } catch (error) { console.log(`REFUSED ${from.symbol} -> ${to.symbol}: ${(error as Error).message}`, (error as { program?: string }).program ?? ''); }
    await pause(2500);
  }
}
async function avax() {
  const client = createPublicClient({ chain: avalanche, transport: http('https://api.avax.network/ext/bc/C/rpc') }), wallet: Address = '0x9f8c163cBA728e99993ABe7495F06c0A3c8Ac8b9';
  const [AVAX, USDC, USDT, WETH] = AVALANCHE_COINS;
  for (const c of AVALANCHE_COINS.slice(1)) { const [d, s] = await Promise.all([client.readContract({ address: c.id as Address, abi: erc20Abi, functionName: 'decimals' }), client.readContract({ address: c.id as Address, abi: erc20Abi, functionName: 'symbol' })]); console.log(d === c.decimals ? 'ok' : 'WRONG', c.symbol, s, d); }
  for (const [from, to, input] of [[AVAX!, USDC!, 10n ** 18n], [USDC!, AVAX!, 25_000_000n], [USDC!, WETH!, 100_000_000n], [USDT!, USDC!, 50_000_000n]] as const) {
    try {
      const q = await quoteAvalanche({ from, to, input, wallet }), call = await buildAvalanche({ quote: q, wallet });
      // The test run pretends that the wallet holds AVAX; coins need an approval first, so those are only decoded unless it has one.
      const allowed = from.native ? maxUint256 : await client.readContract({ address: from.id as Address, abi: erc20Abi, functionName: 'allowance', args: [wallet, KYBER_ROUTER] });
      const run = allowed >= input ? await client.call({ account: wallet, ...call, stateOverride: [{ address: wallet, balance: 10n ** 21n }] }).then(r => `test run gives ${show(BigInt(r.data!.slice(0, 66)), to.decimals)}`) : 'decoded and checked';
      console.log(`OK ${from.symbol} -> ${to.symbol} ${q.via}: gets ${show(q.output, to.decimals)}, least ${show(q.minimum, to.decimals)}, network ${q.networkFee}, impact ${q.impact}; ${run}`);
    } catch (error) { console.log(`REFUSED ${from.symbol} -> ${to.symbol}: ${(error as Error).message.slice(0, 300)}`); }
  }
}
// One part alone: npx tsx packages/markets/live/check.ts ours
const parts = { solana, ours, avax }, only = process.argv[2]; if (only && Object.hasOwn(parts, only)) await parts[only as keyof typeof parts](); else { await Promise.all([solana(), avax()]); await ours(); }
