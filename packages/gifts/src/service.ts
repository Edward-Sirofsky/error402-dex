// Gift links and shared pulls. A gift is a number of packs behind one link: everybody who opens it gets one pack,
// or, if it is for one friend, the first person who opens it gets all of them.
// The cards are shuffled into a fixed order when the gift is made, and nobody, the giver included, can see that order.
// No accounts, no names and no money: a visitor is a random key that only their browser holds.
import type { Sql } from '../../agent-wallet/src/store.js';
import { PACK_CODE } from '../../packs/src/normalize.js';
import type { Card, Pack, Pull } from '../../packs/src/types.js';
import { cleanNote, GIFT_API, MAX_FRIEND, MAX_GIFT, OPENED_API, PICTURE, RIP_API, SHARE_ID, type Gift, type Shared, type Won } from './gift.js';
import { createWalletRips, HttpError, readWallet, WALLET_TABLES } from './wallet-rips.js';

/** A gift made in December still opens in January, and a shared pull outlives the post it belongs to. */
export const GIFT_MS = 60 * 86_400_000, RIP_MS = 90 * 86_400_000, MAX_RIPS = 1000, MAX_PICTURE = 420_000;
/** The giver sees a card once its owner has turned it over, so a screen in the room never spoils it. After this long it shows anyway. */
export const SPOILER_MS = 90_000;
type Doc = { pack: Pack; note: string; size: number; deck: Pull[]; friend?: true };
type Row = { id: string; doc: Doc; host: string; made: number; closed: boolean };

const TABLES = [
  'CREATE TABLE IF NOT EXISTS gifts (id TEXT PRIMARY KEY, doc TEXT NOT NULL, host TEXT NOT NULL, made INTEGER NOT NULL, closed INTEGER NOT NULL)',
  // One row per opened pack. The database itself makes sure that nobody gets two and that no pack goes out twice.
  'CREATE TABLE IF NOT EXISTS gift_claims (gift TEXT NOT NULL, who TEXT NOT NULL, slot INTEGER NOT NULL, at INTEGER NOT NULL, seen INTEGER, PRIMARY KEY (gift, who), UNIQUE (gift, slot))',
  'CREATE TABLE IF NOT EXISTS shared_rips (id TEXT PRIMARY KEY, doc TEXT NOT NULL, picture TEXT NOT NULL, made INTEGER NOT NULL)',
  ...WALLET_TABLES,
];
const token = (bytes: number) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(bytes)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fingerprint = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
const KEY = /^[A-Za-z0-9_-]{43}$/;
function shuffle<T>(list: T[]): T[] {
  for (let i = list.length - 1; i > 0; i--) { const room = Math.floor(2 ** 32 / (i + 1)) * (i + 1); let r: number; do r = crypto.getRandomValues(new Uint32Array(1))[0]!; while (r >= room); const j = r % (i + 1); [list[i], list[j]] = [list[j]!, list[i]!]; }
  return list;
}
/** Accepts exactly one thing: a JPEG of the size our own page draws. */
export function readPicture(value: unknown): string {
  const wrong = new HttpError(400, 'That picture cannot be shared.');
  if (typeof value !== 'string' || value.length > MAX_PICTURE * 4 / 3 + 4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) throw wrong;
  let raw: string; try { raw = atob(value); } catch { throw wrong; }
  const at = (i: number) => raw.charCodeAt(i), word = (i: number) => at(i) << 8 | at(i + 1);
  if (word(0) !== 0xffd8 || word(raw.length - 2) !== 0xffd9) throw wrong;
  for (let i = 2; i + 9 < raw.length && at(i) === 0xff; i += 2 + word(i + 2)) {
    const kind = at(i + 1);
    if (kind === 0xc0 || kind === 0xc2) { if (word(i + 5) !== PICTURE.height || word(i + 7) !== PICTURE.width) throw wrong; return value; }
    if (kind === 0xda || word(i + 2) < 2) break;
  }
  throw wrong;
}

/** Looks up how a finished game of Rumble ended for whoever holds this key of the room. Their best card comes first. */
type Ended = (room: unknown, seat: unknown, game: unknown) => Promise<{ pack: string; cards: (Omit<Card, 'back'> & { back?: string | null })[]; place: number; seats: number; bots: number } | null>;
/** `bought` looks up a pack that was really paid for, by its order number. */
export function createGifts({ open, packs, now = Date.now, bought, ended }: { open: () => Sql | Promise<Sql>; packs: (request: Request) => Promise<Response | null>; now?: () => number; bought?: (memo: unknown) => Promise<{ pack: string; card: Card } | null>; ended?: Ended }) {
  let ready: Sql | undefined;
  const sql = async () => { if (ready) return ready; const db = await open(); for (const table of TABLES) await db.run(table, []); return ready = db; };
  const wallets = createWalletRips({ sql, now });
  async function read<T>(path: string): Promise<T> {
    const response = await packs(new Request(`http://packs.local/api/packs/${path}`)), body = await response?.json().catch(() => null) as { data?: T } | null;
    if (!response?.ok || !body?.data) throw new HttpError(502, 'The pack data did not load. Try again in a moment.');
    return body.data;
  }
  const findPack = async (code: unknown) => { if (typeof code !== 'string' || !PACK_CODE.test(code)) throw new HttpError(400, 'Unknown pack.'); return (await read<Pack[]>('list')).find(p => p.code === code); };

  async function load(id: unknown): Promise<Row> {
    if (typeof id !== 'string' || !SHARE_ID.test(id)) throw new HttpError(404, 'This gift link is not complete.');
    const row = await (await sql()).first('SELECT doc, host, made, closed FROM gifts WHERE id = ?', [id]);
    if (!row) throw new HttpError(404, 'This gift does not exist any more.');
    return { id, doc: JSON.parse(String(row.doc)) as Doc, host: String(row.host), made: Number(row.made), closed: Number(row.closed) === 1 };
  }
  /** In a present for one friend every pack is written down as `who:number`, and whoever has number 0 is that friend. */
  const friendOf = async (id: string) => { const row = await (await sql()).first('SELECT who FROM gift_claims WHERE gift = ? AND slot = 0', [id]); return row ? String(row.who).split(':')[0]! : null; };
  const slotOf = async (id: string, who: string) => { const row = who && await (await sql()).first('SELECT slot FROM gift_claims WHERE gift = ? AND who = ?', [id, who]); return row ? Number(row.slot) : null; };
  /** `key` is what the browser sent; what is stored is a fingerprint that differs from gift to gift. */
  const guest = (id: string, key: string) => key ? fingerprint(`${id}:${key}`) : Promise.resolve('');
  async function view(row: Row, key: string): Promise<Gift> {
    const { doc, id } = row, db = await sql(), who = await guest(id, key), slot = doc.friend ? null : await slotOf(id, who), owner = doc.friend ? await friendOf(id) : null, host = !!key && row.host === who;
    const opened = Number((await db.first('SELECT COUNT(*) AS n FROM gift_claims WHERE gift = ?', [id]))!.n), ends = row.made + GIFT_MS;
    const taken = host ? JSON.parse(String((await db.first("SELECT json_group_array(json_array(slot, COALESCE(seen, at + ?))) AS list FROM gift_claims WHERE gift = ? AND (seen IS NOT NULL OR at <= ?)", [SPOILER_MS, id, now() - SPOILER_MS]))!.list)) as [number, number][] : null;
    return { id, state: owner && owner !== who && !host ? 'taken' : opened >= doc.size ? 'gone' : row.closed || now() > ends ? 'closed' : 'open', ...(doc.friend ? { friend: true as const } : {}), ...(owner && owner === who ? { got: doc.deck.slice(0, opened) } : {}), pack: doc.pack, note: doc.note, size: doc.size, opened, made: row.made, ends,
      ...(slot === null ? {} : { mine: doc.deck[slot]! }), ...(taken ? { pulls: taken.sort((a, b) => b[1] - a[1] || b[0] - a[0]).map(([at, time]) => ({ card: doc.deck[at]!, at: time })) } : {}) };
  }

  /** Opens pack number `n` of a present for one friend. Asking for the same number twice gives the same card, so a lost connection never costs a pack. */
  async function openNext(row: Row, who: string, key: string, n: unknown): Promise<Gift> {
    const { id, doc } = row, at = Number(n); if (!Number.isInteger(at) || at < 0 || at >= doc.size) throw new HttpError(400, 'This page is out of date. Reload it.');
    const db = await sql(), mine = async () => { const found = await db.first('SELECT who FROM gift_claims WHERE gift = ? AND slot = ?', [id, at]); return found ? found.who === `${who}:${at}` : null; };
    let got = await mine();
    if (got === null) {
      if (row.closed || now() > row.made + GIFT_MS) throw new HttpError(410, 'This gift has ended.');
      // One step again: the pack before this one has to be open, and the first one has to belong to the same person.
      await db.run("INSERT INTO gift_claims (gift, who, slot, at) SELECT ?, ?, COUNT(*), ? FROM gift_claims WHERE gift = ? HAVING COUNT(*) = ? AND (COUNT(*) = 0 OR SUM(who = ?) = 1) ON CONFLICT DO NOTHING", [id, `${who}:${at}`, now(), id, at, `${who}:0`]); got = await mine();
    }
    if (!got) throw await friendOf(id) === who ? new HttpError(409, 'Open your packs one after another. Reload the page.') : new HttpError(410, 'Somebody else has already opened this gift.');
    const gift = await view(row, key); return { ...gift, got: doc.deck.slice(0, at + 1) };
  }

  async function gifts(body: Record<string, unknown>, key: string): Promise<Gift> {
    if (!key) throw new HttpError(400, 'This page is out of date. Reload it.');
    const db = await sql();
    switch (body.do) {
      case 'make': {
        const size = Number(body.size), friend = body.to === 'friend', most = friend ? MAX_FRIEND : MAX_GIFT; if (!Number.isInteger(size) || size < 1 || size > most) throw new HttpError(400, `Choose 1 to ${most} packs.`);
        const pack = await findPack(body.pack); if (!pack?.open) throw new HttpError(409, 'This pack is not open right now. Choose another.');
        // All the cards are taken along now, so the gift still opens if the supplier cannot be reached on the day itself.
        const seen = new Set<string>(), deck = shuffle((await read<Pull[]>(`pulls?pack=${pack.code}`)).filter(p => !seen.has(p.id) && seen.add(p.id))).slice(0, size);
        if (deck.length < size) throw new HttpError(409, `Only ${deck.length} cards of this pack are available right now. Choose fewer packs.`);
        const id = token(9), row: Row = { id, doc: { pack, note: cleanNote(body.note), size, deck, ...(friend ? { friend } : {}) }, host: await guest(id, key), made: now(), closed: false };
        await db.run('DELETE FROM gift_claims WHERE gift IN (SELECT id FROM gifts WHERE made < ?)', [now() - GIFT_MS - RIP_MS]); await db.run('DELETE FROM gifts WHERE made < ?', [now() - GIFT_MS - RIP_MS]);
        await db.run('INSERT INTO gifts (id, doc, host, made, closed) VALUES (?, ?, ?, ?, 0)', [id, JSON.stringify(row.doc), row.host, row.made]);
        return view(row, key);
      }
      case 'open': {
        const row = await load(body.id), who = await guest(row.id, key);
        if (row.doc.friend) return openNext(row, who, key, body.n);
        if (await slotOf(row.id, who) === null) {
          if (row.closed || now() > row.made + GIFT_MS) throw new HttpError(410, 'This gift has ended.');
          // Counting and taking happen in one step, so two people who tap at the same moment never get the same pack.
          for (let attempt = 0; attempt < 6; attempt++) if (await db.run('INSERT INTO gift_claims (gift, who, slot, at) SELECT ?, ?, COUNT(*), ? FROM gift_claims WHERE gift = ? HAVING COUNT(*) < ? ON CONFLICT DO NOTHING', [row.id, who, now(), row.id, row.doc.size]) || await slotOf(row.id, who) !== null) break;
        }
        const gift = await view(row, key); if (!gift.mine) throw new HttpError(410, 'Every pack from this gift has been opened.');
        return gift;
      }
      case 'seen': {
        const row = await load(body.id), who = await guest(row.id, key); await db.run("UPDATE gift_claims SET seen = ? WHERE gift = ? AND (who = ? OR who LIKE ? || ':%') AND seen IS NULL", [now(), row.id, who, who]); return view(row, key);
      }
      case 'stop': {
        const row = await load(body.id); if (row.host !== await guest(row.id, key)) throw new HttpError(403, 'Only the person who made this gift can stop it.');
        await db.run('UPDATE gifts SET closed = 1 WHERE id = ?', [row.id]); return view({ ...row, closed: true }, key);
      }
      default: throw new HttpError(400, 'Unknown request.');
    }
  }

  async function shareRip(body: Record<string, unknown>, key: string): Promise<Shared> {
    const picture = readPicture(body.picture), wallet = body.wallet === undefined ? '' : readWallet(body.wallet); let pack: Pack | undefined, card: Pull | undefined, note = '', real = false, rumble: Won | undefined;
    if (body.gift !== undefined) {
      const row = await load(body.gift), who = await guest(row.id, key), wanted = row.doc.friend ? row.doc.deck.findIndex(c => c.id === body.card) : -1, slot = row.doc.friend ? wanted >= 0 && await slotOf(row.id, `${who}:${wanted}`) === wanted ? wanted : null : await slotOf(row.id, who); if (slot === null) throw new HttpError(403, 'You have not opened this gift.');
      ({ pack, note } = row.doc); card = row.doc.deck[slot];
    } else if (body.room !== undefined) {
      const found = await ended?.(body.room, body.seat, body.game), best = found?.cards[0]; if (!found || !best) throw new HttpError(409, 'This game cannot be shared any more.');
      pack = await findPack(found.pack); card = { ...best, back: best.back ?? null, at: new Date(now()).toISOString(), wallet: '' };
      rumble = { place: found.place, seats: found.seats, bots: found.bots, cards: found.cards.length, total: found.cards.reduce((sum, c) => sum + Math.round(c.value * 100), 0) / 100 };
    } else if (body.memo !== undefined) {
      const found = await bought?.(body.memo); if (found) { pack = await findPack(found.pack); card = { ...found.card, at: new Date(now()).toISOString(), wallet: '' }; real = true; }
    } else {
      pack = await findPack(body.pack); card = pack && (await read<Pull[]>(`pulls?pack=${pack.code}`)).find(p => p.id === body.card);
    }
    if (!pack || !card) throw new HttpError(409, 'This pull is too old for its own page.');
    const db = await sql(), shared: Shared = { id: token(9), made: now(), pack, card, gift: body.gift !== undefined, note, ...(real ? { real } : {}), ...(rumble ? { rumble } : {}) };
    await db.run('DELETE FROM shared_rips WHERE made < ? OR id IN (SELECT id FROM shared_rips ORDER BY made DESC LIMIT -1 OFFSET ?)', [now() - RIP_MS, MAX_RIPS - 1]);
    await db.run('INSERT INTO shared_rips (id, doc, picture, made) VALUES (?, ?, ?, ?)', [shared.id, JSON.stringify(shared), picture, shared.made]);
    if (wallet) await wallets.shared(shared.id, wallet); // Never in `shared`, which everybody with the link can read.
    return shared;
  }
  async function findRip(id: string): Promise<Shared> {
    const row = SHARE_ID.test(id) ? await (await sql()).first('SELECT doc FROM shared_rips WHERE id = ?', [id]) : null;
    if (!row) throw new HttpError(404, 'This pull is not shared any more.');
    return JSON.parse(String(row.doc)) as Shared;
  }
  async function picture(id: string): Promise<Response> {
    const row = SHARE_ID.test(id) ? await (await sql()).first('SELECT picture FROM shared_rips WHERE id = ?', [id]) : null;
    if (!row) throw new HttpError(404, 'This picture is not shared any more.');
    return new Response(Uint8Array.from(atob(String(row.picture)), c => c.charCodeAt(0)), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=86400, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" } });
  }

  const json = (body: unknown, code = 200) => Response.json(body, { status: code, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  /** Returns null for addresses that are not part of this service. */
  async function api(request: Request): Promise<Response | null> {
    const url = new URL(request.url), about = url.pathname === GIFT_API ? 'gift' : url.pathname === OPENED_API ? 'opened' : url.pathname === RIP_API ? 'rip' : url.pathname.startsWith(`${RIP_API}/`) ? 'picture' : null; if (!about) return null;
    try {
      if (about === 'rip' && request.method === 'GET' && url.searchParams.has('wallet')) return json(await wallets.check(url)); // Asked by other websites' servers.
      const from = request.headers.get('origin'); if (from && from !== url.origin) throw new HttpError(403, 'Not allowed from another website.');
      const sent = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '', key = KEY.test(sent) ? sent : '';
      if (about === 'picture') { if (request.method !== 'GET' && request.method !== 'HEAD') throw new HttpError(405, 'Not supported.'); return await picture(url.pathname.slice(RIP_API.length + 1).replace(/\.jpg$/, '')); }
      if (request.method === 'GET' && about !== 'opened') { const id = url.searchParams.get('id') ?? ''; return json(about === 'gift' ? { gift: await view(await load(id), key) } : { shared: await findRip(id) }); }
      if (request.method !== 'POST') throw new HttpError(405, 'Not supported.');
      const text = await request.text(); if (text.length > (about === 'gift' ? 1000 : about === 'opened' ? 3000 : MAX_PICTURE * 4 / 3 + 1000)) throw new HttpError(413, 'Too large.');
      let body: Record<string, unknown>; try { body = JSON.parse(text) as Record<string, unknown>; } catch { throw new HttpError(400, 'Not readable.'); }
      if (!body || typeof body !== 'object') throw new HttpError(400, 'Not readable.');
      if (about === 'opened') return json(await wallets.opened(body));
      return json(about === 'gift' ? { gift: await gifts(body, key) } : { shared: await shareRip(body, key) });
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      return json({ error: 'Something went wrong. Try again in a moment.' }, 500);
    }
  }
  return { api,
    /** For the preview of a link: what it is about, or null if it leads nowhere. */
    gift: async (id: string) => { try { return await view(await load(id), ''); } catch { return null; } },
    pull: async (id: string) => { try { return await findRip(id); } catch { return null; } } };
}
export type Gifts = ReturnType<typeof createGifts>;
