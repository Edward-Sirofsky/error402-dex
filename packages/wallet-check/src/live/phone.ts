// The 402 wallet on a phone, connected by scanning a code on this page. The page can only ask: the phone looks up its own
// price, checks everything itself and needs its owner's yes. Kept for this browser tab, so a reload does not end it.
import { useSyncExternalStore } from 'react';
import { getAddress, type Hex } from 'viem';
import { createLine, send, type Kept as LineKept, type Line, type Send } from '../../../pair/src/line';
import { agree, appLink, newId, newKeys, PAIR_MS, pairLink, readReply, SCAN_MS, token, unseal, type Ask, type Random, type Reply } from '../../../pair/src/pair';
import { SwapError, type ChainId, type Quote } from '../../../markets/src/types';
import { MARK } from '../mark';
import type { Provider } from '../wallet';
import type { Result, Step, Wallet } from './engines';

export type PhoneState = { at: 'off'; problem?: string } | { at: 'code'; link: string; app: string } | { at: 'on'; evm: `0x${string}`; solana: string };
type Kept = { line: LineKept; evm: string; solana: string; since: number; /** The number of the last question, and whether it is still open. */ n: number; open: boolean };
type Question = Ask extends infer A ? A extends { n: number } ? Omit<A, 'n'> : never : never;
type Answer = Extract<Reply, { do: 'sent' | 'done' | 'no' }>;
type Tools = { site: () => string; storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>; random: Random; ask?: Send; later?: (ms: number) => Promise<void>; now?: () => number; /** How long the owner may think about it. */ patience?: number };
const KEY = 'error402-phone';
export const GONE = 'The connection to your phone has ended.';
const LOOK = 'Look at Activity in 402 on your phone before you try again.';

export function createPhone({ site, storage, random, ask = send, later = ms => new Promise(done => setTimeout(done, ms)), now = Date.now, patience = 180_000 }: Tools) {
  let state: PhoneState = { at: 'off' }, line: Line | null = null, kept: Kept | null = null, showing = 0; const listeners = new Set<() => void>(), ends = new Set<() => void>(), waiting = new Map<number, (answer: Answer | null) => void>();
  const set = (next: PhoneState) => { state = next; for (const tell of [...listeners]) tell(); };
  const keep = () => { try { if (kept) storage().setItem(KEY, JSON.stringify(kept)); else storage().removeItem(KEY); } catch { /* It then lasts as long as the page. */ } };
  const over = () => { line = null; kept = null; keep(); set({ at: 'off', problem: GONE }); for (const tell of [...waiting.values()]) tell(null); waiting.clear(); for (const tell of [...ends]) tell(); };
  function hold(next: Kept) {
    kept = next; keep(); line = createLine({ kept: next.line, random, ask, later, onKept: keep, onEnd: over, onMail: said => { const r = readReply(said); if (r && r.do !== 'hello') waiting.get(r.n)?.(r); } }); line.start();
    set({ at: 'on', evm: getAddress(next.evm), solana: next.solana });
    // The page was closed while a question was open. Nobody waits for that answer any more, so the phone may forget it.
    if (next.open) { next.open = false; void line.say({ do: 'drop', n: next.n }).catch(() => {}); }
  }
  /** Shows a code and waits until a phone has scanned it. A code that got too old is replaced by itself. */
  async function show(): Promise<void> {
    const mine = ++showing; if (state.at === 'on') return; if (state.at === 'code' || state.problem) set({ at: 'off' });
    while (mine === showing) {
      const id = newId(random), me = token(random), keys = newKeys(random), home = site(), end = now() + SCAN_MS;
      try { await ask(home, me, '', { do: 'open', id }); } catch (error) { if (mine === showing) set({ at: 'off', problem: (error as Error).message }); return; }
      if (mine !== showing) return; set({ at: 'code', link: pairLink(home, id, keys.open), app: appLink(id, keys.open) });
      while (mine === showing && now() < end) try {
        const { mail, key, closed } = await ask<{ mail: { n: number; box: string } | null; key: string | null; closed: boolean }>(home, me, `?id=${id}&after=0&wait=1`); if (mine !== showing) return; if (closed) break; if (!mail || !key) continue;
        const shared = agree(keys.secret, key, id), hello = readReply(unseal(shared, id, 'phone', 1, mail.box)); if (hello?.do !== 'hello') break;
        showing++; hold({ line: { site: home, id, side: 'web', token: me, keys: shared, out: 0, in: 1 }, evm: hello.evm, solana: hello.solana, since: now(), n: 0, open: false }); return;
      } catch (error) { if ([403, 404, 410].includes((error as { status?: number }).status ?? 0)) break; await later(2000); }
    }
  }
  const hide = () => { showing++; if (state.at !== 'on') set({ at: 'off' }); };
  /** Asks the phone for something. `sent` is called once the owner said yes and it is on its way. Null: nobody knows what became of it. */
  async function request(what: Question, sent: (id?: string) => void): Promise<Extract<Reply, { do: 'done' | 'no' }> | null> {
    if (!line || !kept) throw new SwapError(GONE); if (waiting.size) throw new SwapError('Finish the open request on your phone first.');
    const n = ++kept.n, talk = line; let gone = false; kept.open = true; keep();
    try {
      return await new Promise((ok, no) => {
        let timer = setTimeout(() => { // No answer. Taking the question back tells for sure whether it was still open.
          void talk.say({ do: 'drop', n }).catch(() => {}); timer = setTimeout(() => ok(null), 20_000); }, patience);
        const done = (r: Extract<Reply, { do: 'done' | 'no' }> | null) => { clearTimeout(timer); ok(r); };
        waiting.set(n, r => { if (r?.do === 'sent') { gone = true; clearTimeout(timer); sent(r.id); } else if (r) done(r); else if (gone) done(null); else done(null); });
        talk.say({ ...what, n }).catch(error => { clearTimeout(timer); no(new SwapError(`${(error as Error).message} Nothing was sent.`)); });
      });
    } finally { waiting.delete(n); if (kept?.n === n) { kept.open = false; keep(); } }
  }
  try { const old = JSON.parse(storage().getItem(KEY) ?? 'null') as Kept | null; if (old?.line?.id && now() - old.since < PAIR_MS) hold(old); } catch { /* Nothing kept, or not readable. */ }
  return { get: () => state, listen: (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; }, show, hide, request, close: () => line?.close(), ended: (tell: () => void) => { ends.add(tell); return () => { ends.delete(tell); }; } };
}
export type Phone = ReturnType<typeof createPhone>;
let own: Phone | undefined;
export const phone = (): Phone => own ??= createPhone({ site: () => location.origin, storage: () => sessionStorage, random: n => crypto.getRandomValues(new Uint8Array(n)) });
const OFF: PhoneState = { at: 'off' };
export const usePhone = (): PhoneState => useSyncExternalStore(tell => phone().listen(tell), () => phone().get(), () => OFF);

export const PHONE_NAME = '402 on your phone';
export const PHONE_ICON = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#0b1220"/><path fill="#6fb2f7" d="${MARK.cold}"/><path fill="#f0b45c" d="${MARK.hot}"/></svg>`)}`;
/** Who is asked, and what this page calls it. The 402 extension in the same browser answers in the same way (near.ts). */
export type Asked = Pick<Phone, 'request' | 'close' | 'ended'> & { get: () => PhoneState | { at: 'none' | 'here' } };
export type Words = { name: string; icon: string; place: string; refused: string; silent: string; look: string };
const PHONE: Words = { name: PHONE_NAME, icon: PHONE_ICON, place: '402 on your phone', refused: 'You said no on your phone, so nothing was sent.', silent: 'Your phone', look: LOOK };
/** A swap on a main network. The page only says which coins and how much. */
export const swapOnPhone = (p: Asked, words: Words = PHONE) => async (quote: Quote, onStep: (step: Step) => void): Promise<Result> => {
  let id: string | undefined; onStep('signing');
  const r = await p.request({ do: 'swap', chain: quote.chain, from: quote.from.id, to: quote.to.id, input: quote.input.toString(), slippageBps: quote.slippageBps }, i => { id = i; onStep('sending'); });
  if (!r) throw new SwapError(`${words.silent} did not say what became of this swap. ${words.look}`, true, id);
  if (r.do === 'no') throw new SwapError(r.closed ? words.refused : r.say, !!r.sent, r.id);
  return { id: r.id, paid: r.paid ? BigInt(r.paid) : quote.input, received: r.received ? BigInt(r.received) : null };
};
export function phoneWallet(chain: ChainId, p: Asked = phone(), words: Words = PHONE): Wallet | null {
  const s = p.get(); if (s.at !== 'on') return null;
  const same = { name: words.name, icon: words.icon, watch: (changed: (address: string | null) => void) => p.ended(() => changed(null)), close: () => p.close(), phone: swapOnPhone(p, words) }, no = async (): Promise<never> => { throw new SwapError(`${words.place} cannot do this from the website yet. Use another wallet for it.`); };
  return chain === 'solana' ? { chain, ...same, address: s.solana, sign: no } : { chain, ...same, address: s.evm, provider: { request: no } as unknown as Provider };
}
/** What the test network's page sees as a wallet. Everything there is worth nothing, so the phone takes ordinary steps from it. */
export function phoneProvider(p: Asked = phone(), words: Words = PHONE): Provider {
  const fail = (code: number, message: string) => Object.assign(new Error(message), { code }), ended = new Map<() => void, () => void>();
  return { on: (event: string, fn: () => void) => { if (event === 'accountsChanged') ended.set(fn, p.ended(fn)); }, removeListener: (_event: string, fn: () => void) => { ended.get(fn)?.(); ended.delete(fn); },
    request: (async ({ method, params }: { method: string; params?: unknown }): Promise<unknown> => {
      const s = p.get(); if (s.at !== 'on') throw fail(4100, GONE); if (method === 'eth_chainId') return '0xdee1'; if (method === 'eth_accounts' || method === 'eth_requestAccounts') return [s.evm]; if (method === 'wallet_switchEthereumChain') return null;
      if (method !== 'eth_sendTransaction') throw fail(4200, `${words.place} cannot do this from the website yet.`);
      const t = (params as { from: string; to: string; data?: Hex; value?: Hex; gas?: Hex }[])[0]!; if (getAddress(t.from) !== s.evm || !t.gas) throw fail(-32602, 'This request does not fit this wallet.');
      return new Promise((ok, no) => { p.request({ do: 'test', to: t.to, data: t.data ?? '0x', value: BigInt(t.value ?? 0).toString(), gas: BigInt(t.gas!).toString() }, id => { if (id) ok(id); }).then(r => r?.do === 'done' ? ok(r.id) : r?.sent && r.id ? ok(r.id) : no(!r || r.sent ? new Error(`${words.silent} did not say what became of it. ${words.look}`) : fail(r.closed ? 4001 : 4200, r.say)), error => no(fail(4100, (error as Error).message))); });
    }) as Provider['request'] };
}
