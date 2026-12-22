import { DemoBillingEngine } from './engine.js';
import { purchaseSplit } from './money.js';

import {parseUsdc, displayUnits} from './amounts.js';
export {parseUsdc, displayUnits} from './amounts.js';
export interface PreviewResult {
  network: 'solana-devnet'; mode: 'simulation'; paidUsdc: string; feeUsdc: string; poolUsdc: string;
  receivedErr: string; reservedErr: string; spentErr: string; releasedErr: string; remainingErr: string;
  providerCostUsd: string; treasuryUsdc: string; bufferBps: number; steps: { action: string; amount: string }[];
}
// Isolated fictional account per run. Never takes wallet addresses, keys or provider credentials.
export function runBillingPreview(network: unknown, amount: unknown): PreviewResult {
  if (network !== 'solana-devnet') throw new Error('The billing example runs on the Solana devnet preview only.');
  const split = purchaseSplit(parseUsdc(amount));
  const ERR = 1_000_000n;
  const received = split.poolUsdc * 100n; // Explicitly fictional fixed $0.01 valuation.
  const engine = new DemoBillingEngine({ network, mint: 'DEMO_MINT', vault: 'DEMO_VAULT', bufferBps: 100n, maxTreasurySale: 100n * ERR });
  engine.creditVerifiedDeposit({ network, signature: 'DEMO_DEPOSIT', instructionIndex: 0, userId: 'DEMO_USER', mint: 'DEMO_MINT', destination: 'DEMO_VAULT', errUnits: received, finalized: true });
  const reserved = engine.reserve('DEMO_REQUEST', 'DEMO_USER', 100_000n, { quoteId: 'DEMO_VALUATION', errUnits: ERR, netUsdcUnits: 10_000n, maxErrUnits: 100n * ERR, expiresAtMs: 2_000 }, 1_000);
  const spent = engine.settle('DEMO_REQUEST', 20_000n);
  engine.claimTreasurySale('DEMO_SALE', spent, 20_000n);
  engine.confirmTreasurySale('DEMO_SALE', 'DEMO_SIGNATURE', 20_200n);
  return {
    network, mode: 'simulation', paidUsdc: displayUnits(split.usdcIn), feeUsdc: displayUnits(split.feeUsdc), poolUsdc: displayUnits(split.poolUsdc),
    receivedErr: displayUnits(received), reservedErr: displayUnits(reserved), spentErr: displayUnits(spent), releasedErr: displayUnits(reserved - spent),
    remainingErr: displayUnits(engine.balance('DEMO_USER').available), providerCostUsd: '0.020000', treasuryUsdc: '0.020200', bufferBps: 100,
    steps: engine.history().map(entry => ({ action: entry.kind, amount: displayUnits(entry.errUnits) })),
  };
}
