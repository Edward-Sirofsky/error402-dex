// The server half of buying a real pack: it passes a short list of questions on to Collector Crypt, whose browser address
// refuses other websites, and keeps our partner key off the page. It never holds money or a wallet key, and it cannot
// take part in a payment: the visitor's own wallet signs, after the page has checked the transaction itself.
import { isSolanaAddress } from './base58.js';
import { blockedIn, readLive, type LiveSettings, type PackNetwork } from './live.js';
import { packs, PACK_CODE, wonCard } from '../../packs/src/normalize.js';
import type { Card, Pack } from '../../packs/src/types.js';
export const TILL_API = '/api/till';
const API: Record<PackNetwork, string> = { mainnet: 'https://gacha.collectorcrypt.com/api', devnet: 'https://dev-gacha.collectorcrypt.com/api' };
const MEMO = /^[A-Za-z0-9_-]{8,80}$/, BASE64 = /^[A-Za-z0-9+/]{100,4000}={0,2}$/, MAX_BODY = 8000;

export type Ordered = { memo: string; transaction: string };
export type Sent = { state: 'sent'; signature: string } | { state: 'refused'; reason: string };
export type Drawn = { state: 'waiting' } | { state: 'empty' } | { state: 'gone' } | { state: 'open'; card: Card; sold: number | null; proof: string | null };
export type Paid = { paid: boolean; opened: boolean; refunded: boolean; card: string | null };
export type Offer = { open: boolean; amount: number; until: string | null };
export type Sale = { transaction: string; amount: number; signature: string; receipt: string };

class Refused extends Error { constructor(readonly status: number, message: string) { super(message); } }
type Json = Record<string, any>;
const text = (value: unknown) => typeof value === 'string' ? value : '';
export function createTill({ settings, fetch: get = fetch, now = Date.now }: { settings: () => LiveSettings; fetch?: typeof fetch; now?: () => number }) {
  const lists = new Map<PackNetwork, { at: number; packs: Pack[] }>();
  async function supplier(on: PackNetwork, path: string, body?: unknown, wait = 20_000): Promise<{ status: number; body: Json }> {
    const key = settings().COLLECTOR_CRYPT_KEY;
    let response: Response;
    try { response = await get(API[on] + path, { method: body ? 'POST' : 'GET', headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}), ...(key && on === 'mainnet' ? { 'x-api-key': key } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), redirect: 'manual', signal: AbortSignal.timeout(wait) }); }
    catch { throw new Refused(502, 'The card shop did not answer. Try again in a moment.'); }
    const answer = await response.json().catch(() => null) as Json | null;
    if (!answer || typeof answer !== 'object') throw new Refused(502, 'The card shop did not answer properly. Try again in a moment.');
    return { status: response.status, body: answer };
  }
  async function list(on: PackNetwork): Promise<Pack[]> {
    const kept = lists.get(on); if (kept && now() - kept.at < 20_000) return kept.packs;
    const [machines, status] = await Promise.all([supplier(on, '/machines'), supplier(on, '/status')]), made = packs(machines.body, status.body); lists.set(on, { at: now(), packs: made }); return made;
  }
  /** Reasons the shop gives, in our words. Its raw text never reaches the page. */
  function why(body: Json): string {
    const said = `${text(body.error)} ${text(body.details)} ${text(body.reason)} ${text(body.code)}`;
    if (/blocked/i.test(said)) return 'The card shop does not serve this wallet.';
    if (/too many unpaid/i.test(said)) return 'Too many packs were started without paying. Wait a few minutes.';
    if (/empty|low|off balance|too many packs|machine is off|closed/i.test(said)) return 'This pack is sold out for a moment. Nothing was paid. Try again shortly or pick another one.';
    if (/BLOCKHASH_EXPIRED|expired/i.test(said)) return 'You took a little too long, so the payment expired. Nothing was paid. Try again.';
    if (/insufficient|balance|0x1\b/i.test(said)) return 'There is not enough USDC in this wallet. Nothing was paid.';
    return 'The card shop refused this. Nothing was paid.';
  }
  /** What a paid pack held, straight from the shop. Used to tell real pulls from demo ones when somebody shares a card. */
  async function bought(memo: unknown): Promise<{ pack: string; card: Card } | null> {
    if (!MEMO.test(text(memo))) return null;
    try {
      const [state, drawn] = await Promise.all([supplier('mainnet', `/pack/status?memo=${encodeURIComponent(text(memo))}`), actions.open!('mainnet', { memo }) as Promise<Drawn>]), code = text(state.body.pack?.pack_type);
      return drawn.state === 'open' && drawn.card.front && PACK_CODE.test(code) && state.body.send?.nft_address === drawn.card.id ? { pack: code, card: drawn.card } : null;
    } catch { return null; }
  }
  /** Who paid for a pack and what it costs. Null while the payment is not confirmed; `refunded` when the money went back. */
  async function sale(memo: string): Promise<{ wallet: string; price: number; refunded: boolean } | null> {
    if (!MEMO.test(memo)) return null;
    const { status, body } = await supplier('mainnet', `/pack/status?memo=${encodeURIComponent(memo)}`), p = body.pack as Json | null; if (status !== 200) throw new Refused(502, 'The card shop did not answer. Try again in a moment.');
    if (!p || !isSolanaAddress(p.wallet) || !(p.status === 'confirmed' || p.webhook_received === true)) return null;
    const price = (await list('mainnet')).find(l => l.code === p.pack_type)?.price; if (!price) throw new Refused(502, 'The price of this pack did not load.');
    return { wallet: p.wallet, price, refunded: !!p.refunded };
  }
  const actions: Record<string, (on: PackNetwork, ask: Json) => Promise<unknown>> = {
    async list(on) { return { data: await list(on), at: now(), stale: false }; },
    async order(on, { wallet, pack, turbo }): Promise<Ordered> {
      if (!isSolanaAddress(wallet) || typeof pack !== 'string' || !PACK_CODE.test(pack)) throw new Refused(400, 'Connect your wallet and pick a pack first.');
      const chosen = (await list(on)).find(p => p.code === pack); if (!chosen?.open) throw new Refused(409, 'This pack is not open right now.');
      const { status, body } = await supplier(on, '/generatePack', { playerAddress: wallet, packType: pack, ...(turbo === true && chosen.turbo ? { turbo: true } : {}) });
      if (status !== 200 || !MEMO.test(text(body.memo)) || !BASE64.test(text(body.transaction))) throw new Refused(status === 429 ? 429 : 409, why(body));
      return { memo: body.memo, transaction: body.transaction };
    },
    async submit(on, { transaction }): Promise<Sent> {
      if (!BASE64.test(text(transaction))) throw new Refused(400, 'That is not a signed payment.');
      const { status, body } = await supplier(on, '/submitTransaction', { signedTransaction: transaction }, 75_000);
      if (status === 200 && body.success === true && text(body.signature)) return { state: 'sent', signature: body.signature };
      // Only these answers prove that the network refused it. Anything else is uncertain, and the page keeps the pack.
      if (status === 400 && /BLOCKHASH_EXPIRED|EXECUTION_FAILED|PREFLIGHT_FAILED/.test(text(body.code)) || status === 403 || (status === 400 && /verification|invalid|missing/i.test(text(body.error)))) return { state: 'refused', reason: why(body) };
      throw new Refused(502, 'The payment was sent, but the answer got lost.');
    },
    async open(on, { memo, wallet }): Promise<Drawn> {
      if (!MEMO.test(text(memo))) throw new Refused(400, 'Unknown pack.');
      const { status, body } = await supplier(on, '/openPack', { memo }, 45_000), code = text(body.code);
      if (status === 409 && code === 'PACK_NOT_COVERED') return { state: 'empty' };
      if (status === 404) return { state: 'waiting' };
      if (status === 400 && /no spin transaction/i.test(text(body.error))) return { state: 'gone' };
      if (status !== 200 || body.success !== true) throw new Refused(502, 'The card shop did not open the pack yet. Your pack is safe. Try again in a moment.');
      if (!text(body.nft_address)) return { state: 'waiting' };
      let card = wonCard(body);
      // The picture sometimes only appears in the wallet's list of wins.
      if (card && !card.front && isSolanaAddress(wallet)) { const wins = await supplier(on, `/getAllWinners?wallet=${wallet}&count=20`).catch(() => null), found = (Array.isArray(wins?.body.data) ? wins.body.data as Json[] : []).find(w => w?.nft_address === body.nft_address); if (found) card = wonCard({ ...body, nftWon: found.nft }) ?? card; }
      if (!card) throw new Refused(502, 'Your pack is open, but the card did not load yet. It is safe. Try again in a moment.');
      const sold = code === 'TURBO_MODE_BUYBACK' ? Number(body.buybackAmount) : null;
      return { state: 'open', card, sold: sold !== null && Number.isFinite(sold) && sold > 0 ? sold / 1e6 : null, proof: /^0x[0-9a-f]{20,2000}$/i.test(text(body.vrfProof)) ? body.vrfProof : null };
    },
    async status(on, { memo }): Promise<Paid> {
      if (!MEMO.test(text(memo))) throw new Refused(400, 'Unknown pack.');
      const { status, body } = await supplier(on, `/pack/status?memo=${encodeURIComponent(memo)}`); if (status !== 200) throw new Refused(502, 'The card shop did not answer. Try again in a moment.');
      return { paid: body.pack?.status === 'confirmed' || body.pack?.webhook_received === true, opened: !!body.send?.nft_address, refunded: !!body.pack?.refunded, card: isSolanaAddress(body.send?.nft_address) ? body.send.nft_address : null };
    },
    async offer(on, { card }): Promise<Offer> {
      if (!isSolanaAddress(card)) throw new Refused(400, 'Unknown card.');
      const { status, body } = await supplier(on, `/buyback/available?nft=${card}`); if (status !== 200) throw new Refused(502, 'The card shop did not answer. Try again in a moment.');
      const amount = Number(body.amount); return { open: body.available === true && Number.isSafeInteger(amount) && amount > 0, amount: Number.isSafeInteger(amount) ? amount : 0, until: Number.isFinite(Date.parse(text(body.buybackExpiresAt))) ? body.buybackExpiresAt : null };
    },
    async sell(on, { wallet, card }): Promise<Sale> {
      if (!isSolanaAddress(wallet) || !isSolanaAddress(card)) throw new Refused(400, 'Unknown card.');
      const { status, body } = await supplier(on, '/buyback', { playerAddress: wallet, nftAddress: card }), amount = Number(body.refundAmount);
      if (text(body.code) === 'NOT_OWNER') throw new Refused(409, 'This wallet does not hold that card any more.');
      if (status !== 200 || !BASE64.test(text(body.serializedTransaction)) || !Number.isSafeInteger(amount) || amount <= 0 || !text(body.transactionSignature) || !text(body.receipt)) throw new Refused(409, 'This card cannot be sold back any more. The offer lasts 72 hours after you open the pack.');
      return { transaction: body.serializedTransaction, amount, signature: body.transactionSignature, receipt: body.receipt };
    },
  };
  /** Answers POST /api/till/<action> with {on, ...}. Returns null for other addresses. */
  async function handle(request: Request): Promise<Response | null> {
    const url = new URL(request.url); if (!url.pathname.startsWith(`${TILL_API}/`)) return null;
    const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    try {
      const run = Object.hasOwn(actions, url.pathname.slice(TILL_API.length + 1)) ? url.pathname.slice(TILL_API.length + 1) : null; if (!run) throw new Refused(404, 'Not found.');
      if (request.method !== 'POST' || !/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) throw new Refused(405, 'Send JSON with POST.');
      // Only our own pages may use this. A browser always says where a request comes from.
      const from = request.headers.get('origin'); if (from && from !== url.origin && URL.parse(from)?.host !== url.host) throw new Refused(403, 'Not allowed from another website.');
      if (Number(request.headers.get('content-length')) > MAX_BODY) throw new Refused(413, 'That is too much at once.');
      const raw = await request.text(); if (raw.length > MAX_BODY) throw new Refused(413, 'That is too much at once.');
      let ask: Json; try { ask = JSON.parse(raw) as Json; } catch { throw new Refused(400, 'Not valid.'); }
      if (!ask || typeof ask !== 'object') throw new Refused(400, 'Not valid.');
      const on = ask.on === 'devnet' ? 'devnet' : ask.on === 'mainnet' ? 'mainnet' : null; if (!on) throw new Refused(400, 'Unknown network.');
      const set = settings();
      // Closing the shop stops new orders only. Packs that are paid for can always be opened, and cards sold back.
      if (run === 'order' && !readLive(set).packs[on]) throw new Refused(403, 'Buying packs is not switched on here.');
      if (run === 'order' && on === 'mainnet' && blockedIn(set, request.headers.get('cf-ipcountry'))) throw new Refused(451, 'Packs cannot be bought from your country.');
      return json(await actions[run]!(on, ask));
    } catch (error) { return error instanceof Refused ? json({ error: error.message }, error.status) : json({ error: 'Something went wrong. Try again in a moment.' }, 500); }
  }
  return { api: handle, bought, sale };
}
