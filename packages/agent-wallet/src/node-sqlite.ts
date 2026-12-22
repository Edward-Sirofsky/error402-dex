// The same storage on a developer's computer, in one file. Node only; the hosted site uses Cloudflare D1.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Sql } from './store.js';

export async function nodeSqlite(file = ':memory:'): Promise<Sql> {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const { DatabaseSync } = await import('node:sqlite'), db = new DatabaseSync(file);
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 3000');
  return { run: async (sql, values) => Number(db.prepare(sql).run(...values).changes), first: async (sql, values) => (db.prepare(sql).get(...values) as Record<string, unknown> | undefined) ?? null };
}
