// Counts what wallets spent with real money. A page only names a payment; who paid and how much is read from the network or
// the card shop, and every payment counts once. The total belongs to the wallet, so it is the same on every device.
import type { Hex } from 'viem';
import type { Sql } from '../../agent-wallet/src/store.js';
import { readLive, type LiveSettings } from '../../markets/src/live.js';
import { SOLANA_RPC } from '../../markets/src/sol-rpc.js';
import { reader } from '../../sponsors/src/chain.js';
import { avalancheSwap, avalancheWorth, Never, solanaSwap, solanaWorth, type SolanaTx } from './proof.js';
import { cleanWallet, DOLLAR, LATE_MS, MOST_WALLETS, readGoal, readReport, SPENT_API, type Counted, type Report, type Totals } from './rules.js';

const TABLES = ['CREATE TABLE IF NOT EXISTS spent (id TEXT PRIMARY KEY, wallet TEXT NOT NULL, usd INTEGER NOT NULL, at INTEGER NOT NULL)', 'CREATE INDEX IF NOT EXISTS spent_wallet ON spent (wallet)'];
class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }
type Sale = { wallet: string; price: number; refunded: boolean };
type Options = { settings: () => LiveSettings; open: () => Sql | Promise<Sql>; /** Asks the card shop who paid for a pack. */ sale: (memo: string) => Promise<Sale | null>; get?: typeof fetch; now?: () => number };
export type Spending = ReturnType<typeof createSpending>;
export function createSpending({ settings, open, sale, get = fetch, now = Date.now }: Options) {
  let ready: Sql | undefined; const look = reader((...a) => get(...a));
  const sql = async () => { if (ready) return ready; const db = await open(); for (const table of TABLES) await db.run(table, []); return ready = db; };
  async function solana(id: string): Promise<SolanaTx | null> {
    const response = await get(SOLANA_RPC.mainnet, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(9000), body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getTransaction', params: [id, { encoding: 'json', commitment: 'confirmed', maxSupportedTransactionVersion: 1 }] }) });
    const body = await response.json() as { result?: SolanaTx | null; error?: unknown }; if (!response.ok || body.error || body.result === undefined) throw new Error('No answer'); return body.result;
  }
  const fresh = (at: number | null) => { if (!at || now() - at > LATE_MS) throw new Never('This payment is too old to be counted.'); };
  /** Null while the network does not know the payment yet. */
  async function worthOf({ kind, id, wallet }: Report): Promise<{ wallet: string; usd: number } | null> {
    if (kind === 'pack') { const paid = await sale(id); if (!paid) return null; if (paid.refunded) throw new Never('This pack was refunded.'); return { wallet: paid.wallet, usd: Math.round(paid.price * DOLLAR) }; }
    if (kind === 'solana') { const seen = await solana(id); if (!seen) return null; fresh(seen.blockTime && seen.blockTime * 1000); return { wallet, usd: await solanaWorth(solanaSwap(seen, wallet, readLive(settings()).fees.solana?.receiver ?? null), get) }; }
    const seen = await look(id as Hex); if (!seen) return null; fresh(seen.at); return { wallet, usd: await avalancheWorth(avalancheSwap(seen, wallet, readLive(settings()).fees.avalanche?.receiver ?? null), get) };
  }
  async function count(report: Report): Promise<Counted> {
    const db = await sql(), key = `${report.kind}:${report.id}`, had = await db.first('SELECT wallet, usd FROM spent WHERE id = ?', [key]); if (had) return { state: 'counted', wallet: String(had.wallet), usd: Number(had.usd) / DOLLAR };
    let found; try { found = await worthOf(report); } catch (error) { if (error instanceof Never) throw new HttpError(409, error.message); throw new HttpError(502, 'This payment could not be checked yet. The page will ask again.'); }
    if (!found) return { state: 'waiting' };
    await db.run('INSERT INTO spent (id, wallet, usd, at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING', [key, found.wallet, found.usd, now()]); return { state: 'counted', wallet: found.wallet, usd: found.usd / DOLLAR };
  }
  async function totals(wallets: string[]): Promise<Totals> {
    const goal = readGoal(settings()); if (!wallets.length) return { goal, wallets: {} }; const db = await sql();
    const sums = await Promise.all(wallets.map(async w => [w, Number((await db.first('SELECT COALESCE(SUM(usd), 0) AS usd FROM spent WHERE wallet = ?', [w]))!.usd) / DOLLAR] as const)); return { goal, wallets: Object.fromEntries(sums) };
  }
  /** GET ?wallet=…&wallet=… gives the totals, POST {kind, id, wallet} reports one payment. Null for other addresses. */
  async function api(request: Request): Promise<Response | null> {
    const url = new URL(request.url); if (url.pathname !== SPENT_API) return null;
    const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    try {
      if (request.method === 'GET') { const asked = url.searchParams.getAll('wallet'), list = [...new Set(asked.map(cleanWallet))]; if (asked.length > MOST_WALLETS || list.includes(null)) throw new HttpError(400, 'This is not a wallet address.'); return json(await totals(list as string[])); }
      if (request.method !== 'POST' || !/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) throw new HttpError(405, 'Send JSON with POST.');
      const from = request.headers.get('origin'); if (from && URL.parse(from)?.host !== url.host) throw new HttpError(403, 'Not allowed from another website.');
      const text = await request.text(); if (text.length > 500) throw new HttpError(413, 'Too large.'); let raw: unknown; try { raw = JSON.parse(text); } catch { throw new HttpError(400, 'Not readable.'); }
      const report = readReport(raw); if (!report) throw new HttpError(400, 'Not readable.'); return json(await count(report));
    } catch (error) { return error instanceof HttpError ? json({ error: error.message }, error.status) : json({ error: 'Something went wrong. Try again in a moment.' }, 500); }
  }
  return { api };
}
