// The hosted half of the website on Cloudflare Pages: the agent endpoint, the pack data and the practice agent wallets.
// Everything else is a static file and never reaches this code (see public/_routes.json). It holds no keys to anything
// real. Agent wallets need a D1 database bound as DB; without one the rest works and the page says they are off.
import { createAgentEndpoint, ENDPOINT } from '../../agent-connector/src/http.js';
import { createPacksService } from '../../packs/src/service.js';
import { createWallets, WALLET_API, type Wallets } from '../../agent-wallet/src/service.js';
import { createStore, d1 } from '../../agent-wallet/src/store.js';

type Env = { ASSETS: { fetch: (request: Request) => Promise<Response> }; DB?: Parameters<typeof d1>[0] };
type Context = { waitUntil: (work: Promise<unknown>) => void };
const HOSTS = ['beta.error402.io', 'error402-testnet.pages.dev'];

// A Worker may not wait for a network call that belongs to another visitor, so each request makes its own.
const packs = createPacksService({ share: false });
let parts: { db: Env['DB']; wallets?: Wallets; agent: ReturnType<typeof createAgentEndpoint> } | undefined;
function using(db: Env['DB']) {
  if (parts && parts.db === db) return parts;
  const wallets = db && createWallets({ packs, store: createStore(() => d1(db)) });
  return parts = { db, wallets, agent: createAgentEndpoint({ hosts: HOSTS, packs, agent: wallets?.agent }) };
}

/** Calls per visitor and minute, counted in this copy of the Worker. It slows a runaway agent; it is not a firewall. */
const LIMIT = 90, seen = new Map<string, { from: number; calls: number }>();
export function tooMany(visitor: string, now = Date.now()): boolean {
  const last = seen.get(visitor);
  if (!last || now - last.from > 60_000) { if (seen.size > 5000) seen.clear(); seen.set(visitor, { from: now, calls: 1 }); return false; }
  return ++last.calls > LIMIT;
}

export default {
  async fetch(request: Request, env: Env, context: Context): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === ENDPOINT || url.pathname.startsWith(`${ENDPOINT}/`) || url.pathname === WALLET_API) {
      const { agent, wallets } = using(env.DB);
      if (tooMany(request.headers.get('cf-connecting-ip') ?? 'unknown')) return Response.json({ error: 'Too many requests. Wait a minute and try again.' }, { status: 429, headers: { 'retry-after': '60' } });
      if (url.pathname === WALLET_API) return !HOSTS.includes(url.host) ? new Response('Not found', { status: 404 }) : await wallets?.api(request) ?? Response.json({ error: 'Agent wallets are not switched on at this address yet.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
      return await agent(request) ?? new Response('Not found', { status: 404 });
    }
    if (!url.pathname.startsWith('/api/packs/')) return env.ASSETS.fetch(request);
    const store = request.method === 'GET' ? (globalThis.caches as unknown as { default?: Cache } | undefined)?.default : undefined;
    const kept = await store?.match(request); if (kept) return kept;
    const answer = await packs(request) ?? new Response('Not found', { status: 404 });
    if (store && answer.status === 200) context.waitUntil(store.put(request, answer.clone()));
    return answer;
  },
};
