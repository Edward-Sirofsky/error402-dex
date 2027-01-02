// KyberSwap gives partners a key and a faster address for it. The key stays on our server: pages ask us, and we pass on the
// two questions a swap needs. Without a key, or while this road is closed, pages ask KyberSwap's public address themselves.
import { CLIENT_HEADER, KYBER_API } from './kyber.js';
import { isBarred, placeOf, readLive, type LiveSettings } from './live.js';

export const RELAY_API = '/api/kyber';
const GATE = 'https://api.kyberswap.com/swap/avalanche/api/v1', MAX_BODY = 200_000, PATHS = { '/routes': 'GET', '/route/build': 'POST' } as Record<string, string>;
const ASKED = ['tokenIn', 'tokenOut', 'amountIn', 'gasInclude', 'origin', 'feeAmount', 'chargeFeeBy', 'isInBps', 'feeReceiver'];
type Get = typeof fetch;
const keyOf = (set: LiveSettings) => { const key = set.KYBERSWAP_KEY?.trim(); return key && /^[\x21-\x7e]{8,400}$/.test(key) ? key : null; };
export const hasRelay = (set: LiveSettings): boolean => keyOf(set) !== null;

/** How long a closed road is left alone before it is tried again. */
const REST = 300_000;
/** A hosted server sends no name of its own, and nameless questions are often turned away. */
const named = (init?: RequestInit) => { const headers = new Headers(init?.headers); headers.set('user-agent', 'error402/1.0 (+https://error402.io)'); headers.set('accept', 'application/json'); return headers; };
/** Asks with the key. KyberSwap wants no client name next to it. Says why when the door stays shut: a refused key, or a page that is not data at all. */
async function throughGate(key: string, url: string, init: RequestInit | undefined, get: Get): Promise<{ answer: Response } | { shut: string }> {
  const headers = named(init); headers.delete(CLIENT_HEADER); headers.set('X-Api-Key', key);
  const answer = await get(GATE + url.slice(KYBER_API.length), { ...init, headers, redirect: 'manual' }).catch(() => null); if (!answer) return { shut: 'no answer' };
  const kind = (answer.headers.get('content-type') ?? 'nothing').split(';')[0]!.slice(0, 40), open = /json/.test(kind) && ![401, 403].includes(answer.status) && answer.status < 500 && !(answer.status >= 300 && answer.status < 400);
  return open ? { answer } : { shut: `${answer.status} ${kind}` };
}
/** For our own server: with the key when there is one, and the public address while that road is shut. */
export const withKey = (settings: () => LiveSettings, get: Get = (...a) => fetch(...a), now: () => number = Date.now): Get => { let rest = 0; return (async (url: RequestInfo | URL, init?: RequestInit) => {
  if (typeof url !== 'string' || !url.startsWith(`${KYBER_API}/`)) return get(url, init);
  const key = keyOf(settings()); if (key && now() >= rest) { const tried = await throughGate(key, url, init, get); if ('answer' in tried) return tried.answer; rest = now() + REST; }
  return get(url, { ...init, headers: named(init) });
}) as Get; };
/** For the page: our server first, and KyberSwap's public address when our server cannot help. */
export const viaRelay = (open: () => boolean, get: Get = (...a) => fetch(...a), now: () => number = Date.now): Get => { let rest = 0; return (async (url: RequestInfo | URL, init?: RequestInit) => {
  if (!open() || now() < rest || typeof url !== 'string' || !url.startsWith(`${KYBER_API}/`)) return get(url, init);
  const headers = new Headers(init?.headers); headers.delete(CLIENT_HEADER);
  const answer = await get(RELAY_API + url.slice(KYBER_API.length), { ...init, headers, signal: AbortSignal.timeout(7000) }).catch(() => null);
  if (answer && answer.status < 500 && answer.status !== 429 && /json/.test(answer.headers.get('content-type') ?? '')) return answer;
  rest = now() + REST; return get(url, init);
}) as Get; };

export function createRelay({ settings, get = (...a) => fetch(...a), now = Date.now }: { settings: () => LiveSettings; get?: Get; now?: () => number }) {
  let rest = 0, why = '';
  return async (request: Request): Promise<Response | null> => {
    const url = new URL(request.url); if (!url.pathname.startsWith(`${RELAY_API}/`)) return null;
    const no = (status: number, message: string) => Response.json({ message }, { status, headers: { 'cache-control': 'no-store' } }), path = url.pathname.slice(RELAY_API.length);
    if (!Object.hasOwn(PATHS, path)) return no(404, 'Not found.'); if (request.method !== PATHS[path]) return no(405, 'Not allowed.'); const key = keyOf(settings()); if (!key) return no(503, 'Not switched on.');
    if (isBarred(placeOf(request))) return no(451, 'KyberSwap does not offer swaps in your country.');
    // Our key works for our own pages only. A browser always says where a request comes from.
    const from = request.headers.get('origin'), site = request.headers.get('sec-fetch-site'); if (from && URL.parse(from)?.host !== url.host || site && site !== 'same-origin') return no(403, 'Not allowed from another website.');
    const ours = readLive(settings()).fees.avalanche?.receiver.toLowerCase(), query = new URLSearchParams(); let body: string | undefined;
    if (path === '/routes') {
      for (const name of ASKED) { const value = url.searchParams.get(name); if (value !== null && value.length < 100) query.set(name, value); }
      const to = query.get('feeReceiver'); if (to && to.toLowerCase() !== ours) return no(403, 'That fee is not ours.');
    } else { body = await request.text(); if (body.length > MAX_BODY) return no(413, 'Too large.'); }
    // While KyberSwap turns us away the page takes the public road, and it is told why in words that hold no secret.
    if (now() < rest) return no(503, why);
    try {
      const tried = await throughGate(key, `${KYBER_API}${path}${body === undefined ? `?${query}` : ''}`, { method: PATHS[path], headers: body === undefined ? {} : { 'content-type': 'application/json' }, ...(body === undefined ? {} : { body }), signal: AbortSignal.timeout(12_000) }, get);
      if ('shut' in tried) { rest = now() + REST; why = `KyberSwap did not let our server in (${tried.shut}).`; return no(503, why); }
      const { answer } = tried, text = await answer.text();
      return new Response(text, { status: answer.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    } catch { return no(503, 'KyberSwap did not answer.'); }
  };
}
