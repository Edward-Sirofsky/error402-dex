import { DemoBillingEngine } from './engine.js';
import { purchasePlan } from './money.js';

const ERR = 1_000_000n;
const now = Date.now();
const engine = new DemoBillingEngine({ network: 'solana-devnet', mint: 'DEMO_ERR_MINT', vault: 'DEMO_VAULT', bufferBps: 100n, maxTreasurySale: 100n * ERR });
const plan = purchasePlan(100_000_000n, { id: 'demo-buy', network: 'solana-devnet', mint: 'DEMO_ERR_MINT', poolUsdc: 90_000_000n, expectedErr: 9_000n * ERR, minErr: 8_900n * ERR, expiresAtMs: now + 60_000 }, now);
function decimal(units: bigint): string { return `${units / ERR}.${(units % ERR).toString().padStart(6, '0')}`; }
console.log('error402 AI | LOCAL ACCOUNTING DEMO | no wallet, network, keys or real AI calls');
console.log('All prices, token decimals and trade outcomes below are illustrative.');
console.log(`1. Buy quote: $${decimal(plan.usdcIn)} USDC = $${decimal(plan.feeUsdc)} fee + $${decimal(plan.poolUsdc)} pool input.`);
console.log(`   Example pool output: ${decimal(plan.quote.expectedErr)} ERR (not an executed swap).`);
engine.creditVerifiedDeposit({ network: 'solana-devnet', signature: 'DEMO_DEPOSIT', instructionIndex: 0, userId: 'DEMO_USER', mint: 'DEMO_ERR_MINT', destination: 'DEMO_VAULT', errUnits: plan.quote.expectedErr, finalized: true });
console.log(`2. Simulated verified deposit: ${decimal(engine.balance('DEMO_USER').available)} ERR available.`);
const reserved = engine.reserve('DEMO_AI_REQUEST', 'DEMO_USER', 100_000n, { quoteId: 'demo-sell-value', errUnits: ERR, netUsdcUnits: 10_000n, maxErrUnits: 100n * ERR, expiresAtMs: now + 60_000 }, now);
console.log(`3. Reserve for a maximum $0.10 request, with disclosed 1% buffer: ${decimal(reserved)} ERR.`);
const charged = engine.settle('DEMO_AI_REQUEST', 20_000n);
console.log(`4. Example provider charge $0.02: spend ${decimal(charged)} ERR; release ${decimal(reserved - charged)} ERR.`);
console.log(`5. User retains ${decimal(engine.balance('DEMO_USER').available)} ERR.`);
engine.claimTreasurySale('DEMO_BATCH', charged, 20_000n);
engine.confirmTreasurySale('DEMO_BATCH', 'DEMO_SALE', 20_200n);
console.log(`6. Simulated treasury sale: ${decimal(charged)} ERR -> $${decimal(engine.treasury().receivedUsdc)} USDC.`);
console.log('   Provider cost: $0.020000; illustrative buffer remainder: $0.000200. Funding provider is a separate, unimplemented step.');
console.log('Result: accounting flow completed. No funds moved and no AI request was made.');
