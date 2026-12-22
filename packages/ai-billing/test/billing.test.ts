import { describe, expect, it } from 'vitest';
import { DemoBillingEngine, type VerifiedDeposit } from '../src/engine.js';
import { errForCost, purchasePlan, purchaseSplit, type BuyQuote, type SellValuation } from '../src/money.js';

const ERR = 1_000_000n; // Demo decimals only; not a token-launch decision.
const NOW = 1_000;
const valuation: SellValuation = { quoteId: 'demo-quote', errUnits: ERR, netUsdcUnits: 10_000n, maxErrUnits: 1_000n * ERR, expiresAtMs: 2_000 };
const proof: VerifiedDeposit = { network: 'solana-devnet', signature: 'demo-deposit', instructionIndex: 0, userId: 'demo-user', mint: 'demo-mint', destination: 'demo-vault', errUnits: 9_000n * ERR, finalized: true };
function funded(bufferBps = 0n) {
  const engine = new DemoBillingEngine({ network: 'solana-devnet', mint: 'demo-mint', vault: 'demo-vault', bufferBps, maxTreasurySale: 100n * ERR });
  engine.creditVerifiedDeposit(proof);
  return engine;
}
function usage(engine: DemoBillingEngine, id = 'request-1') {
  engine.reserve(id, 'demo-user', 100_000n, valuation, NOW);
  return engine.settle(id, 20_000n);
}

describe('purchase and valuation', () => {
  it('splits $100 into $10 fee and $90 pool input exactly', () => {
    expect(purchaseSplit(100_000_000n)).toEqual({ usdcIn: 100_000_000n, feeUsdc: 10_000_000n, poolUsdc: 90_000_000n });
  });
  it('conserves the input over rounding boundaries and large amounts', () => {
    for (const input of [2n, 9n, 10n, 11n, 101n, 9_007_199_254_740_993n]) {
      const split = purchaseSplit(input);
      expect(split.feeUsdc + split.poolUsdc).toBe(input);
      expect(split.feeUsdc * 10_000n >= input * 1_000n).toBe(true);
    }
  });
  it('rejects zero, negative, dust and invalid fees', () => {
    for (const amount of [0n, -1n, 1n]) expect(() => purchaseSplit(amount)).toThrow();
    for (const fee of [-1n, 10_000n]) expect(() => purchaseSplit(100n, fee)).toThrow();
  });
  it('uses the disclosed buffer and rounds ERR upward', () => {
    expect(errForCost(20_000n, valuation, 0n)).toBe(2n * ERR);
    expect(errForCost(20_000n, valuation, 100n)).toBe(2_020_000n);
    expect(errForCost(1n, { ...valuation, errUnits: 3n, netUsdcUnits: 2n }, 0n)).toBe(2n);
  });
  it('rejects a cost outside the adapter liquidity bound', () => {
    expect(() => errForCost(20_000n, { ...valuation, maxErrUnits: ERR }, 0n)).toThrow('capacity');
  });
  const buy: BuyQuote = { id: 'buy-demo', network: 'solana-devnet', mint: 'demo-mint', poolUsdc: 90_000_000n, expectedErr: 9_000n * ERR, minErr: 8_900n * ERR, expiresAtMs: 2_000 };
  it('binds the buy to its net input and atomic fee requirement', () => {
    expect(purchasePlan(100_000_000n, buy, NOW).atomicFeeAndSwapRequired).toBe(true);
    expect(() => purchasePlan(100_000_000n, { ...buy, poolUsdc: 100_000_000n }, NOW)).toThrow('net purchase');
  });
  it('rejects mainnet, expired quotes and invalid output bounds', () => {
    expect(() => purchasePlan(100_000_000n, { ...buy, network: 'solana-mainnet' }, NOW)).toThrow('mainnet');
    expect(() => purchasePlan(100_000_000n, buy, 2_000)).toThrow('expired');
    expect(() => purchasePlan(100_000_000n, { ...buy, minErr: buy.expectedErr + 1n }, NOW)).toThrow('bounds');
  });
});

describe('deposit accounting', () => {
  it('credits one event once and refuses attribution to a different user', () => {
    const engine = funded();
    expect(engine.creditVerifiedDeposit(proof)).toBe(false);
    expect(() => engine.creditVerifiedDeposit({ ...proof, userId: 'someone-else' })).toThrow('conflicting');
    expect(() => engine.creditVerifiedDeposit({ ...proof, errUnits: 1n })).toThrow('conflicting');
    expect(engine.balance('demo-user').available).toBe(proof.errUnits);
  });
  it.each([
    { mint: 'wrong' }, { destination: 'wrong' }, { network: 'solana-mainnet' as const },
    { finalized: false }, { errUnits: -1n }, { instructionIndex: -1 },
  ])('rejects mismatched proof case %#', change => {
    const engine = funded();
    expect(() => engine.creditVerifiedDeposit({ ...proof, signature: 'another-event', ...change })).toThrow();
    expect(engine.balance('demo-user').available).toBe(proof.errUnits);
  });
});

describe('AI reservation and settlement', () => {
  it('reserves the maximum, charges actual cost and releases the rest', () => {
    const engine = funded();
    expect(engine.reserve('r', 'demo-user', 100_000n, valuation, NOW)).toBe(10n * ERR);
    expect(engine.balance('demo-user')).toEqual({ available: 8_990n * ERR, reserved: 10n * ERR });
    expect(engine.settle('r', 20_000n)).toBe(2n * ERR);
    expect(engine.balance('demo-user')).toEqual({ available: 8_998n * ERR, reserved: 0n });
    expect(engine.treasury().queuedErr).toBe(2n * ERR);
  });
  it('applies buffer separately from provider dollar costs', () => {
    const engine = funded(100n); usage(engine);
    expect(engine.treasury().queuedErr).toBe(2_020_000n);
    expect(engine.treasury().providerCostUsdMicros).toBe(20_000n);
  });
  it('cannot spend a reserved balance twice', () => {
    const engine = funded();
    const largerQuote = { ...valuation, maxErrUnits: proof.errUnits };
    engine.reserve('a', 'demo-user', 90_000_000n, largerQuote, NOW);
    expect(() => engine.reserve('b', 'demo-user', 1n, valuation, NOW)).toThrow('insufficient');
    expect(engine.balance('demo-user').available).toBe(0n);
    expect(engine.balance('demo-user').reserved).toBe(proof.errUnits);
  });
  it('makes exact request retries idempotent and rejects conflicting retries', () => {
    const engine = funded();
    engine.reserve('r', 'demo-user', 100_000n, valuation, NOW);
    engine.reserve('r', 'demo-user', 100_000n, valuation, NOW);
    expect(engine.balance('demo-user').reserved).toBe(10n * ERR);
    expect(() => engine.reserve('r', 'someone-else', 100_000n, valuation, NOW)).toThrow('conflicting');
    expect(() => engine.reserve('r', 'demo-user', 100_000n, { ...valuation, netUsdcUnits: 1n }, NOW)).toThrow('conflicting');
    engine.settle('r', 20_000n); engine.settle('r', 20_000n);
    expect(engine.treasury().queuedErr).toBe(2n * ERR);
    expect(engine.treasury().providerCostUsdMicros).toBe(20_000n);
    expect(() => engine.settle('r', 30_000n)).toThrow('conflicting');
    expect(() => engine.reserve('r', 'demo-user', 100_000n, valuation, NOW)).toThrow('completed');
  });
  it('rejects expired valuations before reserving', () => {
    const engine = funded();
    expect(() => engine.reserve('r', 'demo-user', 100n, valuation, 2_000)).toThrow('expired');
    expect(engine.balance('demo-user').reserved).toBe(0n);
  });
  it('freezes valuation and configuration against caller mutation', () => {
    const engine = funded(); const quote = { ...valuation };
    engine.reserve('r', 'demo-user', 100_000n, quote, NOW);
    quote.netUsdcUnits = 1n;
    expect(engine.settle('r', 20_000n)).toBe(2n * ERR);
  });
  it('retains funds for provider overruns and unknown outcomes', () => {
    const engine = funded(); engine.reserve('r', 'demo-user', 100_000n, valuation, NOW);
    expect(() => engine.settle('r', 100_001n)).toThrow('reconciliation');
    expect(() => engine.cancelUnbilled('r', false)).toThrow('retain reservation');
    expect(engine.balance('demo-user').reserved).toBe(10n * ERR);
  });
  it('releases confirmed unbilled requests once', () => {
    const engine = funded(); engine.reserve('r', 'demo-user', 100_000n, valuation, NOW);
    engine.cancelUnbilled('r', true); engine.cancelUnbilled('r', true);
    expect(engine.balance('demo-user')).toEqual({ available: proof.errUnits, reserved: 0n });
    expect(() => engine.settle('r', 1n)).toThrow('cancelled');
  });
  it('settles zero cost without collecting ERR', () => {
    const engine = funded(); engine.reserve('r', 'demo-user', 100n, valuation, NOW); engine.settle('r', 0n);
    expect(engine.balance('demo-user').available).toBe(proof.errUnits);
    expect(engine.treasury().queuedErr).toBe(0n);
  });
});

describe('treasury settlement', () => {
  it('claims usage ERR once; user deposits cannot be sold', () => {
    const engine = funded();
    expect(() => engine.claimTreasurySale('early', ERR, 1n)).toThrow('insufficient');
    usage(engine); engine.claimTreasurySale('b', 2n * ERR, 19_000n); engine.claimTreasurySale('b', 2n * ERR, 19_000n);
    expect(engine.treasury().inFlightErr).toBe(2n * ERR);
    expect(() => engine.claimTreasurySale('other', ERR, 1n)).toThrow('insufficient');
    engine.confirmTreasurySale('b', 'demo-sale', 20_000n);
    engine.confirmTreasurySale('b', 'demo-sale', 20_000n);
    expect(engine.treasury()).toEqual({ queuedErr: 0n, inFlightErr: 0n, soldErr: 2n * ERR, receivedUsdc: 20_000n, providerCostUsdMicros: 20_000n });
  });
  it('prevents one on-chain sale from confirming two batches', () => {
    const engine = funded(); usage(engine, 'a'); usage(engine, 'b');
    engine.claimTreasurySale('a', 2n * ERR, 1n); engine.claimTreasurySale('b', 2n * ERR, 1n);
    engine.confirmTreasurySale('a', 'same-signature', 20_000n);
    expect(() => engine.confirmTreasurySale('b', 'same-signature', 20_000n)).toThrow('already used');
  });
  it('retains pending claims when outcomes or minimum proceeds are unresolved', () => {
    const engine = funded(); usage(engine); engine.claimTreasurySale('b', 2n * ERR, 19_000n);
    expect(() => engine.failTreasurySale('b', false)).toThrow('retain treasury');
    expect(() => engine.confirmTreasurySale('b', 's', 18_000n)).toThrow('reconciliation');
    expect(engine.treasury().inFlightErr).toBe(2n * ERR);
    engine.failTreasurySale('b', true); engine.failTreasurySale('b', true);
    expect(engine.treasury().queuedErr).toBe(2n * ERR);
    expect(engine.claimTreasurySale('b', 2n * ERR, 19_000n).state).toBe('failed');
    expect(() => engine.confirmTreasurySale('b', 's', 20_000n)).toThrow('not pending');
  });
  it('enforces sale caps and rejects altered batch retries', () => {
    const engine = funded(); usage(engine);
    expect(() => engine.claimTreasurySale('large', 101n * ERR, 1n)).toThrow('cap');
    engine.claimTreasurySale('b', ERR, 1n);
    expect(() => engine.claimTreasurySale('b', 2n * ERR, 1n)).toThrow('conflicting');
  });
  it('conserves deposited ERR across mixed requests and sales', () => {
    const engine = funded(100n);
    for (let i = 0; i < 50; i++) {
      const id = `r-${i}`;
      engine.reserve(id, 'demo-user', 100_000n, valuation, NOW);
      if (i % 3 === 0) engine.cancelUnbilled(id, true);
      else engine.settle(id, BigInt(i + 1) * 1_000n);
      if (i % 5 === 0 && engine.treasury().queuedErr >= ERR) {
        engine.claimTreasurySale(id, ERR, 1n);
        engine.confirmTreasurySale(id, `sale-${i}`, 9_000n);
      }
      const balance = engine.balance('demo-user'); const treasury = engine.treasury();
      expect(balance.available >= 0n && balance.reserved >= 0n).toBe(true);
      expect(balance.available + balance.reserved + treasury.queuedErr + treasury.inFlightErr + treasury.soldErr).toBe(proof.errUnits);
    }
    const history = engine.history();
    expect(() => { (history[0] as { errUnits: bigint }).errUnits = 0n; }).toThrow();
    expect(engine.history()[0]?.errUnits).toBe(proof.errUnits);
  });
});
