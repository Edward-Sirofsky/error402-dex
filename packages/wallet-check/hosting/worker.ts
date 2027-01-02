// The hosted half of the website on Cloudflare Pages: the agent endpoint, the pack data, coin prices, what an NFT says about itself, private battles, live rooms, gifts, shared pulls and the
// practice agent wallets, sponsored swaps, what wallets spent, the mailbox between the 402 app and this website, and the launch switch and card shop of the main networks.
// Everything else is a static file and never reaches this code (see public/_routes.json). It never holds a wallet key:
// visitors sign swaps and packs in their own wallet. Main networks are off until LIVE_SWAPS or LIVE_PACKS is set (see markets/src/live.ts). Agent wallets, private battles and gifts need a D1 database bound as DB; without one the rest works and the page says they are off.
import { createAgentEndpoint, ENDPOINT } from '../../agent-connector/src/http.js';
import { createPacksService } from '../../packs/src/service.js';
import { createWallets, WALLET_API, type Wallets } from '../../agent-wallet/src/service.js';
import { COIN_API, coinsApi, createPrices } from '../../agent-wallet/src/coins.js';
import { createStore, d1 } from '../../agent-wallet/src/store.js';
import { BATTLE_API, createBattles } from '../../battles/src/service.js';
import { ROOM_API } from '../../rumble/src/rules.js';
import { createRooms } from '../../rumble/src/service.js';
import { GIFT_API, OPENED_API, readSharePath, RIP_API } from '../../gifts/src/gift.js';
import { appPreview, giftPreview, pullPreview, withPreview } from '../../gifts/src/preview.js';
import { createGifts, type Gifts } from '../../gifts/src/service.js';
import { CHARTS_API, createCharts } from '../../markets/src/charts.js';
import { createRelay, RELAY_API, withKey } from '../../markets/src/kyber-relay.js';
import { LIVE_API, liveApi, readLive, type LiveSettings } from '../../markets/src/live.js';
import { createNftInfo, NFT_API } from '../../markets/src/nft-info.js';
import { SOLANA_FAST } from '../../markets/src/sol-rpc.js';
import { createTill, TILL_API } from '../../markets/src/till.js';
import { appLinks, LINKS_FILE } from '../../pair/src/app-link.js';
import { PAIR_API } from '../../pair/src/pair.js';
import { APP_PAGE } from '../../pair/src/release.js';
import { createPairs } from '../../pair/src/service.js';
import { SPENT_API } from '../../spending/src/rules.js';
import { createSpending, type Spending } from '../../spending/src/service.js';
import { LOGO_API, NO_OFFER, SPONSOR_API } from '../../sponsors/src/rules.js';
import { createSponsors, type Sponsors } from '../../sponsors/src/service.js';

import { appFile } from './app-file.js';

type Env = { ASSETS: { fetch: (request: Request) => Promise<Response> }; DB?: Parameters<typeof d1>[0] } & LiveSettings;
type Context = { waitUntil: (work: Promise<unknown>) => void };
const HOSTS = ['beta.error402.io', 'error402-testnet.pages.dev'];

// A Worker may not wait for a network call that belongs to another visitor, so each request makes its own.
const packs = createPacksService({ share: false }), prices = createPrices({ share: false }), coins = coinsApi(prices);
let settings: LiveSettings = {}; const till = createTill({ settings: () => settings }), live = liveApi(() => settings), charts = createCharts(), nft = createNftInfo({ lists: () => settings.SOLANA_NFTS?.trim() || SOLANA_FAST }), relay = createRelay({ settings: () => settings }), kyber = withKey(() => settings);
let parts: { db: Env['DB']; wallets?: Wallets; battles?: ReturnType<typeof createBattles>; rooms?: ReturnType<typeof createRooms>; gifts?: Gifts; sponsors?: Sponsors; spending?: Spending; pairs?: ReturnType<typeof createPairs>; agent: ReturnType<typeof createAgentEndpoint> } | undefined;
function using(db: Env['DB']) {
  if (parts && parts.db === db) return parts;
  const wallets = db && createWallets({ packs, prices, store: createStore(() => d1(db)) });
  const rooms = db && createRooms({ packs, open: () => d1(db) });
  return parts = { db, wallets, battles: db && createBattles({ packs, open: () => d1(db) }), rooms, gifts: db && createGifts({ packs, open: () => d1(db), bought: till.bought, ended: rooms?.ended }), sponsors: db && createSponsors({ settings: () => settings, open: () => d1(db) }), spending: db && createSpending({ settings: () => settings, open: () => d1(db), sale: till.sale }), pairs: db && createPairs({ open: () => d1(db) }), agent: createAgentEndpoint({ hosts: HOSTS, packs, agent: wallets?.agent, live: () => readLive(settings), get: kyber }) };
}

/** Who is calling. With the newer kind of address one person has billions of them, which all start with the same four parts. */
export function visitorOf(request: Request): string {
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'; if (!ip.includes(':')) return ip;
  const [start = '', end] = ip.toLowerCase().split('::'), parts = (t: string) => t ? t.split(':') : [], front = parts(start), back = parts(end ?? '');
  return [...front, ...(end === undefined ? [] : Array<string>(Math.max(0, 8 - front.length - back.length)).fill('0')), ...back].slice(0, 4).map(x => x.replace(/^0+(?=.)/, '')).join(':');
}
/** Calls per visitor and minute, counted in this copy of the Worker. It slows a runaway agent; it is not a firewall. */
const LIMIT = 90, HOUR = 3_600_000, seen = new Map<string, { from: number; calls: number }>();
export function tooMany(visitor: string, now = Date.now(), limit = LIMIT, span = 60_000): boolean {
  const last = seen.get(visitor);
  if (!last || now - last.from > span) { if (seen.size > 5000) seen.clear(); seen.set(visitor, { from: now, calls: 1 }); return false; }
  return ++last.calls > limit;
}

/**
 * Rooms, battles and gifts are written down with their whole deck, so a script that makes thousands of them would fill the
 * database for everybody. Joining, opening and playing are not counted here.
 */
export async function makesTooMany(request: Request, visitor: string, kind: string, now = Date.now()): Promise<boolean> {
  if (request.method !== 'POST') return false; const text = await request.clone().text(); if (text.length > 4000) return false;
  let what: unknown; try { what = (JSON.parse(text) as { do?: unknown } | null)?.do; } catch { return false; }
  return what === 'make' && (tooMany(`make ${kind} ${visitor}`, now, 20) || tooMany(`hour ${kind} ${visitor}`, now, 60, HOUR));
}

export default {
  async fetch(request: Request, env: Env, context: Context): Promise<Response> {
    const url = new URL(request.url), visitor = visitorOf(request), slowDown = () => Response.json({ error: 'Too many requests. Wait a minute and try again.' }, { status: 429, headers: { 'retry-after': '60' } });
    settings = env;
    // The largest thing anybody sends here is the picture of a shared pull. Anything bigger is refused before it is read.
    if (Number(request.headers.get('content-length') ?? 0) > 700_000) return Response.json({ error: 'Too large.' }, { status: 413 });
    if (url.pathname === LINKS_FILE) return Response.json(appLinks(), { headers: { 'cache-control': 'public, max-age=3600' } });
    if (url.pathname === LIVE_API) return tooMany(`live ${visitor}`, Date.now(), 300) ? slowDown() : (await live(request))!;
    if (url.pathname.startsWith(`${TILL_API}/`)) {
      if (!HOSTS.includes(url.host)) return new Response('Not found', { status: 404 });
      // Orders are counted apart, so that asking about packs that are already paid for never runs into the limit for new ones.
      const order = url.pathname === `${TILL_API}/order`; if (tooMany(`${order ? 'order' : 'till'} ${visitor}`, Date.now(), order ? 40 : 400)) return slowDown();
      return (await till.api(request))!;
    }
    if (url.pathname === ENDPOINT || url.pathname.startsWith(`${ENDPOINT}/`) || url.pathname === WALLET_API) {
      const { agent, wallets } = using(env.DB);
      if (tooMany(visitor)) return Response.json({ error: 'Too many requests. Wait a minute and try again.' }, { status: 429, headers: { 'retry-after': '60' } });
      if (url.pathname === WALLET_API) return !HOSTS.includes(url.host) ? new Response('Not found', { status: 404 }) : await wallets?.api(request) ?? Response.json({ error: 'Agent wallets are not switched on at this address yet.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
      return await agent(request) ?? new Response('Not found', { status: 404 });
    }
    if (url.pathname === BATTLE_API) {
      // Counted apart from the agents: a page that waits for a friend asks every second, and at an event a room shares one address.
      if (tooMany(`battle ${visitor}`, Date.now(), 900) || await makesTooMany(request, visitor, 'battle')) return slowDown();
      return !HOSTS.includes(url.host) ? new Response('Not found', { status: 404 }) : await using(env.DB).battles?.(request) ?? Response.json({ error: 'Private battles are not switched on at this address yet. You can battle bots.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
    if (url.pathname === ROOM_API) {
      // A whole room at an event shares one address, so this leaves room for a few hundred people.
      if (tooMany(`room ${visitor}`, Date.now(), 6000) || await makesTooMany(request, visitor, 'room')) return slowDown();
      return !HOSTS.includes(url.host) ? new Response('Not found', { status: 404 }) : await using(env.DB).rooms?.(request) ?? Response.json({ error: 'Rooms are not switched on at this address yet. You can battle bots.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
    if (url.pathname === GIFT_API || url.pathname === RIP_API || url.pathname.startsWith(`${RIP_API}/`)) {
      // At an event a whole room shares one address, so opening gifts has a lot of room. Storing pictures has less.
      // A campaign site asks for all its people from one address, so its questions are counted apart from everybody's gifts.
      const [kind, most] = url.pathname === OPENED_API ? ['opened', 120] as const : url.pathname !== RIP_API ? ['gift', 900] as const : request.method === 'POST' ? ['share', 60] as const : url.searchParams.has('wallet') ? ['wallet', 900] as const : ['gift', 900] as const;
      // Only the newest shared pulls are kept, so nobody may push everybody else's out within an hour.
      if (tooMany(`${kind} ${visitor}`, Date.now(), most) || kind === 'share' && tooMany(`hour share ${visitor}`, Date.now(), 250, HOUR) || url.pathname === GIFT_API && await makesTooMany(request, visitor, 'gift')) return slowDown();
      return !HOSTS.includes(url.host) ? new Response('Not found', { status: 404 }) : await using(env.DB).gifts?.api(request) ?? Response.json({ error: 'Gifts are not switched on at this address yet.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
    if (url.pathname === SPONSOR_API || url.pathname === LOGO_API) {
      const write = request.method === 'POST'; if (tooMany(`${write ? 'sponsor' : 'sponsors'} ${visitor}`, Date.now(), write ? 60 : 300)) return slowDown();
      return !HOSTS.includes(url.host) ? new Response('Not found', { status: 404 }) : await using(env.DB).sponsors?.api(request) ?? Response.json(NO_OFFER, { headers: { 'cache-control': 'no-store' } });
    }
    if (url.pathname.startsWith(`${RELAY_API}/`)) return !HOSTS.includes(url.host) ? new Response('Not found', { status: 404 }) : tooMany(`kyber ${visitor}`, Date.now(), 120) ? slowDown() : (await relay(request))!;
    if (url.pathname === SPENT_API) {
      if (tooMany(`spent ${visitor}`, Date.now(), 120)) return slowDown();
      return !HOSTS.includes(url.host) ? new Response('Not found', { status: 404 }) : await using(env.DB).spending?.api(request) ?? Response.json({ error: 'Not switched on at this address yet.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
    if (url.pathname === PAIR_API) {
      // Each side asks about three times a minute and gets its answer as soon as there is one, so this leaves a lot of room.
      if (tooMany(`pair ${visitor}`, Date.now(), 240)) return slowDown();
      return !HOSTS.includes(url.host) ? new Response('Not found', { status: 404 }) : await using(env.DB).pairs?.(request) ?? Response.json({ error: 'Connecting a phone is not switched on at this address yet.' }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
    const file = await appFile(request, env.ASSETS, work => context.waitUntil(work)); if (file) return file;
    const share = readSharePath(url.pathname), app = url.pathname === APP_PAGE;
    if (share || app) {
      // The normal page. Its head says what the link is about, for the apps that show a preview.
      const page = await env.ASSETS.fetch(new Request(`${url.origin}/`, { headers: { accept: 'text/html' } })), { gifts } = using(env.DB);
      const gift = share?.gift ? await gifts?.gift(share.gift) : null, pull = share?.pull ? await gifts?.pull(share.pull) : null, site = `${url.origin}/`;
      const about = app ? appPreview(site) : gift ? giftPreview(gift, site) : pull ? pullPreview(pull, site) : null, headers = new Headers(page.headers);
      for (const name of ['etag', 'content-length', 'last-modified']) headers.delete(name); headers.set('cache-control', 'no-cache');
      const html = await page.text(); return new Response(about ? withPreview(html, about) : html, { status: page.status, headers });
    }
    if (url.pathname === COIN_API) return tooMany(`coins ${visitor}`) ? Response.json({ error: 'Too many requests. Wait a minute and try again.' }, { status: 429, headers: { 'retry-after': '60' } }) : (await coins(request))!;
    if (url.pathname === CHARTS_API && tooMany(`charts ${visitor}`, Date.now(), 120)) return slowDown();
    if (url.pathname === NFT_API && tooMany(`nft ${visitor}`, Date.now(), 240)) return slowDown();
    if (url.pathname !== CHARTS_API && url.pathname !== NFT_API && !url.pathname.startsWith('/api/packs/')) return env.ASSETS.fetch(request);
    const store = request.method === 'GET' ? (globalThis.caches as unknown as { default?: Cache } | undefined)?.default : undefined;
    const kept = await store?.match(request); if (kept) return kept;
    const answer = await (url.pathname === CHARTS_API ? charts : url.pathname === NFT_API ? nft : packs)(request) ?? new Response('Not found', { status: 404 });
    if (store && answer.status === 200 && !/no-store/.test(answer.headers.get('cache-control') ?? '')) context.waitUntil(store.put(request, answer.clone()).catch(() => {}));
    return answer;
  },
};
