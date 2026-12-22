// Public market discovery only. No account data, keys, signatures or order submission.
const BASE = 'https://api.pacifica.fi/api/v1';
export const SHORT_WATCHLIST = [
  { token: 'BONK', symbol: 'kBONK' }, { token: 'WIF', symbol: 'WIF' },
  { token: 'POPCAT', symbol: 'POPCAT' }, { token: 'MEW', symbol: 'MEW' },
  { token: 'BOME', symbol: 'BOME' },
] as const;
export interface ShortMarket {
  token: string; symbol: string;
  status: 'book-observed' | 'listed-unverified' | 'not-listed';
  reason: string;
  mark?: number; minOrderUsd?: number; spreadBps?: number;
  bidDepthUsd?: number; askDepthUsd?: number; bookAt?: number; priceAt?: number;
}
export interface ShortSnapshot {
  network: 'solana-mainnet'; venue: 'Pacifica'; mode: 'public-data'; executionEnabled: false;
  observedAt: number; expiresAt: number;
  fees: { maker: number; taker: number } | null;
  markets: ShortMarket[];
}
type Row = Record<string, unknown>;
function row(value: unknown): Row {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid public data');
  return value as Row;
}
function numeric(value: unknown, positive = false): number {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^-?\d+(\.\d+)?$/.test(value))) throw new Error('Invalid number');
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || (positive && parsed <= 0)) throw new Error('Invalid number');
  return parsed;
}
function fresh(value: unknown, now: number): number {
  const timestamp = numeric(value, true);
  if (!Number.isSafeInteger(timestamp) || now - timestamp > 30_000 || timestamp > now + 5_000) throw new Error('Stale market data');
  return timestamp;
}
function rows(value: unknown): Row[] {
  if (!Array.isArray(value)) throw new Error('Invalid listing response');
  return value.map(row);
}
export function inspectBook(value: unknown, symbol: string, now: number) {
  const book = row(value);
  if (book.s !== symbol || !Array.isArray(book.l) || book.l.length !== 2) throw new Error('Wrong market');
  const bookAt = fresh(book.t, now);
  const sides = book.l.map((side, sideIndex) => {
    if (!Array.isArray(side) || side.length === 0 || side.length > 10) throw new Error('Missing book');
    const levels = side.map(item => { const level = row(item); return { price: numeric(level.p, true), amount: numeric(level.a, true) }; });
    for (let i = 1; i < levels.length; i++) {
      if (sideIndex === 0 ? levels[i]!.price >= levels[i - 1]!.price : levels[i]!.price <= levels[i - 1]!.price) throw new Error('Unordered book');
    }
    return { top: levels[0]!.price, depth: levels.reduce((sum, level) => sum + level.price * level.amount, 0) };
  });
  const [bid, ask] = sides;
  if (!bid || !ask || bid.top >= ask.top || !Number.isFinite(bid.depth + ask.depth)) throw new Error('Invalid spread');
  return { bookAt, spreadBps: (ask.top - bid.top) / ((ask.top + bid.top) / 2) * 10_000, bidDepthUsd: bid.depth, askDepthUsd: ask.depth };
}
export function makeShortMarketReader(fetcher: typeof fetch = fetch, clock: () => number = Date.now) {
  let cached: ShortSnapshot | undefined;
  let inFlight: Promise<ShortSnapshot> | undefined;
  async function get(path: string): Promise<unknown> {
    const response = await fetcher(BASE + path, { method: 'GET', redirect: 'error', signal: AbortSignal.timeout(8_000), headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('Public venue data unavailable');
    const body = row(await response.json());
    if (body.success !== true) throw new Error('Public venue data unavailable');
    return body.data;
  }
  async function read(): Promise<ShortSnapshot> {
    const [infoResult, pricesResult, feesResult] = await Promise.allSettled([get('/info'), get('/info/prices'), get('/info/fees')]);
    if (infoResult.status !== 'fulfilled') throw new Error('Listings unavailable');
    const info = rows(infoResult.value);
    const prices = pricesResult.status === 'fulfilled' ? rows(pricesResult.value) : [];
    let fees: ShortSnapshot['fees'] = null;
    if (feesResult.status === 'fulfilled') {
      try {
        const tier = rows(feesResult.value).find(item => item.level === 0);
        if (tier) {
          const maker = numeric(tier.maker_fee_rate), taker = numeric(tier.taker_fee_rate);
          if (maker >= 0 && maker < 0.1 && taker >= 0 && taker < 0.1) fees = { maker, taker };
        }
      } catch { /* Missing fees must never become zero fees. */ }
    }
    const markets: ShortMarket[] = await Promise.all(SHORT_WATCHLIST.map(async candidate => {
      const market = info.find(item => item.symbol === candidate.symbol && item.instrument_type === 'perpetual');
      if (!market) return { ...candidate, status: 'not-listed' as const, reason: 'Not in this venue’s listing response. Other venues have not been ruled out.' };
      try {
        const book = await get('/book?symbol=' + encodeURIComponent(candidate.symbol));
        const now = clock();
        const price = prices.find(item => item.symbol === candidate.symbol);
        if (!price) throw new Error('No price');
        return { ...candidate, status: 'book-observed' as const, reason: 'Two-sided order book observed. Opening, closing and account eligibility remain unverified.',
          mark: numeric(price.mark, true), priceAt: fresh(price.timestamp, now), minOrderUsd: numeric(market.min_order_size, true),
          ...inspectBook(book, candidate.symbol, now) };
      } catch {
        return { ...candidate, status: 'listed-unverified' as const, reason: 'Listed, but fresh prices and a valid two-sided order book could not be verified.' };
      }
    }));
    const observedAt = clock();
    const timestamps = markets.flatMap(market => market.status === 'book-observed' ? [market.bookAt!, market.priceAt!] : []);
    const expiresAt = Math.min(observedAt + 30_000, ...timestamps.map(time => time + 30_000));
    return { network: 'solana-mainnet', venue: 'Pacifica', mode: 'public-data', executionEnabled: false, observedAt, expiresAt, fees, markets };
  }
  return function load(): Promise<ShortSnapshot> {
    if (cached && clock() - cached.observedAt < 10_000 && clock() < cached.expiresAt) return Promise.resolve(cached);
    if (!inFlight) inFlight = read().then(value => { cached = value; return value; }).finally(() => { inFlight = undefined; });
    return inFlight;
  };
}
