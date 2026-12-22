import { errForCost, nonnegative, positive, requireThat, validateValuation, type SellValuation } from './money.js';

export interface VerifiedDeposit {
  readonly network: 'solana-devnet' | 'solana-mainnet';
  readonly signature: string;
  readonly instructionIndex: number;
  readonly userId: string;
  readonly mint: string;
  readonly destination: string;
  readonly errUnits: bigint;
  readonly finalized: boolean;
}
export interface Entry {
  readonly sequence: number;
  readonly kind: 'deposit' | 'reserve' | 'release' | 'usage' | 'treasury-claim' | 'treasury-fail' | 'treasury-confirm';
  readonly reference: string;
  readonly userId?: string;
  readonly errUnits: bigint;
}
interface Account { available: bigint; reserved: bigint }
interface Reservation {
  id: string; userId: string; maxCost: bigint; reserved: bigint; bufferBps: bigint;
  quote: SellValuation; state: 'reserved' | 'settled' | 'cancelled';
  actualCost?: bigint; charged?: bigint;
}
interface Batch {
  id: string; errUnits: bigint; minUsdc: bigint; state: 'pending' | 'failed' | 'confirmed';
  signature?: string; actualUsdc?: bigint;
}
export interface BillingConfig {
  network: 'solana-devnet'; mint: string; vault: string; bufferBps: bigint; maxTreasurySale: bigint;
}
function identifier(value: string): void { requireThat(value.trim().length > 0, 'empty identifier'); }
function sameQuote(a: SellValuation, b: SellValuation): boolean {
  return a.quoteId === b.quoteId && a.errUnits === b.errUnits && a.netUsdcUnits === b.netUsdcUnits &&
    a.maxErrUnits === b.maxErrUnits && a.expiresAtMs === b.expiresAtMs;
}

/** Single-process reference implementation. NOT a persistent or production ledger.
 * The future database adapter must preserve these transitions in serializable transactions.
 * Only trusted server-side verification/provider adapters may call these methods.
 */
export class DemoBillingEngine {
  private readonly config: Readonly<BillingConfig>;
  private readonly accounts = new Map<string, Account>();
  private readonly deposits = new Map<string, VerifiedDeposit>();
  private readonly reservations = new Map<string, Reservation>();
  private readonly batches = new Map<string, Batch>();
  private readonly saleSignatures = new Set<string>();
  private readonly entries: Entry[] = [];
  private queued = 0n;
  private inFlight = 0n;
  private sold = 0n;
  private proceeds = 0n;
  private costs = 0n;

  constructor(config: BillingConfig) {
    requireThat(config.network === 'solana-devnet', 'mainnet execution is not enabled');
    identifier(config.mint); identifier(config.vault); positive(config.maxTreasurySale, 'treasury cap');
    requireThat(config.bufferBps >= 0n && config.bufferBps <= 10_000n, 'invalid buffer');
    this.config = Object.freeze({ ...config });
  }
  private account(userId: string): Account {
    identifier(userId);
    let account = this.accounts.get(userId);
    if (!account) { account = { available: 0n, reserved: 0n }; this.accounts.set(userId, account); }
    return account;
  }
  private record(kind: Entry['kind'], reference: string, errUnits: bigint, userId?: string): void {
    this.entries.push(Object.freeze({ sequence: this.entries.length + 1, kind, reference, errUnits, userId }));
  }
  balance(userId: string) { return Object.freeze({ ...this.account(userId) }); }
  history(): readonly Entry[] { return this.entries.map(entry => Object.freeze({ ...entry })); }
  treasury() { return Object.freeze({ queuedErr: this.queued, inFlightErr: this.inFlight, soldErr: this.sold, receivedUsdc: this.proceeds, providerCostUsdMicros: this.costs }); }

  /** A structural type is NOT proof. Never expose this as a user-callable deposit endpoint. */
  creditVerifiedDeposit(proof: VerifiedDeposit): boolean {
    requireThat(proof.network === this.config.network && proof.mint === this.config.mint && proof.destination === this.config.vault && proof.finalized === true, 'deposit verification mismatch');
    identifier(proof.signature); identifier(proof.userId); positive(proof.errUnits, 'deposit');
    requireThat(Number.isSafeInteger(proof.instructionIndex) && proof.instructionIndex >= 0, 'invalid instruction index');
    const eventId = `${proof.network}:${proof.signature}:${proof.instructionIndex}`;
    const previous = this.deposits.get(eventId);
    if (previous) {
      requireThat(previous.userId === proof.userId && previous.errUnits === proof.errUnits, 'conflicting deposit replay');
      return false;
    }
    this.account(proof.userId).available += proof.errUnits;
    this.deposits.set(eventId, Object.freeze({ ...proof }));
    this.record('deposit', eventId, proof.errUnits, proof.userId);
    return true;
  }
  reserve(requestId: string, userId: string, maxCostUsdMicros: bigint, quote: SellValuation, nowMs: number): bigint {
    identifier(requestId); identifier(userId); positive(maxCostUsdMicros, 'maximum AI cost');
    const previous = this.reservations.get(requestId);
    if (previous) {
      requireThat(previous.userId === userId && previous.maxCost === maxCostUsdMicros && sameQuote(previous.quote, quote), 'conflicting request replay');
      requireThat(previous.state === 'reserved', 'request already completed');
      return previous.reserved;
    }
    validateValuation(quote, nowMs);
    const amount = errForCost(maxCostUsdMicros, quote, this.config.bufferBps);
    const account = this.account(userId);
    requireThat(account.available >= amount, 'insufficient ERR balance');
    account.available -= amount; account.reserved += amount;
    this.reservations.set(requestId, { id: requestId, userId, maxCost: maxCostUsdMicros, reserved: amount, bufferBps: this.config.bufferBps, quote: Object.freeze({ ...quote }), state: 'reserved' });
    this.record('reserve', requestId, amount, userId);
    return amount;
  }
  settle(requestId: string, actualCostUsdMicros: bigint): bigint {
    nonnegative(actualCostUsdMicros, 'actual AI cost');
    const request = this.reservations.get(requestId);
    requireThat(request, 'unknown request');
    if (request.state === 'settled') {
      requireThat(request.actualCost === actualCostUsdMicros, 'conflicting settlement replay');
      return request.charged!;
    }
    requireThat(request.state === 'reserved', 'request already cancelled');
    // Unknown or excessive provider cost keeps funds reserved for reconciliation.
    requireThat(actualCostUsdMicros <= request.maxCost, 'provider cost exceeds reservation; reconciliation required');
    const charged = errForCost(actualCostUsdMicros, request.quote, request.bufferBps);
    const release = request.reserved - charged;
    const account = this.account(request.userId);
    account.reserved -= request.reserved; account.available += release;
    this.queued += charged; this.costs += actualCostUsdMicros;
    request.state = 'settled'; request.actualCost = actualCostUsdMicros; request.charged = charged;
    this.record('usage', requestId, charged, request.userId);
    if (release > 0n) this.record('release', requestId, release, request.userId);
    return charged;
  }
  /** Only a trusted provider adapter can establish that no charge was incurred.
   * Timeouts, missing usage data and disconnected streams are NOT proof of no charge.
   */
  cancelUnbilled(requestId: string, providerConfirmedNoCharge: boolean): void {
    requireThat(providerConfirmedNoCharge === true, 'unknown provider charge; retain reservation');
    const request = this.reservations.get(requestId);
    requireThat(request, 'unknown request');
    if (request.state === 'cancelled') return;
    requireThat(request.state === 'reserved', 'request already settled');
    const account = this.account(request.userId);
    account.reserved -= request.reserved; account.available += request.reserved;
    request.state = 'cancelled';
    this.record('release', requestId, request.reserved, request.userId);
  }
  claimTreasurySale(batchId: string, errUnits: bigint, minUsdc: bigint): Readonly<Batch> {
    identifier(batchId); positive(errUnits, 'sale ERR'); positive(minUsdc, 'minimum sale proceeds');
    const previous = this.batches.get(batchId);
    if (previous) {
      requireThat(previous.errUnits === errUnits && previous.minUsdc === minUsdc, 'conflicting treasury replay');
      return Object.freeze({ ...previous });
    }
    requireThat(errUnits <= this.config.maxTreasurySale, 'treasury sale exceeds cap');
    requireThat(errUnits <= this.queued, 'insufficient unclaimed treasury ERR');
    const batch: Batch = { id: batchId, errUnits, minUsdc, state: 'pending' };
    this.batches.set(batchId, batch); this.queued -= errUnits; this.inFlight += errUnits;
    this.record('treasury-claim', batchId, errUnits);
    return Object.freeze({ ...batch });
  }
  confirmTreasurySale(batchId: string, signature: string, actualUsdc: bigint): void {
    identifier(signature); nonnegative(actualUsdc, 'sale proceeds');
    const batch = this.batches.get(batchId);
    requireThat(batch, 'unknown treasury batch');
    if (batch.state === 'confirmed') {
      requireThat(batch.signature === signature && batch.actualUsdc === actualUsdc, 'conflicting sale confirmation');
      return;
    }
    requireThat(batch.state === 'pending', 'treasury batch not pending');
    requireThat(!this.saleSignatures.has(signature), 'sale signature already used');
    requireThat(actualUsdc >= batch.minUsdc, 'sale below minimum; reconciliation required');
    batch.state = 'confirmed'; batch.signature = signature; batch.actualUsdc = actualUsdc;
    this.saleSignatures.add(signature); this.inFlight -= batch.errUnits; this.sold += batch.errUnits; this.proceeds += actualUsdc;
    this.record('treasury-confirm', batchId, batch.errUnits);
  }
  failTreasurySale(batchId: string, confirmedNotExecuted: boolean): void {
    requireThat(confirmedNotExecuted === true, 'unknown transaction outcome; retain treasury claim');
    const batch = this.batches.get(batchId);
    requireThat(batch, 'unknown treasury batch');
    if (batch.state === 'failed') return;
    requireThat(batch.state === 'pending', 'treasury batch not pending');
    batch.state = 'failed'; this.inFlight -= batch.errUnits; this.queued += batch.errUnits;
    this.record('treasury-fail', batchId, batch.errUnits);
  }
}
