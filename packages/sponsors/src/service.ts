// The book-keeping of sponsored swaps. A sponsor asks, error402 approves by hand, the sponsor pays USDC or USDT from its own
// wallet, and from then on every covered swap takes its fee out of that budget. The browser is never believed: payments and
// swaps are read from the network, and prices come from here. Off until LIVE_SPONSORS and our own fee are both set.
import { isAddress, recoverMessageAddress, type Hex } from 'viem';
import type { Sql } from '../../agent-wallet/src/store.js';
import { markets } from '../../markets/src/charts.js';
import { bpsFor } from '../../markets/src/fees.js';
import { AVALANCHE_COINS, searchAvalanche } from '../../markets/src/kyber.js';
import { readLive, sponsorsOpen, type LiveSettings } from '../../markets/src/live.js';
import { isAmount, label, SwapError, type Coin } from '../../markets/src/types.js';
import { isHash, paidIn, reader, swapOf } from './chain.js';
import { cleanLink, covers, DAY_MS, DOLLAR, feeOn, HOLD_MS, LOGO_API, LOGO_SIZE, MAX_LOGO, measured, NO_OFFER, poolOf, REVIEW_MS, reviewText, SIGNED_MS, SPONSOR_API, wishText, wrongWish, type Offer, type Request as Ask, type Sponsor, type State, type Status, type Wish } from './rules.js';

export class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }
type Doc = { name: string; link: string; coin: Coin; stable: Wish['stable']; example?: true };
type Row = { id: string; secret: string; doc: Doc; contact: string; wallet: string; state: State; budget: number; daily: number; pool: number; used: number; volume: number; swaps: number; paid: string | null; made: number; pictured: boolean };
const TABLES = [
  'CREATE TABLE IF NOT EXISTS sponsors (id TEXT PRIMARY KEY, secret TEXT NOT NULL UNIQUE, doc TEXT NOT NULL, logo TEXT, contact TEXT NOT NULL, wallet TEXT NOT NULL, state TEXT NOT NULL, budget INTEGER NOT NULL, daily INTEGER NOT NULL, pool INTEGER NOT NULL DEFAULT 0, used INTEGER NOT NULL DEFAULT 0, volume INTEGER NOT NULL DEFAULT 0, swaps INTEGER NOT NULL DEFAULT 0, paid TEXT UNIQUE, made INTEGER NOT NULL)',
  // `state` is held while somebody confirms in their wallet, and done once the network showed the swap. A transaction counts once.
  'CREATE TABLE IF NOT EXISTS sponsored_swaps (id TEXT PRIMARY KEY, sponsor TEXT NOT NULL, wallet TEXT NOT NULL, src TEXT NOT NULL, dst TEXT NOT NULL, amount TEXT NOT NULL, usd INTEGER NOT NULL, fee INTEGER NOT NULL, state TEXT NOT NULL, tx TEXT UNIQUE, at INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS sponsored_swaps_wallet ON sponsored_swaps (sponsor, wallet, at)', 'CREATE INDEX IF NOT EXISTS sponsored_swaps_state ON sponsored_swaps (sponsor, state, at)',
];
const FIELDS = 'id, secret, doc, contact, wallet, state, budget, daily, pool, used, volume, swaps, paid, made, logo IS NOT NULL AS pictured';
/** Requests waiting for a decision: in all, and from one wallet. */
const MOST_WAITING = 200, MOST_EACH = 3, MOST_LIVE = 24, ASKED_MS = 60 * DAY_MS;
const token = (bytes: number) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const row = (r: Record<string, unknown>): Row => ({ ...r, doc: JSON.parse(String(r.doc)), pictured: Number(r.pictured) === 1 }) as unknown as Row;

/** Exactly one thing is accepted as a logo: a square PNG of the size our own page draws. */
export function readLogo(value: unknown): string | null {
  if (value === null || value === undefined) return null; const wrong = new HttpError(400, 'That picture cannot be used. Try a PNG or JPG.');
  if (typeof value !== 'string' || value.length > MAX_LOGO * 4 / 3 + 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw wrong;
  let raw: string; try { raw = atob(value); } catch { throw wrong; }
  const word = (i: number) => (raw.charCodeAt(i) << 24 | raw.charCodeAt(i + 1) << 16 | raw.charCodeAt(i + 2) << 8 | raw.charCodeAt(i + 3)) >>> 0;
  if (raw.slice(0, 8) !== '\x89PNG\r\n\x1a\n' || raw.slice(12, 16) !== 'IHDR' || word(16) !== LOGO_SIZE || word(20) !== LOGO_SIZE || raw.slice(-8, -4) !== 'IEND') throw wrong;
  return value;
}

type Options = { settings: () => LiveSettings; open: () => Sql | Promise<Sql>; get?: typeof fetch; now?: () => number; /** Only on a developer's computer: shows one made-up sponsor while no fee is set. */ example?: boolean };
export function createSponsors({ settings, open, get = fetch, now = Date.now, example = false }: Options) {
  let ready: Sql | undefined; const look = reader((...a) => get(...a));
  const sql = async () => { if (ready) return ready; const db = await open(); for (const table of TABLES) await db.run(table, []); return ready = db; };
  const terms = (): { top: number; other: number; receiver: string | null; example: boolean } | null => {
    const set = settings(), fee = readLive(set).fees.avalanche; if (sponsorsOpen(set) && fee) return { ...fee, example: false };
    return example && !fee ? { top: 10, other: 30, receiver: null, example: true } : null;
  };
  const on = () => { const t = terms(); if (!t) throw new HttpError(503, 'Sponsored swaps are not switched on yet.'); return t; };
  const real = () => { const t = on(); if (!t.receiver) throw new HttpError(409, 'This is an example on this computer. Requests open once the fee wallet is set.'); return { ...t, receiver: t.receiver }; };

  let prices = new Map<string, { price: number; at: number }>();
  async function price(id: string): Promise<number> {
    const coin = AVALANCHE_COINS.find(c => c.id === id)!, kept = prices.get(id); if (kept && now() - kept.at < 60_000) return kept.price;
    const from = coin.native ? AVALANCHE_COINS.find(c => c.symbol === 'WAVAX')!.id : id;
    const found = (await markets('avalanche', [from], get).catch(() => null))?.get(from.toLowerCase())?.price ?? null; if (!found || found <= 0) throw new HttpError(502, 'The price did not load. Try again in a moment.');
    prices.set(id, { price: found, at: now() }); return found;
  }
  const value = async (id: string, amount: bigint) => Math.round(await price(id) * Number(amount) / 10 ** AVALANCHE_COINS.find(c => c.id === id)!.decimals * DOLLAR);

  async function list(wanted: string, values: (string | number)[], most: number): Promise<Row[]> {
    const found = await (await sql()).first(`SELECT json_group_array(json_object('id', id, 'secret', secret, 'doc', doc, 'contact', contact, 'wallet', wallet, 'state', state, 'budget', budget, 'daily', daily, 'pool', pool, 'used', used, 'volume', volume, 'swaps', swaps, 'paid', paid, 'made', made, 'pictured', pictured)) AS list FROM (SELECT ${FIELDS} FROM sponsors WHERE ${wanted} LIMIT ?)`, [...values, most]);
    return (JSON.parse(String(found!.list)) as Record<string, unknown>[]).map(row);
  }
  const one = async (field: 'id' | 'secret', key: unknown): Promise<Row> => { const r = typeof key === 'string' && /^[A-Za-z0-9_-]{12,32}$/.test(key) ? await (await sql()).first(`SELECT ${FIELDS} FROM sponsors WHERE ${field} = ?`, [key]) : null; if (!r) throw new HttpError(404, 'This request does not exist.'); return row(r); };
  /** What a wallet already used of a sponsor today, with what is set aside for it right now. */
  const USED = "(SELECT COALESCE(SUM(usd), 0) FROM sponsored_swaps d WHERE d.sponsor = s.id AND d.wallet = ? AND ((d.state = 'done' AND d.at > ?) OR (d.state = 'held' AND d.at > ?)))", HELD = "(SELECT COALESCE(SUM(fee), 0) FROM sponsored_swaps h WHERE h.sponsor = s.id AND h.state = 'held' AND h.at > ?)";
  const face = (r: Row) => ({ id: r.id, name: r.doc.name, link: r.doc.link, logo: r.pictured ? `${LOGO_API}?id=${r.id}` : r.doc.coin.icon, coin: r.doc.coin, daily: r.daily, example: r.doc.example === true });

  async function offer(wallet: string): Promise<Offer> {
    const t = terms(); if (!t) return NO_OFFER;
    const db = await sql(); if (t.example) await seed(db);
    const live = (await list("state = 'live' AND used < pool ORDER BY pool - used DESC", [], MOST_LIVE)).filter(r => (r.doc.example === true) === t.example), sponsors: Sponsor[] = [];
    for (const r of live) {
      const n = (await db.first(`SELECT ${HELD} AS held, ${wallet ? USED : '0'} AS used FROM sponsors s WHERE s.id = ?`, [now() - HOLD_MS, ...(wallet ? [wallet, now() - DAY_MS, now() - HOLD_MS] : []), r.id]))!;
      sponsors.push({ ...face(r), left: Math.max(0, r.pool - r.used - Number(n.held)), room: Math.max(0, r.daily - Number(n.used)) });
    }
    return { on: true, top: t.top, other: t.other, receiver: t.receiver, sponsors };
  }
  async function seed(db: Sql) {
    const coin = AVALANCHE_COINS.find(c => c.symbol === 'LINK.e')!, doc: Doc = { name: 'Example project', link: 'https://example.com', coin, stable: 'USDC', example: true };
    await db.run("INSERT INTO sponsors (id, secret, doc, contact, wallet, state, budget, daily, pool, made) VALUES ('example-0001', 'example-000000000001', ?, 'example', '', 'live', ?, ?, ?, ?) ON CONFLICT DO NOTHING", [JSON.stringify(doc), 1000 * DOLLAR, 500 * DOLLAR, poolOf(1000 * DOLLAR), now()]);
  }
  async function status(r: Row): Promise<Status> {
    const people = Number((await (await sql()).first("SELECT COUNT(DISTINCT wallet) AS n FROM sponsored_swaps WHERE sponsor = ? AND state = 'done'", [r.id]))!.n);
    return { ...face(r), state: r.state, budget: r.budget, stable: r.doc.stable, pool: r.pool, used: r.used, volume: r.volume, swaps: r.swaps, wallets: people, made: r.made, paid: r.paid, receiver: r.state === 'approved' ? terms()?.receiver ?? null : null, wallet: r.wallet };
  }

  const address = (v: unknown): string => { if (typeof v !== 'string' || !isAddress(v, { strict: false })) throw new HttpError(400, 'This is not a wallet address.'); return v.toLowerCase(); };
  async function signedBy(text: string, signature: unknown): Promise<string> {
    if (typeof signature !== 'string' || !/^0x[0-9a-f]{130}$/i.test(signature)) throw new HttpError(403, 'This wallet signs in a way we cannot check. Use a normal wallet, not a shared one.');
    return (await recoverMessageAddress({ message: text, signature: signature as Hex }).catch(() => '')).toLowerCase();
  }
  const recent = (at: unknown, ms: number): number => { const n = Number(at); if (!Number.isFinite(n) || n > now() + 60_000 || n < now() - ms) throw new HttpError(401, 'This approval is too old. Sign again.'); return n; };

  async function ask(body: Record<string, unknown>, site: string): Promise<{ status: Status; key: string }> {
    real(); const raw = (body.wish ?? {}) as Wish, wallet = address(body.wallet), at = recent(body.at, SIGNED_MS);
    const wish: Wish = { coin: String(raw.coin ?? ''), name: String(raw.name ?? ''), link: String(raw.link ?? ''), contact: String(raw.contact ?? ''), logo: readLogo(raw.logo), budget: Number(raw.budget), daily: Number(raw.daily), stable: raw.stable };
    const wrong = wrongWish(wish); if (wrong) throw new HttpError(400, wrong);
    // The coin comes from KyberSwap's own list, never from the browser, and only when that list calls it checked.
    const found = (await searchAvalanche(wish.coin, get).catch(error => { throw new HttpError(502, error instanceof SwapError ? error.message : 'The coin list did not load.'); })).find(c => c.id.toLowerCase() === wish.coin.toLowerCase());
    if (!found?.verified) throw new HttpError(409, 'KyberSwap has not checked this coin yet, so its swaps cannot be sponsored.'); if (found.symbol === 'WAVAX') throw new HttpError(409, 'Choose AVAX instead of WAVAX.');
    if (await signedBy(wishText(site, wallet, wish, found.symbol, at), body.signature) !== wallet) throw new HttpError(403, 'The signature does not belong to this wallet.');
    const db = await sql(), id = token(9), secret = token(18), doc: Doc = { name: label(wish.name, 24), link: cleanLink(wish.link)!, coin: { ...found, price: null, change: null, liquidity: null, volume: null }, stable: wish.stable };
    await db.run("DELETE FROM sponsors WHERE state IN ('asked', 'refused') AND made < ?", [now() - ASKED_MS]);
    const saved = await db.run("INSERT INTO sponsors (id, secret, doc, logo, contact, wallet, state, budget, daily, made) SELECT ?, ?, ?, NULLIF(?, ''), ?, ?, 'asked', ?, ?, ? WHERE (SELECT COUNT(*) FROM sponsors WHERE state = 'asked') < ? AND (SELECT COUNT(*) FROM sponsors WHERE state = 'asked' AND wallet = ?) < ?",
      [id, secret, JSON.stringify(doc), wish.logo ?? '', label(wish.contact, 80), wallet, wish.budget * DOLLAR, wish.daily * DOLLAR, now(), MOST_WAITING, wallet, MOST_EACH]);
    if (!saved) throw new HttpError(429, 'Too many requests are waiting for an answer already. Try again tomorrow.');
    return { status: await status(await one('id', id)), key: secret };
  }

  /** The payment is found on the network: from the wallet that asked, to our own, in USDC or USDT, after it was asked for, once. */
  async function paid(body: Record<string, unknown>): Promise<Status | 'waiting'> {
    const { receiver } = real(), r = await one('secret', body.key); if (!isHash(body.tx)) throw new HttpError(400, 'This is not a transaction id. It starts with 0x and has 66 characters.');
    const tx = body.tx.toLowerCase(); if (r.paid) return status(r); if (r.state !== 'approved') throw new HttpError(409, 'This request is not approved yet.');
    const seen = await look(tx as Hex).catch(() => { throw new HttpError(502, 'The network did not answer. Your payment is safe, this page will ask again.'); }); if (!seen) return 'waiting';
    const amount = paidIn(seen, r.wallet, receiver); if (!amount || seen.at < r.made - 60_000) throw new HttpError(409, `This transaction is not a payment from ${r.wallet.slice(0, 6)}…${r.wallet.slice(-4)} to error402.`);
    if (amount < r.budget) throw new HttpError(409, `This payment is $${(amount / DOLLAR).toLocaleString('en-US')}, but $${(r.budget / DOLLAR).toLocaleString('en-US')} was agreed. Write to us and we will sort it out.`);
    let done = 0; try { done = await (await sql()).run("UPDATE sponsors SET state = 'live', pool = ?, paid = ? WHERE id = ? AND state = 'approved' AND paid IS NULL", [poolOf(amount), tx, r.id]); } catch { throw new HttpError(409, 'This payment was already used.'); }
    if (!done) throw new HttpError(409, 'This request changed in the meantime. Reload the page.'); return status(await one('id', r.id));
  }

  const PASSED = 'No longer covered for this swap. Check the fee and press again. Nothing was sent.';
  /** Sets the fee of one swap aside. Budget and daily limit are counted in the same step as writing it down, so two people can never use the same dollar. */
  async function hold(body: Record<string, unknown>): Promise<{ hold: string; fee: number }> {
    const { example: demo, ...rates } = on(), wallet = address(body.wallet), r = await one('id', body.id), from = String(body.from), to = String(body.to);
    if (!isAmount(body.input) || !isAmount(body.output) || body.input === '0') throw new HttpError(400, 'Not readable.'); if ((r.doc.example === true) !== demo || !covers(r.doc, from, to)) throw new HttpError(409, PASSED);
    const side = measured(from, to)!, usd = Math.max(1, await value(side === 'from' ? from : to, BigInt(side === 'from' ? body.input : body.output))), fee = feeOn(usd, bpsFor(from, to, rates)), id = token(12), db = await sql(), fresh = now() - HOLD_MS;
    await db.run("DELETE FROM sponsored_swaps WHERE state = 'held' AND at < ?", [now() - DAY_MS]);
    const saved = await db.run(`INSERT INTO sponsored_swaps (id, sponsor, wallet, src, dst, amount, usd, fee, state, at) SELECT ?, s.id, ?, ?, ?, ?, ?, ?, 'held', ? FROM sponsors s WHERE s.id = ? AND s.state = 'live' AND s.used + ${HELD} + ? <= s.pool AND ${USED} + ? <= s.daily`,
      [id, wallet, from, to, body.input, usd, fee, now(), r.id, fresh, fee, wallet, now() - DAY_MS, fresh, usd]);
    if (!saved) throw new HttpError(409, PASSED); return { hold: id, fee };
  }
  /** Turns what was set aside into money spent, but never into more than that. */
  async function swapped(body: Record<string, unknown>): Promise<{ state: 'waiting' | 'done' | 'failed'; fee?: number }> {
    const rates = on(), db = await sql(); if (typeof body.hold !== 'string' || !isHash(body.tx)) throw new HttpError(400, 'Not readable.');
    const h = await db.first('SELECT sponsor, wallet, src, dst, amount, usd, fee, state, at FROM sponsored_swaps WHERE id = ?', [body.hold]); if (!h) throw new HttpError(404, 'Nothing was set aside for this swap.');
    if (h.state === 'done') return { state: 'done', fee: Number(h.fee) };
    const seen = await look(body.tx).catch(() => null); if (!seen) return { state: 'waiting' };
    const found = seen.at < Number(h.at) - 60_000 ? 'This swap is older.' : swapOf(seen, { wallet: String(h.wallet), from: String(h.src), to: String(h.dst), input: BigInt(String(h.amount)) });
    if (found === 'failed') { await release(body.hold); return { state: 'failed' }; } if (typeof found === 'string') throw new HttpError(409, found);
    // Selling the sponsor's coin was counted with what the browser expected to get. Now it is counted with what the swap guaranteed.
    const usd = measured(String(h.src), String(h.dst)) === 'to' ? Math.min(Number(h.usd), await value(String(h.dst), found.least).catch(() => Number(h.usd))) : Number(h.usd), fee = Math.min(Number(h.fee), feeOn(usd, bpsFor(String(h.src), String(h.dst), rates)));
    let done = 0; try { done = await db.run("UPDATE sponsored_swaps SET state = 'done', tx = ?, usd = ?, fee = ? WHERE id = ? AND state = 'held'", [body.tx.toLowerCase(), usd, fee, body.hold]); } catch { throw new HttpError(409, 'This swap was already counted.'); }
    if (done) await db.run('UPDATE sponsors SET used = MIN(pool, used + ?), volume = volume + ?, swaps = swaps + 1 WHERE id = ?', [fee, usd, String(h.sponsor)]);
    return { state: 'done', fee };
  }
  const release = async (id: unknown) => { if (typeof id === 'string') await (await sql()).run("DELETE FROM sponsored_swaps WHERE id = ? AND state = 'held'", [id]); return { state: 'released' as const }; };

  /** Only the wallet that receives the money may look at requests and decide. */
  async function owner(body: Record<string, unknown>, site: string) {
    const { receiver } = real(), at = recent(body.at, REVIEW_MS); if (await signedBy(reviewText(site, receiver, at), body.signature) !== receiver.toLowerCase()) throw new HttpError(403, 'Only the wallet that receives the fees can do this.');
  }
  async function review(body: Record<string, unknown>, site: string): Promise<{ requests: Ask[] }> {
    await owner(body, site);
    if (body.do === 'decide') {
      const r = await one('id', body.id), steps: Partial<Record<State, State[]>> = { asked: ['approved', 'refused'], approved: ['refused'], refused: ['approved'], live: ['paused'], paused: ['live'] }, next = body.to as State;
      if (!steps[r.state]?.includes(next)) throw new HttpError(409, 'This request changed in the meantime. Reload the list.');
      if (!await (await sql()).run('UPDATE sponsors SET state = ? WHERE id = ? AND state = ?', [next, r.id, r.state])) throw new HttpError(409, 'This request changed in the meantime. Reload the list.');
    }
    const rows = (await list("1 = 1 ORDER BY CASE state WHEN 'asked' THEN 0 WHEN 'approved' THEN 1 WHEN 'live' THEN 2 WHEN 'paused' THEN 3 ELSE 4 END, made DESC", [], 100)).filter(r => !r.doc.example), requests: Ask[] = [];
    for (const r of rows) requests.push({ ...await status(r), key: r.secret, contact: r.contact }); return { requests };
  }

  async function logo(id: string): Promise<Response> {
    const found = /^[A-Za-z0-9_-]{12}$/.test(id) ? await (await sql()).first('SELECT logo FROM sponsors WHERE id = ?', [id]) : null; if (!found?.logo) throw new HttpError(404, 'There is no picture.');
    return new Response(Uint8Array.from(atob(String(found.logo)), c => c.charCodeAt(0)), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" } });
  }
  const json = (body: unknown, code = 200) => Response.json(body, { status: code, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  /** Returns null for addresses that are not part of this service. */
  async function api(request: Request): Promise<Response | null> {
    const url = new URL(request.url); if (url.pathname !== SPONSOR_API && url.pathname !== LOGO_API) return null;
    try {
      const from = request.headers.get('origin'); if (from && from !== url.origin) throw new HttpError(403, 'Not allowed from another website.');
      if (request.method === 'GET') { if (url.pathname === LOGO_API) return await logo(url.searchParams.get('id') ?? ''); const wallet = url.searchParams.get('wallet'); return json(await offer(wallet ? address(wallet) : '')); }
      if (request.method !== 'POST' || url.pathname === LOGO_API) throw new HttpError(405, 'Not supported.');
      const text = await request.text(); if (text.length > MAX_LOGO * 4 / 3 + 3000) throw new HttpError(413, 'That picture is too large.');
      let body: Record<string, unknown>; try { body = JSON.parse(text) as Record<string, unknown>; } catch { throw new HttpError(400, 'Not readable.'); } if (!body || typeof body !== 'object') throw new HttpError(400, 'Not readable.');
      switch (body.do) {
        case 'ask': return json(await ask(body, url.host));
        case 'status': return json({ status: await status(await one('secret', body.key)) });
        case 'paid': { const made = await paid(body); return made === 'waiting' ? json({ waiting: true }, 202) : json({ status: made }); }
        case 'hold': return json(await hold(body));
        case 'swapped': return json(await swapped(body));
        case 'release': return json(await release(body.hold));
        case 'review': case 'decide': return json(await review(body, url.host));
        default: throw new HttpError(400, 'Unknown request.');
      }
    } catch (error) { return error instanceof HttpError ? json({ error: error.message }, error.status) : json({ error: 'Something went wrong. Try again in a moment.' }, 500); }
  }
  return { api };
}
export type Sponsors = ReturnType<typeof createSponsors>;
