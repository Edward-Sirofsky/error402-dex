// How large a swap may be. The website and the agent tools both refuse a swap whose price is more than 5% worse than
// the pool's own rate, fees included. In a small pool that is a small amount, so both also say which amount still works.
import { formatUnits } from 'viem';

/** One pool on the way: what it holds of the token paid in, and of the token paid out. */
export interface Hop { in: bigint; out: bigint }
export const MAX_DIFFERENCE_PERCENT = 5n;

/** Output at the pools' current rate, without fees or price movement. */
export const spotOutput = (hops: readonly Hop[], amount: bigint) => hops.reduce((value, hop) => hop.in > 0n ? value * hop.out / hop.in : 0n, amount);
/** Output the router pays: 0.30% fee per pool, then the constant-product price. */
export const swapOutput = (hops: readonly Hop[], amount: bigint) => hops.reduce((value, hop) => hop.in > 0n ? value * 997n * hop.out / (hop.in * 1000n + value * 997n) : 0n, amount);
/** Exact integers: a value just above the limit is never rounded down to it. */
export const withinLimit = (spot: bigint, output: bigint) => (spot - output) * 100n <= spot * MAX_DIFFERENCE_PERCENT;

/** The largest amount these pools accept right now, or 0 when a pool is empty. */
export function largestSwap(hops: readonly Hop[]): bigint {
  if (!hops.length || hops.some(hop => hop.in <= 0n || hop.out <= 0n)) return 0n;
  let fits = 0n, tooMuch = hops[0]!.in; // paying in as much as the pool holds always costs about half
  while (tooMuch - fits > 1n) {
    const middle = (fits + tooMuch) / 2n, spot = spotOutput(hops, middle);
    if (spot > 0n && withinLimit(spot, swapOutput(hops, middle))) fits = middle; else tooMuch = middle;
  }
  return fits;
}
/** Shortens an amount by cutting, never rounding up, so the amount shown is always accepted. */
export function shortAmount(value: bigint, decimals: number, digits = 3): string {
  const step = 10n ** BigInt(Math.max(0, value.toString().length - digits));
  return formatUnits(value / step * step, decimals);
}
