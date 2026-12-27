// The rooms of Rumble. Somebody makes a room and sends its link. In an open room whoever opens it is in, in a private one
// the host lets them in. The host can also take somebody out again. The server deals, keeps the time
// and passes the chat along. No accounts, no names to fill in and no money: a person is a random key that only their browser holds.
import type { Sql } from '../../agent-wallet/src/store.js';
import { face, newSeed, SEED, type BattleCard, type BattlePack } from '../../battles/src/engine.js';
import type { Pack, Pull } from '../../packs/src/types.js';
import { botNumber, cardsOf, EARLY_MS, LEAD_MS, MAX_PLAYERS, MIN_PLAYERS, placeOf, play, roomFor, ROOM_API, ROOM_ID, ROUND_MS, seal, toPile, type Door, type Message, type Player, type Proof, type Room, type Round } from './rules.js';
import { clean } from './words.js';

/** How long a room waits for its host, and when everything about it, the chat included, is deleted. */
export const WAIT_MS = 3 * 3_600_000, KEEP_MS = 86_400_000;
/** One message per person in this time. */
export const PAUSE_MS = 1_500;
/** People in one room, watching included. Messages a page gets when it arrives. */
export const MAX_PEOPLE = 600, LATEST = 60;
/** Everybody in a room asks for the same thing, so an answer is used again for this long instead of asking the database each time. */
const FRESH_MS = 600;

type Doc = { v: 1; id: string; game: number; made: number; closed: boolean; private?: true; pack: BattlePack; most: number; secret: string; promise: string; startsAt: number; players?: (Player & { bot: boolean })[]; rounds?: Round[] };
type Person = { n: number; plays: boolean; bot: boolean; key: string; muted: boolean; door: Door };
/** As they are written down: the place in this list. */
const DOORS: readonly Door[] = ['watches', 'in', 'asks', 'out'], IN = 1, ASKS = 2, OUT = 3;
type Line = Message & { hidden: boolean };
type State = { doc: Doc; version: number; started: boolean; people: Person[]; chat: Line[] };
const NOT_IN = 'You are not in this game. You can still watch.';
class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }

const TABLES = [
  'CREATE TABLE IF NOT EXISTS rumble_rooms (id TEXT PRIMARY KEY, version INTEGER NOT NULL, started INTEGER NOT NULL, doc TEXT NOT NULL, deck TEXT NOT NULL, made INTEGER NOT NULL)',
  // A row per person, so that a whole room can sit down in the same second.
  'CREATE TABLE IF NOT EXISTS rumble_people (room TEXT NOT NULL, n INTEGER NOT NULL, bot INTEGER NOT NULL, plays INTEGER NOT NULL, seed TEXT NOT NULL, key TEXT NOT NULL, said INTEGER NOT NULL, muted INTEGER NOT NULL, PRIMARY KEY (room, n))',
  'CREATE TABLE IF NOT EXISTS rumble_chat (room TEXT NOT NULL, n INTEGER NOT NULL, who INTEGER NOT NULL, text TEXT NOT NULL, hidden INTEGER NOT NULL, PRIMARY KEY (room, n))',
];
// Came later than the table, which already exists on the live site. People from before are in, as every room was open.
const DOOR = `ALTER TABLE rumble_people ADD COLUMN door INTEGER NOT NULL DEFAULT ${IN}`;
const token = (bytes: number) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fingerprint = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
const KEY = /^[A-Za-z0-9_-]{43}$/;
const parse = <T>(value: unknown) => JSON.parse(String(value ?? '[]')) as T;

export function createRooms({ open, packs, now = Date.now }: { open: () => Sql | Promise<Sql>; packs: (request: Request) => Promise<Response | null>; now?: () => number }) {
  let ready: Promise<Sql> | undefined;
  const sql = () => ready ??= (async () => { const db = await open(); for (const table of TABLES) await db.run(table, []); await db.run(DOOR, []).catch(error => { if (!/duplicate column/i.test(String(error))) throw error; }); return db; })().catch(error => { ready = undefined; throw error; });
  const kept = new Map<string, { at: number; state: Promise<State> }>();

  async function load(id: string): Promise<State> {
    if (!ROOM_ID.test(id)) throw new HttpError(404, 'This room link is not complete.');
    const row = await (await sql()).first(`SELECT doc, version, started,
      (SELECT json_group_array(json_array(n, plays, bot, key, muted, door)) FROM (SELECT * FROM rumble_people WHERE room = r.id ORDER BY n)) AS people,
      (SELECT json_group_array(json_array(n, who, text, hidden)) FROM (SELECT * FROM rumble_chat WHERE room = r.id ORDER BY n DESC LIMIT ${LATEST})) AS chat
      FROM rumble_rooms r WHERE id = ?`, [id]);
    if (!row) throw new HttpError(404, 'This room does not exist any more.');
    return { doc: parse<Doc>(row.doc), version: Number(row.version), started: Number(row.started) > 0,
      people: parse<[number, number, number, string, number, number][]>(row.people).map(([n, plays, bot, key, muted, door]) => ({ n, plays: !!plays, bot: !!bot, key, muted: !!muted, door: DOORS[door] ?? 'watches' })),
      chat: parse<[number, number, string, number][]>(row.chat).map(([n, who, text, hidden]) => ({ n, who, text, hidden: !!hidden })).sort((a, b) => a.n - b.n) };
  }
  /** What everybody sees, at most `FRESH_MS` old. */
  function shared(id: string): Promise<State> {
    const old = kept.get(id); if (old && now() - old.at < FRESH_MS) return old.state;
    if (kept.size > 200) kept.clear(); const state = load(id); kept.set(id, { at: now(), state }); state.catch(() => kept.delete(id)); return state;
  }
  const after = (id: string) => { kept.delete(id); return shared(id); };

  const endOf = (d: Doc) => d.startsAt + (d.rounds?.length ?? 0) * ROUND_MS;
  const stateOf = ({ doc: d, started }: State): Room['state'] => d.closed ? 'closed' : d.rounds ? now() >= endOf(d) ? 'over' : 'running' : started ? 'starting' : now() > d.made + WAIT_MS ? 'closed' : 'waiting';
  function view(s: State, me: string, since: { game: number; rounds: number; chat: number } = { game: 0, rounds: 0, chat: 0 }) {
    const { doc: d, people, chat } = s, state = stateOf(s), mine = me ? people.find(p => p.key === me) : undefined, seated = d.players ? d.players : people.filter(p => p.plays), asks = people.filter(p => p.door === 'asks').map(p => p.n);
    // A round is handed out shortly before it starts, never earlier.
    const out = (d.rounds ?? []).filter((_, i) => now() >= d.startsAt + i * ROUND_MS - EARLY_MS), from = since.game === d.game ? Math.min(since.rounds, out.length) : 0;
    const room: Room = { id: d.id, game: d.game, pack: d.pack, most: d.most, promise: d.promise, state, players: seated.map(p => p.n), bots: seated.filter(p => p.bot).map(p => p.n), watching: people.filter(p => !p.bot).length - seated.filter(p => !p.bot).length - (d.players ? 0 : asks.length),
      private: !!d.private, asks: mine?.n === 1 ? asks : [], me: mine ? { n: mine.n, plays: seated.some(p => p.n === mine.n), muted: mine.muted, door: mine.door } : null, startsAt: d.startsAt, now: now(), closesAt: d.made + WAIT_MS, length: d.rounds?.length ?? 0, from, rounds: out.slice(from),
      every: people.length > 200 ? 5000 : people.length > 80 ? 3000 : people.length > 20 ? 2000 : 1300 };
    return { room, chat: chat.filter(m => m.n > since.chat && !m.hidden).map(({ n, who, text }): Message => ({ n, who, text })), gone: chat.filter(m => m.hidden).map(m => m.n) };
  }

  const seed = (value: unknown) => { if (typeof value !== 'string' || !SEED.test(value)) throw new HttpError(400, 'This page is out of date. Reload it.'); return value; };
  async function read<T>(path: string): Promise<T> {
    const response = await packs(new Request(`http://packs.local/api/packs/${path}`)), body = await response?.json().catch(() => null) as { data?: T } | null;
    if (!response?.ok || !body?.data) throw new HttpError(502, 'The pack data did not load. Try again in a moment.');
    return body.data;
  }
  /** A freshly sealed deck of one pack. */
  async function deck(code: string): Promise<{ pack: BattlePack; cards: BattleCard[]; most: number; secret: string; promise: string }> {
    const found = (await read<Pack[]>('list')).find(p => p.code === code && p.open); if (!found) throw new HttpError(409, 'This pack is not open right now. Choose another.');
    const cards = toPile(await read<Pull[]>(`pulls?pack=${encodeURIComponent(code)}`)), most = Math.min(MAX_PLAYERS, roomFor(cards.length));
    if (most < MIN_PLAYERS) throw new HttpError(409, 'There are not enough recent pulls of this pack. Choose another.');
    const secret = newSeed(), pack = face(found); return { pack, cards, most, secret, promise: await seal(secret, pack, cards) };
  }
  /** Sits down if there is room and nothing has started, and watches otherwise. All in one step, so two people never get the same number. */
  async function add(room: string, number: string, key: string, plays: boolean, most: number, door = IN): Promise<boolean> {
    const db = await sql();
    return await db.run(`INSERT INTO rumble_people (room, n, bot, plays, seed, key, said, muted, door)
      SELECT ?, COALESCE(MAX(n), 0) + 1, 0, CASE WHEN ? = 1 AND COALESCE(SUM(plays), 0) < ? AND (SELECT started FROM rumble_rooms WHERE id = ?) = 0 THEN 1 ELSE 0 END, ?, ?, 0, 0, ?
      FROM rumble_people WHERE room = ? HAVING COUNT(*) < ?`, [room, +(plays && door === IN), most, room, number, key, door, room, MAX_PEOPLE]) === 1;
  }
  /** Bots up to this many players, in one go: Cloudflare allows a request only so many questions to the database. */
  const fill = async (room: string, to: number) => (await sql()).run(`INSERT INTO rumble_people (room, n, bot, plays, seed, key, said, muted, door)
    WITH RECURSIVE seat(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM seat WHERE i < ${MAX_PLAYERS})
    SELECT ?, (SELECT COALESCE(MAX(n), 0) FROM rumble_people WHERE room = ?) + i, 1, 1, '', '', 0, 0, ${IN} FROM seat
    WHERE i <= ? - (SELECT COUNT(*) FROM rumble_people WHERE room = ? AND plays = 1) AND (SELECT started FROM rumble_rooms WHERE id = ?) = 0`, [room, room, to, room, room]);
  const host = (s: State, me: string) => { const p = s.people.find(x => me && x.key === me); if (p?.n !== 1) throw new HttpError(403, 'Only the person who made this room can do that.'); return p; };
  const waiting = (s: State) => { const state = stateOf(s); if (state === 'closed') throw new HttpError(410, 'This room is closed. Make a new one.'); if (state !== 'waiting') throw new HttpError(409, 'This room has already started.'); };
  const saveDoc = async (doc: Doc, version: number, started: number, cards?: BattleCard[]) => await (await sql()).run(`UPDATE rumble_rooms SET doc = ?, started = ?, version = version + 1${cards ? ', deck = ?' : ''} WHERE id = ? AND version = ?`, [JSON.stringify(doc), started, ...(cards ? [JSON.stringify(cards)] : []), doc.id, version]) === 1;

  async function act(body: Record<string, unknown>, me: string): Promise<object> {
    const id = String(body.id ?? ''), db = await sql();
    switch (body.do) {
      case 'make': {
        const number = seed(body.seed), made = await deck(String(body.pack ?? '')), key = token(32), mine = await fingerprint(key);
        const doc: Doc = { v: 1, id: token(9), game: 1, made: now(), closed: false, ...(body.private === true ? { private: true } : {}), pack: made.pack, most: made.most, secret: made.secret, promise: made.promise, startsAt: 0 };
        const old = [now() - KEEP_MS]; for (const table of ['rumble_people', 'rumble_chat']) await db.run(`DELETE FROM ${table} WHERE room IN (SELECT id FROM rumble_rooms WHERE made < ?)`, old); await db.run('DELETE FROM rumble_rooms WHERE made < ?', old);
        await db.run('INSERT INTO rumble_rooms (id, version, started, doc, deck, made) VALUES (?, 1, 0, ?, ?, ?)', [doc.id, JSON.stringify(doc), JSON.stringify(made.cards), doc.made]);
        await add(doc.id, number, mine, body.plays !== false, made.most); return { ...view(await after(doc.id), mine), key };
      }
      case 'join': {
        const number = seed(body.seed), s = await load(id); if (stateOf(s) === 'closed') throw new HttpError(410, 'This room is closed. Ask for a new link.');
        if (s.people.some(p => me && p.key === me)) return view(s, me);
        const key = token(32), mine = await fingerprint(key); if (!await add(id, number, mine, true, s.doc.most, s.doc.private ? ASKS : IN)) throw new HttpError(409, 'This room is full.');
        return { ...view(await after(id), mine), key };
      }
      // Changing between playing and watching. After a game everybody who is still here sits down again with a new number.
      case 'play': case 'watch': {
        const s = await load(id), who = s.people.find(p => me && p.key === me); waiting(s); if (!who) throw new HttpError(403, 'Open the room link again.');
        if (body.do === 'watch') await db.run(`UPDATE rumble_people SET plays = 0, door = CASE door WHEN ${ASKS} THEN 0 ELSE door END WHERE room = ? AND key = ? AND (SELECT started FROM rumble_rooms WHERE id = ?) = 0`, [id, me, id]);
        else if (who.door === 'out') throw new HttpError(403, NOT_IN);
        // Whoever is not in yet asks, and brings the number along, so they sit down the moment the host lets them in.
        else if (who.door !== 'in' && await db.run(`UPDATE rumble_people SET door = ${ASKS}, seed = ? WHERE room = ? AND key = ? AND door IN (0, ${ASKS})`, [seed(body.seed), id, me]) === 1) { /* at the door */ }
        else if (await db.run(`UPDATE rumble_people SET plays = 1, seed = ? WHERE room = ? AND key = ? AND door = ${IN} AND (SELECT started FROM rumble_rooms WHERE id = ?) = 0 AND (plays = 1 OR (SELECT COUNT(*) FROM rumble_people WHERE room = ? AND plays = 1) < ?)`, [seed(body.seed), id, me, id, id, s.doc.most]) !== 1) throw new HttpError(409, 'Every seat is taken. You can watch.');
        return view(await after(id), me);
      }
      // The door of a private room. During a game it is about the next one. `who` is a number, or 'all' for as many as fit.
      case 'let': {
        const s = await load(id); host(s, me); const open = stateOf(s) === 'waiting', free = open ? s.doc.most - s.people.filter(p => p.plays).length : MAX_PEOPLE;
        const asks = s.people.filter(p => p.door === 'asks' && (body.who === 'all' || p.n === Number(body.who))).map(p => p.n); if (asks.length && free < 1) throw new HttpError(409, 'Every seat is taken.');
        // Somebody whose page has not brought a number for this game yet sits down by themselves a moment later.
        if (asks.length) await db.run(`UPDATE rumble_people SET door = ${IN}, plays = CASE WHEN seed <> '' AND (SELECT started FROM rumble_rooms WHERE id = ?) = 0 AND ? = 1 THEN 1 ELSE 0 END WHERE room = ? AND door = ${ASKS} AND n IN (SELECT value FROM json_each(?))`, [id, +open, id, JSON.stringify(asks.slice(0, free))]);
        return view(await after(id), me);
      }
      // Takes somebody out: they can watch, but not play, ask or chat. In a running game they keep their place and their cards, as those are theirs, and are out from the next one on.
      case 'remove': {
        const s = await load(id), n = Number(body.who) || 0, who = s.people.find(p => p.n === n); host(s, me); if (n === 1) throw new HttpError(400, 'You cannot remove yourself.');
        if (who?.bot) { waiting(s); await db.run('DELETE FROM rumble_people WHERE room = ? AND n = ? AND bot = 1 AND (SELECT started FROM rumble_rooms WHERE id = ?) = 0', [id, n, id]); }
        // Sent away at the door is not the same as thrown out: they have done nothing yet, so they may still chat.
        else if (who?.door === 'asks') await db.run(`UPDATE rumble_people SET door = ${OUT} WHERE room = ? AND n = ?`, [id, n]);
        else if (who) { await db.run(`UPDATE rumble_people SET door = ${OUT}, muted = 1, plays = CASE (SELECT started FROM rumble_rooms WHERE id = ?) WHEN 0 THEN 0 ELSE plays END WHERE room = ? AND n = ?`, [id, id, n]); await db.run('UPDATE rumble_chat SET hidden = 1 WHERE room = ? AND who = ?', [id, n]); }
        return view(await after(id), me);
      }
      case 'bots': {
        const s = await load(id); host(s, me); waiting(s); await fill(id, Math.min(s.doc.most, Number(body.to) || 0));
        return view(await after(id), me);
      }
      case 'start': {
        const s = await load(id); host(s, me); waiting(s); if (s.people.filter(p => p.plays).length < MIN_PLAYERS) throw new HttpError(409, 'It takes at least two. Send the link, or fill the room with bots.');
        // From here on nobody can sit down or stand up, so the players that are read next are final.
        if (await db.run('UPDATE rumble_rooms SET started = ? WHERE id = ? AND started = 0', [now(), id]) !== 1) throw new HttpError(409, 'This room has already started.');
        try {
          const row = await db.first('SELECT doc, version, deck, (SELECT json_group_array(json_array(n, bot, seed)) FROM (SELECT n, bot, seed FROM rumble_people WHERE room = r.id AND plays = 1 ORDER BY n)) AS people FROM rumble_rooms r WHERE id = ?', [id]);
          const doc = parse<Doc>(row!.doc), players = await Promise.all(parse<[number, number, string][]>(row!.people).map(async ([n, bot, number]) => ({ n, bot: !!bot, seed: bot ? await botNumber(doc.secret, n) : number })));
          doc.rounds = await play(doc.secret, players, parse<BattleCard[]>(row!.deck)); doc.players = players; doc.startsAt = now() + LEAD_MS;
          if (!await saveDoc(doc, Number(row!.version), now())) throw new HttpError(503, 'This room is busy. Try again in a moment.');
        } catch (error) { await db.run('UPDATE rumble_rooms SET started = 0 WHERE id = ?', [id]); throw error; }
        return view(await after(id), me);
      }
      case 'again': {
        const s = await load(id); host(s, me); if (stateOf(s) !== 'over') throw new HttpError(409, 'This game is still going.');
        const made = await deck(typeof body.pack === 'string' ? body.pack : s.doc.pack.code), doc: Doc = { v: 1, id, game: s.doc.game + 1, made: now(), closed: false, ...(s.doc.private ? { private: true } : {}), pack: made.pack, most: made.most, secret: made.secret, promise: made.promise, startsAt: 0 };
        // Everybody has to add a new number, as the new secret was made after the old ones were known. Their page does that by itself.
        await db.run('DELETE FROM rumble_people WHERE room = ? AND bot = 1', [id]); await db.run("UPDATE rumble_people SET plays = 0, seed = '' WHERE room = ?", [id]);
        if (!await saveDoc(doc, s.version, 0, made.cards)) throw new HttpError(409, 'The next game is already being set up.');
        await db.run('UPDATE rumble_rooms SET made = ? WHERE id = ?', [doc.made, id]);
        return view(await after(id), me);
      }
      case 'close': { const s = await load(id); host(s, me); if (!await saveDoc({ ...s.doc, closed: true }, s.version, now())) throw new HttpError(503, 'This room is busy. Try again in a moment.'); return view(await after(id), me); }
      case 'say': {
        const s = await shared(id), who = s.people.find(p => me && p.key === me) ?? (await after(id)).people.find(p => me && p.key === me);
        if (!who) throw new HttpError(403, 'Open the room link again to chat.'); if (stateOf(s) === 'closed') throw new HttpError(410, 'This room is closed.');
        const said = clean(typeof body.text === 'string' ? body.text.slice(0, 600) : ''); if (said.text === undefined) throw new HttpError(422, said.why);
        if (await db.run('UPDATE rumble_people SET said = ? WHERE room = ? AND n = ? AND muted = 0 AND said <= ?', [now(), id, who.n, now() - PAUSE_MS]) !== 1) throw (await load(id)).people.find(p => p.n === who.n)?.muted ? new HttpError(403, 'The host has muted you.') : new HttpError(429, 'One message at a time. Wait a second.');
        await db.run('INSERT INTO rumble_chat (room, n, who, text, hidden) SELECT ?, COALESCE(MAX(n), 0) + 1, ?, ?, 0 FROM rumble_chat WHERE room = ?', [id, who.n, said.text, id]);
        return view(await after(id), me);
      }
      case 'hide': { host(await load(id), me); await db.run('UPDATE rumble_chat SET hidden = 1 WHERE room = ? AND n = ?', [id, Number(body.n) || 0]); return view(await after(id), me); }
      case 'mute': {
        const n = Number(body.who) || 0; host(await load(id), me); if (n === 1) throw new HttpError(400, 'You cannot mute yourself.');
        await db.run('UPDATE rumble_people SET muted = 1 WHERE room = ? AND n = ?', [id, n]); await db.run('UPDATE rumble_chat SET hidden = 1 WHERE room = ? AND who = ?', [id, n]); return view(await after(id), me);
      }
      default: throw new HttpError(400, 'Unknown request.');
    }
  }

  const json = (body: unknown, code = 200) => Response.json(body, { status: code, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  /** Returns null for addresses that are not part of this service. */
  const api = async function api(request: Request): Promise<Response | null> {
    const url = new URL(request.url); if (url.pathname !== ROOM_API) return null;
    try {
      const from = request.headers.get('origin'); if (from && from !== url.origin) throw new HttpError(403, 'Not allowed from another website.');
      const key = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '', me = KEY.test(key) ? await fingerprint(key) : '', ask = (name: string) => Math.max(0, Number(url.searchParams.get(name)) || 0);
      if (request.method === 'GET') {
        const id = url.searchParams.get('id') ?? '';
        if (url.searchParams.has('proof')) {
          const s = await load(id); if (stateOf(s) !== 'over') throw new HttpError(409, 'The deck is shown once the game is over.');
          const row = await (await sql()).first('SELECT deck FROM rumble_rooms WHERE id = ?', [id]); return json({ secret: s.doc.secret, players: s.doc.players!, deck: parse<BattleCard[]>(row?.deck) } satisfies Proof);
        }
        return json(view(await shared(id), me, { game: ask('game'), rounds: ask('rounds'), chat: ask('chat') }));
      }
      if (request.method !== 'POST') throw new HttpError(405, 'Not supported.');
      const text = await request.text(); if (text.length > 4000) throw new HttpError(413, 'Too large.');
      let body: Record<string, unknown>; try { body = JSON.parse(text) as Record<string, unknown>; } catch { throw new HttpError(400, 'Not readable.'); }
      if (!body || typeof body !== 'object') throw new HttpError(400, 'Not readable.');
      return json(await act(body, me));
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      return json({ error: 'Something went wrong. Try again in a moment.' }, 500);
    }
  };
  return Object.assign(api, {
    /** How a finished game ended for whoever holds this key: what their shared card may say. Null if it is not over, was another game, or they did not play. */
    async ended(id: unknown, key: unknown, game: unknown): Promise<{ pack: string; cards: BattleCard[]; place: number; seats: number; bots: number } | null> {
      if (typeof id !== 'string' || typeof key !== 'string' || !KEY.test(key)) return null;
      const s = await load(id).catch(error => { if (error instanceof HttpError) return null; throw error; }); if (!s || stateOf(s) !== 'over' || s.doc.game !== game) return null;
      const me = await fingerprint(key), n = s.people.find(p => p.key === me)?.n, players = s.doc.players!, rounds = s.doc.rounds!; if (!n || !players.some(p => p.n === n)) return null;
      return { pack: s.doc.pack.code, cards: cardsOf(rounds, n).sort((a, b) => b.value - a.value), place: placeOf(rounds, n), seats: players.length, bots: players.filter(p => p.bot).length };
    },
  });
}
export type Rooms = ReturnType<typeof createRooms>;
