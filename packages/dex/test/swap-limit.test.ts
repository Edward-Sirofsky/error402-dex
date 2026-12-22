import { describe, expect, it } from 'vitest';
import { factoryAbi, pairAbi, routerAbi, route } from '../src/shared.js';
import { largestSwap, shortAmount, spotOutput, swapOutput, withinLimit, type Hop } from '../src/swap-limit.js';
import { fixture } from './fixture.js';
const fits = (hops: Hop[], amount: bigint) => withinLimit(spotOutput(hops, amount), swapOutput(hops, amount));
describe('largest swap a pool accepts', () => {
  it('is the last amount within 5%, for one pool and for two', () => {
    const sys = { in: 28_074_892_734_884_328n, out: 2_206_654_984_912_275_548n }, usd = { in: 250_999_542_228_337_600n, out: 2_492_062_458n };
    for (const hops of [[sys], [{ in: sys.out, out: sys.in }], [usd], [{ in: sys.out, out: sys.in }, usd]]) {
      const most = largestSwap(hops);
      expect(most).toBeGreaterThan(0n);
      expect(fits(hops, most)).toBe(true);
      expect(fits(hops, most * 1001n / 1000n)).toBe(false);
    }
    expect(shortAmount(largestSwap([sys]), 18)).toBe('0.00139'); // 0.001 worked and 0.002 was refused on the live testnet pool
    expect(shortAmount(largestSwap([usd]), 18)).toBe('0.0124');
  });
  it('is nothing for an empty pool, and grows with the pool', () => {
    expect(largestSwap([])).toBe(0n);
    expect(largestSwap([{ in: 0n, out: 5n }])).toBe(0n);
    const small = largestSwap([{ in: 10n ** 18n, out: 10n ** 20n }]), large = largestSwap([{ in: 10n ** 19n, out: 10n ** 21n }]);
    expect(Number(large) / Number(small)).toBeCloseTo(10, 6);
  });
  it('never shows more than the real limit', () => {
    expect(shortAmount(1_399_999n, 6)).toBe('1.39');
    expect(shortAmount(123_456_789n, 6)).toBe('123');
    expect(shortAmount(7n, 6)).toBe('0.000007');
  });
  it('matches what the deployed router pays', async () => {
    const x = await fixture();
    try {
      for (const [from, to] of [[x.w, x.usd], [x.usd, x.w], [x.token, x.usd]] as const) {
        const path = route(from, to, x.w), hops: Hop[] = [];
        for (let i = 0; i < path.length - 1; i++) {
          const pair = await x.client.readContract({ address: x.f, abi: factoryAbi, functionName: 'getPair', args: [path[i]!, path[i + 1]!] });
          const [r, first] = await Promise.all([x.client.readContract({ address: pair, abi: pairAbi, functionName: 'getReserves' }), x.client.readContract({ address: pair, abi: pairAbi, functionName: 'token0' })]);
          hops.push(first.toLowerCase() === path[i]!.toLowerCase() ? { in: r[0], out: r[1] } : { in: r[1], out: r[0] });
        }
        const most = largestSwap(hops), paid = await x.client.readContract({ address: x.r, abi: routerAbi, functionName: 'getAmountsOut', args: [most, path] });
        expect(paid.at(-1)).toBe(swapOutput(hops, most));
      }
    } finally { await x.close(); }
  }, 20_000);
});
