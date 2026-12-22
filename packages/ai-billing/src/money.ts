/** All currency amounts are integer base units. USD costs use microdollars.
 * ERR decimals are deliberately not fixed before the token is configured.
 */
export const BPS = 10_000n;
export const USDC_SCALE = 1_000_000n;

export function requireThat(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
export function positive(value: bigint, label: string): void {
  requireThat(typeof value === 'bigint' && value > 0n, `${label} must be a positive bigint`);
}
export function nonnegative(value: bigint, label: string): void {
  requireThat(typeof value === 'bigint' && value >= 0n, `${label} must be a nonnegative bigint`);
}
export function ceilDiv(numerator: bigint, denominator: bigint): bigint {
  nonnegative(numerator, 'numerator'); positive(denominator, 'denominator');
  return (numerator + denominator - 1n) / denominator;
}
export function purchaseSplit(usdcIn: bigint, feeBps = 1_000n) {
  positive(usdcIn, 'USDC input');
  requireThat(typeof feeBps === 'bigint' && feeBps >= 0n && feeBps < BPS, 'invalid buy fee');
  // Round the fee up to one USDC base unit, never silently undercollect it.
  const feeUsdc = ceilDiv(usdcIn * feeBps, BPS);
  const poolUsdc = usdcIn - feeUsdc;
  positive(poolUsdc, 'net purchase');
  return Object.freeze({ usdcIn, feeUsdc, poolUsdc });
}

/** An adapter supplies a conservative valuation, including sell execution costs.
 * This is a bounded estimate, not a guarantee of future treasury proceeds.
 */
export interface SellValuation {
  readonly quoteId: string;
  readonly errUnits: bigint;
  readonly netUsdcUnits: bigint;
  readonly maxErrUnits: bigint;
  readonly expiresAtMs: number;
}
export function validateValuation(quote: SellValuation, nowMs: number): void {
  requireThat(quote.quoteId.trim().length > 0, 'missing quote ID');
  positive(quote.errUnits, 'quoted ERR'); positive(quote.netUsdcUnits, 'quoted USDC');
  positive(quote.maxErrUnits, 'quote capacity');
  requireThat(quote.errUnits <= quote.maxErrUnits, 'invalid quote capacity');
  requireThat(Number.isSafeInteger(nowMs) && Number.isSafeInteger(quote.expiresAtMs), 'invalid quote time');
  requireThat(nowMs < quote.expiresAtMs, 'expired quote');
}
export function errForCost(costUsdMicros: bigint, quote: SellValuation, bufferBps: bigint): bigint {
  nonnegative(costUsdMicros, 'AI cost');
  requireThat(typeof bufferBps === 'bigint' && bufferBps >= 0n && bufferBps <= BPS, 'invalid buffer');
  positive(quote.errUnits, 'quoted ERR'); positive(quote.netUsdcUnits, 'quoted USDC');
  const units = ceilDiv(costUsdMicros * quote.errUnits * (BPS + bufferBps), quote.netUsdcUnits * BPS);
  requireThat(units <= quote.maxErrUnits, 'cost exceeds quoted liquidity capacity');
  return units;
}

export interface BuyQuote {
  readonly id: string;
  readonly network: 'solana-devnet' | 'solana-mainnet';
  readonly mint: string;
  readonly poolUsdc: bigint;
  readonly expectedErr: bigint;
  readonly minErr: bigint;
  readonly expiresAtMs: number;
}
export function purchasePlan(usdcIn: bigint, quote: BuyQuote, nowMs: number) {
  const split = purchaseSplit(usdcIn);
  requireThat(quote.network === 'solana-devnet', 'mainnet execution is not enabled');
  requireThat(quote.id.trim() && quote.mint.trim(), 'missing pool quote identity');
  requireThat(Number.isSafeInteger(nowMs) && Number.isSafeInteger(quote.expiresAtMs) && nowMs < quote.expiresAtMs, 'expired or invalid buy quote');
  requireThat(quote.poolUsdc === split.poolUsdc, 'quote does not match net purchase');
  positive(quote.minErr, 'minimum ERR');
  requireThat(quote.expectedErr >= quote.minErr, 'invalid ERR output bounds');
  return Object.freeze({ ...split, quote: Object.freeze({ ...quote }), atomicFeeAndSwapRequired: true as const });
}
