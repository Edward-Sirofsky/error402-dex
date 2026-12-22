// Storage for agent wallets. One wallet is one record that is only replaced when nobody else changed it in the meantime,
// so two agents asking at the same moment cannot spend the same money twice. Works on Cloudflare D1 and on Node's SQLite.
export type Sql = { run(sql: string, values: (string | number)[]): Promise<number>; first(sql: string, values: (string | number)[]): Promise<Record<string, unknown> | null> };
export type Link = { wallet: string; kind: 'session' | 'agent'; ref: string };
export type Store = ReturnType<typeof createStore>;

const TABLES = [
  'CREATE TABLE IF NOT EXISTS agent_wallets (id TEXT PRIMARY KEY, version INTEGER NOT NULL, doc TEXT NOT NULL, changed INTEGER NOT NULL)',
  // Only a fingerprint of each key is kept, so a copy of this table opens nothing.
  'CREATE TABLE IF NOT EXISTS agent_wallet_links (hash TEXT PRIMARY KEY, wallet TEXT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL, expires INTEGER NOT NULL)',
];
export function createStore(open: () => Sql | Promise<Sql>, now: () => number = Date.now) {
  let ready: Sql | undefined;
  const sql = async () => { if (ready) return ready; const made = await open(); for (const table of TABLES) await made.run(table, []); return ready = made; };
  return {
    async get(id: string) { const row = await (await sql()).first('SELECT doc, version FROM agent_wallets WHERE id = ?', [id]); return row ? { doc: String(row.doc), version: Number(row.version) } : null; },
    async create(id: string, doc: string) { return await (await sql()).run('INSERT INTO agent_wallets (id, version, doc, changed) VALUES (?, 1, ?, ?) ON CONFLICT (id) DO NOTHING', [id, doc, now()]) === 1; },
    async save(id: string, doc: string, version: number) { return await (await sql()).run('UPDATE agent_wallets SET doc = ?, version = version + 1, changed = ? WHERE id = ? AND version = ?', [doc, now(), id, version]) === 1; },
    async remove(id: string) { const db = await sql(); await db.run('DELETE FROM agent_wallet_links WHERE wallet = ?', [id]); await db.run('DELETE FROM agent_wallets WHERE id = ?', [id]); },
    async link(hash: string): Promise<Link | null> { const row = await (await sql()).first("SELECT wallet, kind, ref FROM agent_wallet_links WHERE hash = ? AND expires > ? AND kind <> 'used'", [hash, now()]); return row ? { wallet: String(row.wallet), kind: row.kind as Link['kind'], ref: String(row.ref) } : null; },
    async addLink(hash: string, link: Link, expires: number) { await (await sql()).run('INSERT INTO agent_wallet_links (hash, wallet, kind, ref, expires) VALUES (?, ?, ?, ?, ?)', [hash, link.wallet, link.kind, link.ref, expires]); },
    async dropAgent(wallet: string, ref: string) { await (await sql()).run("DELETE FROM agent_wallet_links WHERE wallet = ? AND kind = 'agent' AND ref = ?", [wallet, ref]); },
    /** True the first time only. Used approvals are kept until they would have expired anyway. */
    async once(hash: string, wallet: string, expires: number) {
      const db = await sql(); await db.run('DELETE FROM agent_wallet_links WHERE expires < ?', [now()]);
      return await db.run("INSERT INTO agent_wallet_links (hash, wallet, kind, ref, expires) VALUES (?, ?, 'used', '', ?) ON CONFLICT (hash) DO NOTHING", [hash, wallet, expires]) === 1;
    },
  };
}

type D1 = { prepare(sql: string): { bind(...values: unknown[]): { run(): Promise<{ meta: { changes: number } }>; first(): Promise<Record<string, unknown> | null> } } };
export const d1 = (db: D1): Sql => ({ run: async (sql, values) => (await db.prepare(sql).bind(...values).run()).meta.changes, first: (sql, values) => db.prepare(sql).bind(...values).first() });
