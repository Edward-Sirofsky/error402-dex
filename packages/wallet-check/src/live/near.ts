// The 402 extension in this browser. It is asked in the same words as the 402 app on a phone, only without our server in
// between: a small script of the extension passes the messages on. The page can only ask. The extension looks up its own price,
// checks everything itself and needs its owner's yes, in a window of its own.
import { useSyncExternalStore } from 'react';
import { getAddress } from 'viem';
import { newId, type Reply } from '../../../pair/src/pair';
import { ONE, readToPage, toWallet, type ToWallet } from '../../../pair/src/near';
import { SwapError, type ChainId } from '../../../markets/src/types';
import { PHONE_ICON, phoneProvider, phoneWallet, type Phone, type Words } from './phone';
import type { Provider } from '../wallet';
import type { Wallet } from './engines';

export type NearState = { at: 'none' } | { at: 'here' } | { at: 'on'; evm: `0x${string}`; solana: string };
type Said = Extract<Reply, { do: 'sent' | 'done' | 'no' }>;
type Tools = { page: Pick<Window, 'addEventListener' | 'postMessage'>; origin: string; random: (n: number) => Uint8Array; /** How long the owner may think about it, and how long a silent question may take. */ patience?: number; quick?: number };
export const NEAR_GONE = '402 is not connected to this website any more. Connect it again.';
export function createNear({ page, origin, random, patience = 180_000, quick = 4000 }: Tools) {
  // Only answers with the number of this very page count.
  const id = newId(random), listeners = new Set<() => void>(), ends = new Set<() => void>(), waiting = new Map<number, (said: Said | null) => void>(); let state: NearState = { at: 'none' }, n = ONE, hello: ((r: Extract<Reply, { do: 'hello' }> | Extract<Reply, { do: 'no' }> | null) => void) | null = null, joining: Promise<boolean> | null = null;
  const set = (next: NearState) => { state = next; for (const tell of [...listeners]) tell(); }, say = (what: ToWallet) => page.postMessage(toWallet(id, what), origin);
  const over = () => { if (state.at !== 'on') return; set({ at: 'here' }); for (const tell of [...waiting.values()]) tell(null); waiting.clear(); for (const tell of [...ends]) tell(); };
  page.addEventListener('message', e => {
    if (e.source !== page || e.origin !== origin) return; const m = readToPage(e.data); if (!m) return; const { say: s } = m;
    // These two also come without being asked for: the extension is there, or its owner has disconnected this website.
    if (s.do === 'here') { if (state.at === 'none') set({ at: 'here' }); return; } if (s.do === 'gone') { over(); return; } if (m.id !== id) return;
    if (s.do === 'hello') hello?.(s); else if (s.do === 'no' && s.n === ONE) hello?.(s); else waiting.get(s.n)?.(s);
  });
  say({ do: 'here' });
  async function join(silent: boolean): Promise<boolean> {
    const r = await new Promise<Parameters<NonNullable<typeof hello>>[0]>(ok => { const timer = setTimeout(() => ok(null), silent ? quick : patience); hello = said => { clearTimeout(timer); ok(said); }; say({ do: 'connect', silent }); }); hello = null;
    if (r?.do === 'hello') { set({ at: 'on', evm: getAddress(r.evm), solana: r.solana }); return true; }
    if (silent) return false; throw new SwapError(!r ? 'Nobody answered in 402. Try again.' : r.closed ? 'You said no in 402.' : r.say);
  }
  return { get: () => state, listen: (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; },
    /** Silent: only when the owner has already allowed this website. */
    async connect(silent: boolean): Promise<boolean> { if (state.at === 'on') return true; if (state.at === 'none') return false; if (joining) { const ok = await joining.catch(() => false); if (ok || silent) return ok; } try { return await (joining = join(silent)); } finally { joining = null; } },
    /** Asks for something. `sent` is called once the owner said yes and it is on its way. Null: nobody knows what became of it. */
    async request(what, sent) {
      if (state.at !== 'on') throw new SwapError(NEAR_GONE); if (waiting.size) throw new SwapError('Finish the open request in 402 first.'); const mine = ++n;
      try { return await new Promise(ok => {
        const done = (r: Extract<Reply, { do: 'done' | 'no' }> | null) => { clearTimeout(timer); ok(r); }; let timer = setTimeout(() => { say({ do: 'ask', ask: { do: 'drop', n: mine } }); timer = setTimeout(() => ok(null), 20_000); }, patience);
        waiting.set(mine, r => { if (r?.do === 'sent') { clearTimeout(timer); sent(r.id); } else done(r); }); say({ do: 'ask', ask: { ...what, n: mine } });
      }); } finally { waiting.delete(mine); }
    },
    close() { if (state.at !== 'on') return; say({ do: 'leave' }); over(); }, ended: (tell: () => void) => { ends.add(tell); return () => { ends.delete(tell); }; },
  } satisfies Pick<Phone, 'request' | 'close' | 'ended'> & Record<string, unknown>;
}
export type Near = ReturnType<typeof createNear>;
let own: Near | undefined;
export const near = (): Near => own ??= createNear({ page: window, origin: location.origin, random: n => crypto.getRandomValues(new Uint8Array(n)) });
const NONE: NearState = { at: 'none' };
export const useNear = (): NearState => useSyncExternalStore(tell => near().listen(tell), () => near().get(), () => NONE);

export const NEAR_NAME = '402 in your browser', NEAR_ICON = PHONE_ICON;
/** Its page in the Chrome Web Store, once it has one. */
export const NEAR_STORE: string | null = null;
const WORDS: Words = { name: NEAR_NAME, icon: NEAR_ICON, place: '402', refused: 'You said no in 402, so nothing was sent.', silent: '402', look: 'Look at Activity in 402 before you try again.' };
export const nearWallet = (chain: ChainId, p: Near = near()): Wallet | null => phoneWallet(chain, p, WORDS);
/** What the test network's page sees as a wallet. */
export const nearProvider = (p: Near = near()): Provider => phoneProvider(p, WORDS);
