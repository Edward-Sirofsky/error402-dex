# error402 AI billing: first implementation

Status: local accounting prototype. No chain access, keys, provider API calls, live trades, database, withdrawals, or mainnet execution. All data is in memory and disappears when the process exits. Never connect this reference engine directly to a public endpoint or real funds.

## Run from the repository root

- `npm run demo:ai`: stream-safe example with fictional deposits and sales.
- `npm run test:ai`: targeted billing tests.
- `npm run typecheck`: checks the existing packages and the billing package.

## Implemented

- USDC purchase split: 10% entry fee, 90% pool input. Fee rounds upward to a USDC base unit. Dust buys are rejected. Buy plans bind the quote to the net pool input and require an atomic fee-plus-swap transaction; they do not construct or sign one.
- Integer currency arithmetic using bigint. USD provider costs use microdollars; ERR quantities use the chosen mint's base units. Six ERR decimals in the demo are fictional, not a launch decision.
- Deposits credited once per network/signature/instruction event, with expected mint, vault and finality checks on an already verified proof. A plain JavaScript object is not cryptographic proof.
- Request balance reservations, exact settlement from a pinned valuation, and release of unspent funds. The configurable buffer is disclosed and recorded separately from underlying provider dollar cost. There is no separate AI credit token.
- Retry conflict detection and insufficient-balance protection within one synchronous process.
- Spent ERR queued for treasury sale. Batch claims prevent the same inventory being assigned twice; minimum proceeds, batch limits and unique sale signatures are checked.
- Unknown provider charges or chain outcomes retain holds. They must be reconciled, not automatically treated as failures.
- Immutable copies of balances, quotes and event history returned to callers.

## Demonstration

$100 USDC -> $10 fee + $90 pool input -> fictional 9,000 ERR received.
Reserve 10.1 ERR for a maximum $0.10 AI request at a fictional $0.01 valuation and 1% buffer.
A $0.02 provider bill charges 2.02 ERR, releasing 8.08 ERR. User retains 8,997.98 ERR.
A simulated treasury sale returns $0.0202 USDC. The provider cost is $0.02; the example leaves $0.0002 buffer before any additional funding costs.

These are accounting inputs, not evidence that a bonding curve will execute at a constant price. Pool liquidity, slippage, provider credit purchase costs and chain fees affect the real economics. “Zero sell fee” must still be validated against the chosen trading program; this package makes no such program claim.

## Integration boundaries

1. Solana trading adapter: obtain executable USDC/ERR quotes with minimum output, mint, pool, network and expiry; include the buy fee and swap in one user-signed transaction; verify finalized results. Select and validate the actual pool program before implementation. This package refuses mainnet plans.
2. Deposit verification adapter: fetch finalized on-chain transactions independently. Verify the configured token program, mint, destination, exact amount and canonical transfer instruction. Tie the source wallet to an authenticated account or use uniquely assigned deposit addresses. Never accept user-supplied proof fields as verification.
3. Persistent ledger: implement the reference transitions in database transactions with row locks/serializable isolation, unique event/request/batch IDs and an append-only journal. Rebuild balances and reconcile against chain custody. Persist pending operations before external effects. In-memory tests do not establish distributed safety.
4. Provider adapter: authenticate the account/key; allowlist supported models/features; fetch pricing; calculate a conservative request maximum including input, output/reasoning and additional billable tools. Enforce that maximum at the provider. Reserve once and dispatch once using a durable outbox. A reservation retry alone must never trigger another provider call. If idempotency or request lookup is unavailable, an ambiguous dispatch stays unresolved. Retrieve final actual billing cost and settle once. Missing streaming usage, timeouts and client disconnects do not imply a free request. A cost above the authorized maximum stays held for review; do not silently overdraft the user.
5. Cost normalization: parse decimal provider costs from a trusted source into integer microdollars with explicit rounding. Measure the error for sub-microdollar charges or choose finer accounting units before live traffic. Never let a browser choose its reported cost.
6. Treasury adapter: claim eligible usage ERR, persist the signed transaction identity before submitting, execute the bounded sale, and independently verify the finalized sold amount and net USDC. On uncertainty, retain the claim and reconcile the same transaction. Do not retry an uncertain sale with a fresh transaction. This version permits one batch per sale transaction signature.
7. Provider funding: replenish a separately prefunded provider account using a verified supported payment route. Track provider credit balance, costs/fees, settlement shortfalls and low-float alerts. Sale confirmation does not mean provider funding happened.
8. User withdrawals: implement durable reserve/submit/confirm/reconcile transitions before exposing withdrawals. Never sell user-owned available or reserved ERR through the treasury path.

## Pricing policy and remaining risks

The reference engine pins the user's ERR conversion when reserving a request so a completed request cannot unexpectedly debit more ERR due to a price move. A future adapter must derive a conservative valuation over the allowed amount range, not extrapolate a spot price across a nonlinear curve. Quotes expire for new requests. A reservation retry reuses its existing terms and is not permission to initiate a new external operation.

The platform bears adverse price movement between reservation and treasury execution. A buffer reduces but does not eliminate this risk. Persistent aggregate inventory limits, short quote/operation lifetimes, pool slippage controls, provider spending limits and funded reserves must be added before live use. Define how unused buffer and execution shortfalls are accounted for; do not describe the buffer as guaranteed revenue or promise exact at-cost economics until funding costs are included.

User and treasury balances are logically separated, not segregated on-chain by this package. The existing zkSYS DEX UI is unchanged. The later Solana adapter can share navigation and connect through these boundaries without pretending EVM and Solana transactions are interchangeable.

## Files

- `src/money.ts`: integer arithmetic, valuation and devnet purchase plans.
- `src/engine.ts`: in-memory ledger transition reference.
- `src/demo.ts`: fictional end-to-end console demonstration.
- `test/billing.test.ts`: rounding, replay, reservation, treasury and conservation checks.

No dependency was added to this package. Provider documentation and the chosen Solana program still require current verification before their adapters are built.

## Website integration update

The repository website now consumes a loopback billing preview via `npm run dev:ai` and `npm run dev`. A mocked-tested OpenRouter transport exists in `src/openrouter.ts`; it is not enabled for live requests. The ledger remains in memory. No wallets, deposits, swaps, withdrawals or provider funding are live.
