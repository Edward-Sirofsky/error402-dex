// Checks both engines against the live networks without a wallet, a key or money: it asks for real swaps on behalf of a
// large public wallet, and runs the same checks as the website. Nothing is signed or sent.
//   npx tsx packages/markets/live/check.ts
import { createPublicClient, erc20Abi, http, maxUint256, type Address } from 'viem';
import { avalanche } from 'viem/chains';
import { popular, quote, SOL, USDC, type Order } from '../src/jupiter.js';
import { AVALANCHE_COINS, buildAvalanche, KYBER_ROUTER, quoteAvalanche } from '../src/kyber.js';
import { checkSwap } from '../src/sol-guard.js';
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
await Promise.all([solana(), avax()]);
