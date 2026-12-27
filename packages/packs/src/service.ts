// Read-only data service for the Packs page. It is a plain (Request) => Response handler, so the same code runs in
// the local dev server today and in a hosted function later. It cannot buy, open or sell anything: only GET requests to
// a fixed list of supplier addresses exist here, and nothing from the visitor is forwarded except a validated id.
import { cards, chains, IMAGE_ID, IMAGE_ORIGIN, PACK_CODE, packs, pulls } from './normalize.js';
import { TIERS, type Tier } from './types.js';

const API = 'https://gacha.collectorcrypt.com/api';
const PREFIX = '/api/packs/';
const TIMEOUT_MS = 12_000;
const MAX_IMAGE_BYTES = 6_000_000;
/** How long an answer is reused, and how long an old one may stand in while the supplier is unreachable. */
const FRESH_MS = { packs: 30_000, pulls: 45_000, cards: 300_000, chains: 120_000 };
const STALE_MS = 15 * 60_000;
const MAX_ENTRIES = 300;

class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }
type Entry = { at: number; value: unknown };

/** `share`: let visitors who ask at the same moment wait for one supplier call. Cloudflare Workers do not allow that. */
export function createPacksService({ fetch: get = fetch, now = Date.now, share = true }: { fetch?: typeof fetch; now?: () => number; share?: boolean } = {}) {
  const cache = new Map<string, Entry>(), running = new Map<string, Promise<unknown>>();

  async function supplier(path: string): Promise<unknown> {
    const response = await get(API + path, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!response.ok) throw new Error(`Supplier answered ${response.status}`);
    return response.json();
  }
  /** One request at a time per key; a recent answer is reused, and a recent-enough one survives a supplier outage. */
  async function cached<T>(key: string, fresh: number, load: () => Promise<T>): Promise<{ data: T; at: number; stale: boolean }> {
    const hit = cache.get(key);
    if (hit && now() - hit.at < fresh) return { data: hit.value as T, at: hit.at, stale: false };
    let work = share ? running.get(key) as Promise<T> | undefined : undefined;
    if (!work && !share) work = load();
    if (!work) { work = load().finally(() => running.delete(key)); running.set(key, work); }
    try {
      const value = await work, at = now();
      cache.delete(key); cache.set(key, { at, value });
      if (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
      return { data: value, at, stale: false };
    } catch {
      if (hit && now() - hit.at < STALE_MS) return { data: hit.value as T, at: hit.at, stale: true };
      throw new HttpError(502, 'The card supplier did not answer. Try again in a moment.');
    }
  }
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': status === 200 ? 'public, max-age=15' : 'no-store', 'x-content-type-options': 'nosniff' } });

  async function image(id: string): Promise<Response> {
    if (!IMAGE_ID.test(id)) throw new HttpError(400, 'Unknown picture.');
    let response: Response;
    try { /* 'manual' leaves a redirect as a refused answer. Cloudflare Workers reject 'error'. */ response = await get(IMAGE_ORIGIN + id, { redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) }); } catch { throw new HttpError(502, 'The picture did not load.'); }
    const type = response.headers.get('content-type')?.split(';')[0]!.trim() ?? '';
    if (!response.ok || !/^image\/(webp|jpeg|png|avif)$/.test(type)) throw new HttpError(502, 'The picture did not load.');
    // A picture can also stop halfway. The page then asks once more.
    const body = await response.arrayBuffer().catch(() => { throw new HttpError(502, 'The picture did not load.'); });
    if (body.byteLength > MAX_IMAGE_BYTES) throw new HttpError(502, 'The picture is too large.');
    return new Response(body, { headers: { 'content-type': type, 'cache-control': 'public, max-age=86400, immutable', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'" } });
  }
  const code = (url: URL) => { const value = url.searchParams.get('pack') ?? ''; if (!PACK_CODE.test(value)) throw new HttpError(400, 'Unknown pack.'); return value; };

  /** Returns null for addresses that are not part of this service. */
  return async function handle(request: Request): Promise<Response | null> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith(PREFIX)) return null;
    const route = url.pathname.slice(PREFIX.length);
    try {
      if (request.method !== 'GET') throw new HttpError(405, 'This service is read-only.');
      if (route.startsWith('image/')) return await image(route.slice(6));
      if (route === 'list') return json(await cached('packs', FRESH_MS.packs, async () => packs(...await Promise.all([supplier('/machines'), supplier('/status')]))));
      if (route === 'chains') return json(await cached('chains', FRESH_MS.chains, async () => chains(await supplier('/evm/chains'))));
      if (route === 'pulls') { const pack = code(url); return json(await cached(`pulls:${pack}`, FRESH_MS.pulls, async () => pulls(await supplier(`/getAllWinners?packType=${pack}&count=200`)))); }
      if (route === 'cards') {
        const pack = code(url), tier = TIERS.find(t => t === url.searchParams.get('tier')) as Tier | undefined;
        if (!tier) throw new HttpError(400, 'Unknown tier.');
        return json(await cached(`cards:${pack}:${tier}`, FRESH_MS.cards, async () => cards(await supplier(`/getNfts?code=${pack}&rarity=${tier}&limit=100`)).slice(0, 24)));
      }
      throw new HttpError(404, 'Not found.');
    } catch (error) {
      return error instanceof HttpError ? json({ error: error.message }, error.status) : json({ error: 'Something went wrong.' }, 500);
    }
  };
}
