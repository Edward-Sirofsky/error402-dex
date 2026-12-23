// Which connected wallet opened packs, and which pages of shared pulls it made. Campaign sites ask this to check a quest.
// POST /api/rips/opened                the Packs page reports opened packs
// GET  /api/rips?wallet=0x…&since=…    has this wallet opened a pack since then (unix time in seconds)?
// Cards are drawn in the browser, so this is what a browser says it did. That is enough for demo packs that are worth
// nothing. Before a pack or a reward is worth cheating for, the server has to draw the cards and the wallet has to sign.
import type { Sql } from '../../agent-wallet/src/store.js';
import { PACK_CODE } from '../../packs/src/normalize.js';
import { LATE_MS, MAX_REPORT, pullUrl } from './gift.js';

export class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }
/** How long openings and shares can be asked for. Apart from the shared pages themselves, which make room for newer ones. */
export const COUNT_MS = 180 * 86_400_000, MAX_LINKS = 20;
const WALLET = /^0x[0-9a-fA-F]{40}$/, OPENING = /^(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|gift-[A-Za-z0-9_-]{12})$/;
// Tables of their own: the live database already has shared_rips, and its doc is shown to everybody.
export const WALLET_TABLES = [
  // The wallet is part of the key, because everybody who opens the same gift link reports the same id.
  'CREATE TABLE IF NOT EXISTS wallet_rips (wallet TEXT NOT NULL, id TEXT NOT NULL, pack TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (wallet, id))',
  'CREATE INDEX IF NOT EXISTS wallet_rips_when ON wallet_rips (wallet, at)', 'CREATE INDEX IF NOT EXISTS wallet_rips_age ON wallet_rips (at)',
  'CREATE TABLE IF NOT EXISTS wallet_shares (rip TEXT PRIMARY KEY, wallet TEXT NOT NULL, made INTEGER NOT NULL)',
  'CREATE INDEX IF NOT EXISTS wallet_shares_when ON wallet_shares (wallet, made)', 'CREATE INDEX IF NOT EXISTS wallet_shares_age ON wallet_shares (made)',
];
export function readWallet(value: unknown): string {
  if (typeof value !== 'string' || !WALLET.test(value)) throw new HttpError(400, 'This is not a wallet address.');
  return value.toLowerCase();
}

export function createWalletRips({ sql, now }: { sql: () => Promise<Sql>; now: () => number }) {
  return {
    /** Reporting the same opening again changes nothing, so the page can safely repeat itself after a lost connection. */
    async opened(body: Record<string, unknown>): Promise<{ saved: number }> {
      const wallet = readWallet(body.wallet), list = body.opened, wrong = new HttpError(400, 'Not readable.');
      if (!Array.isArray(list) || !list.length || list.length > MAX_REPORT) throw wrong;
      const values = (list as unknown[]).flatMap(item => {
        const { id, pack, ago } = (item ?? {}) as Record<string, unknown>;
        if (typeof id !== 'string' || !OPENING.test(id) || typeof pack !== 'string' || !PACK_CODE.test(pack) || typeof ago !== 'number' || !(ago >= 0 && ago <= LATE_MS)) throw wrong;
        return [wallet, id, pack, now() - Math.floor(ago)];
      });
      const db = await sql(); await db.run('DELETE FROM wallet_rips WHERE at < ?', [now() - COUNT_MS]);
      return { saved: await db.run(`INSERT INTO wallet_rips (wallet, id, pack, at) VALUES ${list.map(() => '(?, ?, ?, ?)').join(', ')} ON CONFLICT DO NOTHING`, values) };
    },
    async shared(rip: string, wallet: string): Promise<void> {
      const db = await sql(); await db.run('DELETE FROM wallet_shares WHERE made < ?', [now() - COUNT_MS]);
      await db.run('INSERT INTO wallet_shares (rip, wallet, made) VALUES (?, ?, ?)', [rip, wallet, now()]);
    },
    /** `links` are the pages this wallet made itself, so that a post can be matched to the person who wrote it. */
    async check(url: URL): Promise<{ done: boolean; count: number; links: string[] }> {
      const wallet = readWallet(url.searchParams.get('wallet')), since = Number(url.searchParams.get('since') ?? 0) * 1000;
      if (!Number.isFinite(since) || since < 0) throw new HttpError(400, 'since has to be a unix time in seconds.');
      const db = await sql(), count = Number((await db.first('SELECT COUNT(*) AS n FROM wallet_rips WHERE wallet = ? AND at >= ?', [wallet, since]))!.n);
      const rips = await db.first('SELECT json_group_array(rip) AS list FROM (SELECT rip FROM wallet_shares WHERE wallet = ? AND made >= ? ORDER BY made DESC, rowid DESC LIMIT ?)', [wallet, since, MAX_LINKS]);
      return { done: count > 0, count, links: (JSON.parse(String(rips!.list)) as string[]).map(rip => pullUrl(rip, `${url.origin}/`)) };
    },
  };
}
