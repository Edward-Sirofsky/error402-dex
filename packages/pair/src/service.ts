// The mailbox between a phone and a browser. It keeps sealed boxes for a few hours and cannot open them.
import type { Sql } from '../../agent-wallet/src/store.js';
import { KEY, MAX_BOX, MAX_MAILS, PAIR_API, PAIR_ID, PAIR_MS, SCAN_MS, type Side } from './pair.js';

class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }
/** How long one question may wait for an answer, and how often it looks. */
export const HOLD_MS = 20_000, LOOK_MS = 1000;
const TABLES = ['CREATE TABLE IF NOT EXISTS pairs (id TEXT PRIMARY KEY, made INTEGER NOT NULL, web TEXT NOT NULL, phone TEXT, phone_key TEXT, closed INTEGER NOT NULL DEFAULT 0)', 'CREATE TABLE IF NOT EXISTS pair_mail (pair TEXT NOT NULL, side TEXT NOT NULL, n INTEGER NOT NULL, box TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (pair, side, n))'];
const fingerprint = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
type Row = { id: string; made: number; web: string; phone: string | null; key: string | null; closed: boolean };
const HEAD = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

export function createPairs({ open, now = Date.now, later = (ms: number) => new Promise<void>(done => setTimeout(done, ms)) }: { open: () => Sql | Promise<Sql>; now?: () => number; later?: (ms: number) => Promise<void> }) {
  let ready: Sql | undefined; const sql = async () => { if (ready) return ready; const db = await open(); for (const t of TABLES) await db.run(t, []); return ready = db; };
  async function load(id: unknown): Promise<Row> {
    if (typeof id !== 'string' || !PAIR_ID.test(id)) throw new HttpError(404, 'This code is not complete. Show a new one.');
    const r = await (await sql()).first('SELECT made, web, phone, phone_key, closed FROM pairs WHERE id = ?', [id]); if (!r || now() - Number(r.made) > PAIR_MS) throw new HttpError(404, 'This connection has ended. Scan a new code.');
    return { id, made: Number(r.made), web: String(r.web), phone: r.phone === null ? null : String(r.phone), key: r.phone_key === null ? null : String(r.phone_key), closed: !!r.closed };
  }
  const sideOf = (row: Row, me: string): Side => { if (me === row.web) return 'web'; if (me === row.phone) return 'phone'; throw new HttpError(403, 'This connection belongs to somebody else.'); };
  const boxOf = (v: unknown): string => { if (typeof v !== 'string' || !v.length || v.length > MAX_BOX || !/^[A-Za-z0-9_-]+$/.test(v)) throw new HttpError(400, 'This page is out of date. Reload it.'); return v; };

  async function write(body: Record<string, unknown>, me: string): Promise<object> {
    const db = await sql(), at = now();
    if (body.do === 'open') {
      if (typeof body.id !== 'string' || !PAIR_ID.test(body.id)) throw new HttpError(400, 'This page is out of date. Reload it.');
      await db.run('DELETE FROM pair_mail WHERE at < ?', [at - PAIR_MS]); await db.run('DELETE FROM pairs WHERE made < ?', [at - PAIR_MS]);
      await db.run('INSERT INTO pairs (id, made, web) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', [body.id, at, me]); if (sideOf(await load(body.id), me) !== 'web') throw new HttpError(409, 'Show a new code.'); return { ok: true };
    }
    const row = await load(body.id); if (row.closed) throw new HttpError(410, 'This connection has ended. Scan a new code.');
    if (body.do === 'join') {
      if (typeof body.key !== 'string' || !KEY.test(body.key)) throw new HttpError(400, 'This app is out of date.'); const box = boxOf(body.box);
      if (row.phone !== me) { if (at - row.made > SCAN_MS && !row.phone) throw new HttpError(410, 'This code is too old. Show a new one on the website.'); if (await db.run('UPDATE pairs SET phone = ?, phone_key = ? WHERE id = ? AND phone IS NULL AND web <> ?', [me, body.key, row.id, me]) !== 1) throw new HttpError(409, 'This code was already used. Show a new one on the website.'); }
      await db.run("INSERT INTO pair_mail (pair, side, n, box, at) VALUES (?, 'phone', 1, ?, ?) ON CONFLICT DO NOTHING", [row.id, box, at]); return { ok: true };
    }
    const side = sideOf(row, me);
    if (body.do === 'close') { await db.run('UPDATE pairs SET closed = 1 WHERE id = ?', [row.id]); return { ok: true }; }
    if (body.do === 'post') {
      const n = Number(body.n), box = boxOf(body.box); if (!Number.isInteger(n) || n < 1 || n > MAX_MAILS) throw new HttpError(429, 'This connection is worn out. Scan a new code.');
      // The box has to be the next one. Sending the same one again after a lost answer changes nothing.
      await db.run('INSERT INTO pair_mail (pair, side, n, box, at) SELECT ?, ?, ?, ?, ? FROM (SELECT COUNT(*) AS c FROM pair_mail WHERE pair = ? AND side = ?) WHERE c = ? ON CONFLICT DO NOTHING', [row.id, side, n, box, at, row.id, side, n - 1]);
      const kept = await db.first('SELECT box FROM pair_mail WHERE pair = ? AND side = ? AND n = ?', [row.id, side, n]); if (kept?.box !== box) throw new HttpError(409, 'The connection lost its place. Scan a new code.'); return { ok: true };
    }
    throw new HttpError(400, 'This page is out of date. Reload it.');
  }
  /** Waits for the next box from the other side. `wait` is off when a page only wants to look. */
  async function read(q: URLSearchParams, me: string): Promise<object> {
    const id = q.get('id'), after = Number(q.get('after') ?? 0), until = now() + (q.get('wait') === '1' ? HOLD_MS : 0); if (!Number.isInteger(after) || after < 0 || after > MAX_MAILS) throw new HttpError(400, 'This page is out of date. Reload it.');
    for (;;) {
      const row = await load(id), other: Side = sideOf(row, me) === 'web' ? 'phone' : 'web', mail = await (await sql()).first('SELECT box FROM pair_mail WHERE pair = ? AND side = ? AND n = ?', [row.id, other, after + 1]);
      if (mail || row.closed || now() >= until) return { mail: mail ? { n: after + 1, box: String(mail.box) } : null, key: other === 'phone' ? row.key : null, closed: row.closed };
      await later(LOOK_MS);
    }
  }
  return async function api(request: Request): Promise<Response | null> {
    const url = new URL(request.url); if (url.pathname !== PAIR_API) return null;
    try {
      const key = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get('authorization') ?? '')?.[1]; if (!key) throw new HttpError(401, 'This page is out of date. Reload it.'); const me = await fingerprint(key);
      if (request.method === 'GET') return Response.json(await read(url.searchParams, me), { headers: HEAD });
      if (request.method !== 'POST') throw new HttpError(405, 'Not possible.');
      const sent = await request.text(); if (sent.length > MAX_BOX + 1000) throw new HttpError(413, 'Too large.'); let body: unknown; try { body = JSON.parse(sent); } catch { body = null; } if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'This page is out of date. Reload it.');
      return Response.json(await write(body as Record<string, unknown>, me), { headers: HEAD });
    } catch (error) { return Response.json({ error: error instanceof HttpError ? error.message : 'The connection is not working right now. Try again in a moment.' }, { status: error instanceof HttpError ? error.status : 503, headers: HEAD }); }
  };
}
