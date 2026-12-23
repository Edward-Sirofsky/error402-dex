// Private battles: one person makes a battle, sends its link, and it starts when every seat is taken. The server deals.
// No accounts, no names to fill in and no money: a player is a random key that only their browser holds.
import type { Sql } from '../../agent-wallet/src/store.js';
import type { Pack, Pull } from '../../packs/src/types.js';
import { botSeed, BATTLE_ID, BOTS, commit, deal, face, MAX_ROUNDS, MAX_SEATS, MIN_SEATS, NAMES, newSeed, SEED, toDeck, type Battle, type BattlePack, type Deal, type Decks } from './engine.js';

export const BATTLE_API = '/api/battles';
/** How long a battle waits for its players, how soon it starts once the last one sits down (three, two, one, and a moment for
 *  everyone to hear of it), and how long it is kept. */
export const WAIT_MS = 30 * 60_000, LEAD_MS = 3_800, KEEP_MS = 7 * 86_400_000;
type Seat = { name: string; bot: boolean; seed: string; key: string };
type Doc = { v: 1; id: string; made: number; closed: boolean; size: number; rounds: BattlePack[]; decks: Decks; secret: string; promise: string; seats: Seat[]; startsAt: number; deal?: Deal; next?: string };
type Answer = { battle: Battle; key?: string };
class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }

const TABLE = 'CREATE TABLE IF NOT EXISTS battles (id TEXT PRIMARY KEY, version INTEGER NOT NULL, doc TEXT NOT NULL, made INTEGER NOT NULL)';
const token = (bytes: number) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fingerprint = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
const KEY = /^[A-Za-z0-9_-]{43}$/;

export function createBattles({ open, packs, now = Date.now }: { open: () => Sql | Promise<Sql>; packs: (request: Request) => Promise<Response | null>; now?: () => number }) {
  let ready: Sql | undefined;
  const sql = async () => { if (ready) return ready; const db = await open(); await db.run(TABLE, []); return ready = db; };
  const load = async (id: string) => {
    if (!BATTLE_ID.test(id)) throw new HttpError(404, 'This battle link is not complete.');
    const row = await (await sql()).first('SELECT doc, version FROM battles WHERE id = ?', [id]);
    if (!row) throw new HttpError(404, 'This battle does not exist any more.');
    return { doc: JSON.parse(String(row.doc)) as Doc, version: Number(row.version) };
  };
  const save = async (doc: Doc, version: number) => await (await sql()).run('UPDATE battles SET doc = ?, version = version + 1 WHERE id = ? AND version = ?', [JSON.stringify(doc), doc.id, version]) === 1;
  /** Two people may take the last seat in the same moment. Whoever saves second starts again from what is there now. */
  async function change(id: string, work: (doc: Doc) => void | Promise<void>): Promise<Doc> {
    for (let attempt = 0; attempt < 8; attempt++) { const { doc, version } = await load(id); await work(doc); if (await save(doc, version)) return doc; }
    throw new HttpError(503, 'This battle is busy. Try again in a moment.');
  }
  const stateOf = (d: Doc): Battle['state'] => d.deal ? 'dealt' : d.closed || now() > d.made + WAIT_MS ? 'closed' : 'waiting';
  function view(d: Doc, me: string): Battle {
    return { id: d.id, state: stateOf(d), size: d.size, rounds: d.rounds, promise: d.promise, closesAt: d.made + WAIT_MS, startsAt: d.startsAt, now: now(),
      seats: d.seats.map((s, i) => ({ name: s.name, bot: s.bot, host: i === 0, you: !!me && s.key === me })), ...(d.next ? { next: d.next } : {}),
      // The secret stays secret until the cards are dealt. After that everybody may check them.
      ...(d.deal ? { deal: d.deal, secret: d.secret, seeds: d.seats.map(s => s.seed) } : {}) };
  }
  const waiting = (d: Doc) => { const state = stateOf(d); if (state === 'closed') throw new HttpError(410, 'This battle was closed. Make a new one.'); if (state === 'dealt') throw new HttpError(409, 'This battle has already started.'); };
  const start = async (d: Doc) => { if (d.seats.length < d.size) return; d.deal = await deal(d.secret, d.seats.map(s => s.seed), d.rounds, d.decks); d.startsAt = now() + LEAD_MS; };
  /** Fills the free seats, or only as many as asked for. */
  const addBots = async (d: Doc, most: number = BOTS.length) => { for (const name of BOTS.slice(0, most)) if (d.seats.length < d.size && !d.seats.some(s => s.bot && s.name === name)) d.seats.push({ name, bot: true, seed: await botSeed(d.secret, d.seats.length), key: '' }); };
  const freeName = (seats: Seat[]) => { const free = NAMES.filter(n => !seats.some(s => s.name === n)); return free[crypto.getRandomValues(new Uint32Array(1))[0]! % free.length]!; };
  /** Takes a free seat. `name`: what this player was called in the battle before, if there was one. */
  async function sit(id: string, me: string, mine: string, name?: string): Promise<Answer> {
    const key = token(32), hash = await fingerprint(key);
    const doc = await change(id, async d => {
      waiting(d); if (me && d.seats.some(s => s.key === me)) throw new HttpError(409, 'You are already in this battle.');
      if (d.seats.length >= d.size) throw new HttpError(409, 'Every seat is taken.');
      d.seats.push({ name: name && !d.seats.some(s => s.name === name) ? name : freeName(d.seats), bot: false, seed: mine, key: hash }); await start(d);
    });
    return { battle: view(doc, hash), key };
  }
  const seed = (value: unknown) => { if (typeof value !== 'string' || !SEED.test(value)) throw new HttpError(400, 'This page is out of date. Reload it.'); return value; };

  async function read<T>(path: string): Promise<T> {
    const response = await packs(new Request(`http://packs.local/api/packs/${path}`)), body = await response?.json().catch(() => null) as { data?: T } | null;
    if (!response?.ok || !body?.data) throw new HttpError(502, 'The pack data did not load. Try again in a moment.');
    return body.data;
  }
  async function make(name: string | undefined, codes: string[], size: number, mine: string, bots: boolean): Promise<{ doc: Doc; key: string }> {
    const list = await read<Pack[]>('list');
    const rounds = codes.map(code => { const pack = list.find(p => p.code === code && p.open); if (!pack) throw new HttpError(409, 'One of these packs is not open right now. Choose another.'); return face(pack); });
    const decks: Decks = {};
    for (const code of new Set(codes)) { decks[code] = toDeck(await read<Pull[]>(`pulls?pack=${code}`)); if (decks[code].length < size * codes.filter(c => c === code).length) throw new HttpError(409, 'There are not enough recent pulls of one of these packs. Choose fewer rounds.'); }
    const secret = newSeed(), key = token(32);
    const doc: Doc = { v: 1, id: token(12), made: now(), closed: false, size, rounds, decks, secret, promise: await commit(secret, rounds, decks), seats: [{ name: name ?? freeName([]), bot: false, seed: mine, key: await fingerprint(key) }], startsAt: 0 };
    if (bots) { await addBots(doc); await start(doc); }
    const db = await sql(); await db.run('DELETE FROM battles WHERE made < ?', [now() - KEEP_MS]);
    await db.run('INSERT INTO battles (id, version, doc, made) VALUES (?, 1, ?, ?)', [doc.id, JSON.stringify(doc), doc.made]);
    return { doc, key };
  }

  async function act(body: Record<string, unknown>, me: string): Promise<Answer> {
    const id = String(body.id ?? '');
    switch (body.do) {
      case 'make': {
        const codes = Array.isArray(body.rounds) ? body.rounds.map(String) : [], size = Number(body.size);
        if (!codes.length || codes.length > MAX_ROUNDS) throw new HttpError(400, `Choose 1 to ${MAX_ROUNDS} rounds.`);
        if (!Number.isInteger(size) || size < MIN_SEATS || size > MAX_SEATS) throw new HttpError(400, `Choose ${MIN_SEATS} to ${MAX_SEATS} players.`);
        const { doc, key } = await make(undefined, codes, size, seed(body.seed), false);
        return { battle: view(doc, await fingerprint(key)), key };
      }
      case 'join': return sit(id, me, seed(body.seed));
      case 'bots': { const doc = await change(id, async d => { waiting(d); if (!me || d.seats[0]!.key !== me) throw new HttpError(403, 'Only the person who made this battle can add bots.'); await addBots(d); await start(d); }); return { battle: view(doc, me) }; }
      case 'leave': { const doc = await change(id, d => { waiting(d); const at = d.seats.findIndex(s => me && s.key === me); if (at === 0) d.closed = true; else if (at > 0) d.seats.splice(at, 1); }); return { battle: view(doc, me) }; }
      case 'rematch': {
        const { doc: old } = await load(id), seat = old.seats.find(s => me && s.key === me);
        if (!old.deal || !seat) throw new HttpError(403, 'Only players of a finished battle can ask for a rematch.');
        // Somebody else may have asked already: then this player sits down there instead of waiting in a second one.
        if (old.next) { const next = await load(old.next).catch(() => null); if (next && stateOf(next.doc) === 'waiting') return sit(old.next, me, seed(body.seed), seat.name); }
        const { doc, key } = await make(seat.name, old.rounds.map(r => r.code), old.size, seed(body.seed), false); let theirs: string | undefined;
        const bots = old.seats.filter(s => s.bot).length; if (bots) await change(doc.id, async d => { await addBots(d, bots); await start(d); });
        await change(id, async d => { theirs = undefined; if (d.next && d.next !== old.next) { theirs = d.next; return; } d.next = doc.id; });
        if (theirs) { await (await sql()).run('DELETE FROM battles WHERE id = ?', [doc.id]); return sit(theirs, me, seed(body.seed), seat.name); }
        return { battle: view((await load(doc.id)).doc, await fingerprint(key)), key };
      }
      default: throw new HttpError(400, 'Unknown request.');
    }
  }

  const json = (body: unknown, code = 200) => Response.json(body, { status: code, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  /** Returns null for addresses that are not part of this service. */
  return async function api(request: Request): Promise<Response | null> {
    const url = new URL(request.url); if (url.pathname !== BATTLE_API) return null;
    try {
      const from = request.headers.get('origin'); if (from && from !== url.origin) throw new HttpError(403, 'Not allowed from another website.');
      const key = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '', me = KEY.test(key) ? await fingerprint(key) : '';
      if (request.method === 'GET') {
        const { doc } = await load(url.searchParams.get('id') ?? '');
        if (url.searchParams.has('decks')) { if (!doc.deal) throw new HttpError(409, 'The cards are shown once the battle has been dealt.'); return json({ decks: doc.decks }); }
        return json({ battle: view(doc, me) });
      }
      if (request.method !== 'POST') throw new HttpError(405, 'Not supported.');
      const text = await request.text(); if (text.length > 2000) throw new HttpError(413, 'Too large.');
      let body: Record<string, unknown>; try { body = JSON.parse(text) as Record<string, unknown>; } catch { throw new HttpError(400, 'Not readable.'); }
      if (!body || typeof body !== 'object') throw new HttpError(400, 'Not readable.');
      return json(await act(body, me));
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      return json({ error: 'Something went wrong. Try again in a moment.' }, 500);
    }
  };
}
