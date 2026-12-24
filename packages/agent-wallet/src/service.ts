// The agent wallet service. The owner's page talks to `api`; an agent that holds a personal connection address gets the
// actions from `agent`. Both only ever change a wallet through rules.ts.
import { recoverMessageAddress, isAddress, type Hex } from 'viem';
import type { Pack, Pull } from '../../packs/src/types.js';
import { APPROVAL_MS, approvalText, needsApproval } from './approval.js';
import { createPrices, type Coin, type PriceSource } from './coins.js';
import { addAgent, addAsk, askAnswer, buy, closeAsk, cleanName, emptyWallet, note, openAsk, OverLimit, readDoc, Refusal, refuseSecret, saveWallet, sell, send, sendCoin, setLimits, START_COINS, status, swap, view, type CoinPart, type Part } from './rules.js';
import type { Store } from './store.js';
import { START_CENTS, usd, type Change, type Limits, type WalletDoc } from './types.js';

export const WALLET_API = '/api/wallet';
export type PacksData = (request: Request) => Promise<Response | null>;
type Answer = Record<string, unknown>;
/** What one connected agent can do. Every action takes a request id, so a repeated call never acts twice. */
export type AgentWallet = {
  name: string;
  status(): Promise<Answer>;
  buy(request: string, pack: string, count: number): Promise<Answer>;
  sell(request: string, cards?: string[]): Promise<Answer>;
  swap(request: string, from: Coin, to: Coin, part: CoinPart): Promise<Answer>;
  send(request: string, wallet: string, part: Part): Promise<Answer>;
  sendCoin(request: string, wallet: string, coin: Coin, part: CoinPart): Promise<Answer>;
  /** What became of something that needed the owner's yes. Waits a little for it. */
  answer(ask: string): Promise<Answer>;
};
const SESSION_MS = 30 * 86_400_000, AGENT_MS = 365 * 86_400_000, TOKEN = /^e402_[A-Za-z0-9_-]{43}$/;
const fingerprint = async (text: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))].map(b => b.toString(16).padStart(2, '0')).join('');
const newToken = () => `e402_${btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
class HttpError extends Error { constructor(readonly status: number, message: string) { super(message); } }

export function createWallets({ store, packs, prices = createPrices(), now = Date.now, random, pause = ms => new Promise(done => setTimeout(done, ms)) }: { store: Store; packs: PacksData; prices?: PriceSource; now?: () => number; random?: () => number; pause?: (ms: number) => Promise<void> }) {
  /** Reads, applies one change and saves, and starts again when somebody else saved first. A refusal is written down too. */
  async function change<T>(id: string, by: string | null, work: (doc: WalletDoc) => T): Promise<{ answer: T; doc: WalletDoc }> {
    for (let attempt = 0; attempt < 6; attempt++) {
      const row = await store.get(id); if (!row) throw new HttpError(404, 'This agent wallet does not exist any more.');
      let doc = readDoc(row.doc), answer: T | undefined, refused: Refusal | undefined;
      try { answer = work(doc); }
      catch (error) {
        if (!(error instanceof Refusal) || !by) throw error;
        refused = error; doc = readDoc(row.doc); note(doc, { at: now(), by, kind: 'refused', text: error.message });
      }
      if (await store.save(id, JSON.stringify(doc), row.version)) { if (refused) throw refused; return { answer: answer as T, doc }; }
    }
    throw new Refusal('The agent wallet is busy. Try again in a moment.');
  }

  async function read<T>(path: string): Promise<T> {
    const response = await packs(new Request(`http://packs.local/api/packs/${path}`)), body = await response?.json().catch(() => null) as { data?: T } | null;
    if (!response?.ok || !body?.data) throw new Refusal('The pack data did not load. Nothing was bought. Try again in a moment.');
    return body.data;
  }
  async function shelf(code: string, count: number) {
    const pack = (await read<Pack[]>('list')).find(p => p.code === code && p.open); if (!pack) throw new Refusal('That pack is not open. Use list_packs for the codes that are.');
    const history = await read<Pull[]>(`pulls?pack=${pack.code}`), title = `${pack.category} ${pack.edition.startsWith('$') ? '' : `${pack.edition} `}${usd(pack.price * 100)}`;
    return (doc: WalletDoc, by: string, allowed = false) => buy(doc, by, { ...pack, title }, count, history, now(), random, allowed);
  }
  /** Loads what an approved request needs, and returns the step that does it with whatever the wallet holds by then. */
  async function carryOut(id: string, ask: string): Promise<(doc: WalletDoc) => Answer> {
    const row = await store.get(id); if (!row) throw new HttpError(404, 'This agent wallet does not exist any more.');
    const { wanted } = openAsk(readDoc(row.doc), ask, now());
    if (wanted.do === 'buy') { const open = await shelf(wanted.pack, wanted.count); return doc => open(doc, openAsk(doc, ask, now()).by, true); }
    const today = await prices(); return doc => swap(doc, openAsk(doc, ask, now()).by, wanted.from, wanted.to, { units: wanted.units }, today, now(), wanted.value);
  }

  /** The agent behind a personal connection address, or null when the address is unknown or was disconnected. */
  async function agent(token: string): Promise<AgentWallet | null> {
    if (!TOKEN.test(token)) return null;
    const link = await store.link(await fingerprint(token)), row = link?.kind === 'agent' ? await store.get(link.wallet) : null;
    const me = row && readDoc(row.doc).agents.find(a => a.id === link!.ref);
    if (!link || !me) return null;
    const act = async (request: string, what: string, work: (doc: WalletDoc) => Answer): Promise<Answer> => {
      const key = `${me.id}:${request}`;
      return (await change(link.wallet, me.name, doc => {
        const self = doc.agents.find(a => a.id === me.id); if (!self) throw new HttpError(401, 'This agent was disconnected.');
        const before = doc.done.find(d => d.key === key);
        if (before) { if (before.what !== what) throw new Refusal('That requestId was already used for something else. Use a new one for a new request.'); return { ...before.answer, alreadyDone: true }; }
        const asked = doc.asks.find(a => a.key === key); self.used = now();
        if (asked) { if (asked.what !== what) throw new Refusal('That requestId was already used for something else. Use a new one for a new request.'); return askAnswer(asked, now()); }
        let answer: Answer; try { answer = work(doc); } catch (error) { if (!(error instanceof OverLimit)) throw error; return askAnswer(addAsk(doc, me, key, what, error, now()), now()); }
        doc.done.unshift({ key, what, answer }); doc.done.length = Math.min(doc.done.length, 30); return answer;
      })).answer;
    };
    return {
      name: me.name,
      status: async () => { const latest = await store.get(link.wallet); if (!latest) throw new Refusal('This agent wallet does not exist any more.'); return status(readDoc(latest.doc), now(), await prices()); },
      buy: async (request, code, count) => {
        const open = await shelf(code, count); return act(request, `buy ${code} ${count}`, doc => open(doc, me.name));
      },
      sell: (request, cards) => act(request, `sell ${cards ? [...cards].sort().join() : 'newest'}`, doc => sell(doc, me.name, cards, now())),
      swap: async (request, from, to, part) => { const today = await prices(); return act(request, `swap ${from} ${to} ${JSON.stringify(part)}`, doc => swap(doc, me.name, from, to, part, today, now())); },
      sendCoin: async (request, wallet, coin, part) => { const today = await prices(); return act(request, `send ${wallet.toLowerCase()} ${coin} ${JSON.stringify(part)}`, doc => sendCoin(doc, me.name, wallet, coin, part, today, now())); },
      send: (request, wallet, part) => act(request, `send ${wallet.toLowerCase()} ${JSON.stringify(part)}`, doc => send(doc, me.name, wallet, part, now())),
      answer: async ask => {
        for (let turn = 0; ; turn++) {
          const latest = await store.get(link.wallet), doc = latest && readDoc(latest.doc), mine = doc?.asks.find(a => a.id === ask && a.agent === me.id); if (!mine) throw new Refusal('There is no such request.');
          if (mine.state !== 'waiting' || mine.until <= now() || turn >= 10) return askAnswer(mine, now()); await pause(2000);
        }
      },
    };
  }

  const json = (body: unknown, code = 200) => Response.json(body, { status: code, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  async function approved(site: string, owner: string, wanted: Change, at: unknown, signature: unknown) {
    if (typeof at !== 'number' || typeof signature !== 'string' || !/^0x[0-9a-f]{130}$/i.test(signature)) throw new HttpError(403, 'This change needs your approval.');
    if (!Number.isInteger(at) || Math.abs(now() - at) > APPROVAL_MS) throw new HttpError(403, 'That approval has expired. Try again.');
    const text = approvalText(site, owner, wanted, at);
    const signer = await recoverMessageAddress({ message: text, signature: signature as Hex }).catch(() => '');
    if (signer.toLowerCase() !== owner.toLowerCase()) throw new HttpError(403, 'The approval did not come from this wallet.');
    if (!await store.once(await fingerprint(`approval ${text}`), owner.toLowerCase(), at + 2 * APPROVAL_MS)) throw new HttpError(403, 'That approval was already used. Try again.');
  }
  const readLimits = (value: unknown): Limits => { const l = value as Record<string, unknown>; return { perPack: Number(l.perPack), perTrade: Number(l.perTrade), perDay: Number(l.perDay) }; };
  /** Keeps only the known fields, already tidied, so that what is signed is exactly what is done. */
  function readChange(value: unknown): Change {
    const c = (value ?? {}) as Record<string, unknown>;
    switch (c.do) {
      case 'open': case 'pause': case 'resume': case 'refill': case 'delete': return { do: c.do };
      case 'limits': return { do: 'limits', ...readLimits(c) };
      case 'approve': return { do: 'approve', id: String(c.id).slice(0, 20), text: String(c.text).slice(0, 200), ...(c.limits ? { limits: readLimits(c.limits) } : {}) };
      case 'save-wallet': { const address = typeof c.address === 'string' ? c.address.trim() : ''; refuseSecret(address); return { do: 'save-wallet', name: cleanName(c.name), address: address.slice(0, 100) }; }
      case 'connect': return { do: 'connect', name: cleanName(c.name) };
      case 'remove-wallet': case 'disconnect': case 'decline': return { do: c.do, id: String(c.id).slice(0, 20) };
      default: throw new HttpError(400, 'Unknown change.');
    }
  }

  async function api(request: Request): Promise<Response | null> {
    const url = new URL(request.url); if (url.pathname !== WALLET_API) return null;
    try {
      const from = request.headers.get('origin'); if (from && from !== url.origin) throw new HttpError(403, 'Not allowed from another website.');
      const token = request.headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
      const session = TOKEN.test(token) ? await store.link(await fingerprint(token)) : null, id = session?.kind === 'session' ? session.wallet : null;
      if (request.method === 'GET') {
        if (!id) throw new HttpError(401, 'Open your agent wallet again.');
        const row = await store.get(id); if (!row) throw new HttpError(404, 'This agent wallet does not exist any more.');
        return json({ wallet: view(readDoc(row.doc), now(), await prices()) });
      }
      if (request.method !== 'POST') throw new HttpError(405, 'Not supported.');
      const text = await request.text(); if (text.length > 4000) throw new HttpError(413, 'Too large.');
      let body: { change?: unknown; owner?: unknown; at?: unknown; signature?: unknown }; try { body = JSON.parse(text); } catch { throw new HttpError(400, 'Not readable.'); }
      const wanted = readChange(body?.change), site = url.host;
      if (wanted.do === 'open') {
        if (typeof body.owner !== 'string' || !isAddress(body.owner, { strict: false })) throw new HttpError(400, 'Choose a wallet first.');
        const owner = body.owner.toLowerCase(); await approved(site, owner, wanted, body.at, body.signature);
        await store.create(owner, JSON.stringify(emptyWallet(owner, now())));
        const made = newToken(); await store.addLink(await fingerprint(made), { wallet: owner, kind: 'session', ref: '' }, now() + SESSION_MS);
        return json({ session: made, wallet: view(readDoc((await store.get(owner))!.doc), now(), await prices()) });
      }
      if (!id) throw new HttpError(401, 'Open your agent wallet again.');
      if (wanted.do === 'delete') { await store.remove(id); return json({ deleted: true }); }
      const row = await store.get(id); if (!row) throw new HttpError(404, 'This agent wallet does not exist any more.');
      const signed = needsApproval(wanted, readDoc(row.doc).limits); if (signed) await approved(site, id, wanted, body.at, body.signature);
      const run = wanted.do === 'approve' ? await carryOut(id, wanted.id) : undefined;
      const { answer, doc } = await change(id, null, doc => {
        // Limits may have been lowered on another device since the check above.
        if (!signed && needsApproval(wanted, doc.limits)) throw new HttpError(403, 'This change needs your approval.');
        switch (wanted.do) {
          case 'limits': setLimits(doc, wanted, now()); return;
          case 'approve': {
            const ask = openAsk(doc, wanted.id, now()); if (ask.text !== wanted.text) throw new HttpError(409, 'This request changed. Look at it again.');
            note(doc, { at: now(), by: 'You', kind: 'rules', text: `Said yes: ${ask.text}` }); if (wanted.limits) setLimits(doc, wanted.limits, now()); closeAsk(doc, ask, run!(doc)); return;
          }
          case 'decline': { const ask = openAsk(doc, wanted.id, now()); closeAsk(doc, ask, null); note(doc, { at: now(), by: 'You', kind: 'rules', text: `Said no: ${ask.text}` }); return; }
          case 'save-wallet': saveWallet(doc, wanted.name, wanted.address, now()); return;
          case 'remove-wallet': { const gone = doc.saved.find(s => s.id === wanted.id); if (gone) { doc.saved = doc.saved.filter(s => s !== gone); note(doc, { at: now(), by: 'You', kind: 'rules', text: `Removed the wallet ${gone.name}` }); } return; }
          case 'connect': return addAgent(doc, wanted.name, now()).id;
          case 'disconnect': { const gone = doc.agents.find(a => a.id === wanted.id); if (gone) { doc.agents = doc.agents.filter(a => a !== gone); note(doc, { at: now(), by: 'You', kind: 'rules', text: `Disconnected ${gone.name}` }); } return; }
          case 'pause': case 'resume': doc.paused = wanted.do === 'pause'; note(doc, { at: now(), by: 'You', kind: 'rules', text: doc.paused ? 'Paused all agents' : 'Let agents spend again' }); return;
          case 'refill': doc.balance = START_CENTS; for (const [coin, units] of Object.entries(START_COINS) as [Coin, number][]) doc.coins[coin] = Math.max(doc.coins[coin] ?? 0, units); note(doc, { at: now(), by: 'You', kind: 'rules', text: `Refilled the practice money to ${usd(START_CENTS)}` }); return;
        }
      });
      if (wanted.do === 'disconnect') await store.dropAgent(id, wanted.id);
      let connection: string | undefined;
      if (wanted.do === 'connect') { connection = newToken(); await store.addLink(await fingerprint(connection), { wallet: id, kind: 'agent', ref: answer as string }, now() + AGENT_MS); }
      return json({ wallet: view(doc, now(), await prices()), ...(connection ? { connection } : {}) });
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      if (error instanceof Refusal) return json({ error: error.message }, 422);
      return json({ error: 'Something went wrong. Nothing was changed.' }, 500);
    }
  }
  return { api, agent };
}
export type Wallets = ReturnType<typeof createWallets>;
