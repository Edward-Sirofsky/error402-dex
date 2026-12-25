// The connection to our website, started by scanning the code on its screen. The website learns the public addresses and can
// ask for things. It can never sign: every question is shown here with this app's own price, and needs the owner's yes.
// Nothing about a connection is stored on the phone. It ends when the app is closed for good, or after twelve hours.
import { createLine, PairError, send, type Line, type Send } from '../../../../packages/pair/src/line';
import { agree, newKeys, readAsk, seal, token, type Ask, type Code, type Random, type Reply } from '../../../../packages/pair/src/pair';
import { store } from './store';

export type Question = Exclude<Ask, { do: 'drop' }>;
export type LinkState = { at: 'off' | 'joining' | 'on'; host: string; since: number; asks: Question[]; /** Why it ended, when the owner did not end it. */ ended: string | null };
const OFF: LinkState = { at: 'off', host: '', since: 0, asks: [], ended: null }, MOST_OPEN = 5;
export function createLink({ random, ask = send, later, now = Date.now }: { random: Random; ask?: Send; later?: (ms: number) => Promise<void>; now?: () => number }) {
  const state = store<LinkState>(OFF); let line: Line | null = null, owner = '', turn = 0; const taken = new Set<number>(), seen = new Set<number>();
  const tell = (what: Reply) => { void line?.say(what).catch(() => {}); }, without = (n: number) => state.get().asks.filter(a => a.n !== n);
  const stop = (ended: string | null) => { turn++; const old = line; line = null; owner = ''; taken.clear(); seen.clear(); old?.close(); state.set({ ...OFF, ended }); };
  function hear(raw: unknown) {
    const a = readAsk(raw); if (!a) return;
    if (a.do === 'drop') { // Taken back. When the owner already said yes, it goes on and is answered as usual.
      if (taken.has(a.n) || !state.get().asks.some(x => x.n === a.n)) return; state.set({ asks: without(a.n) }); tell({ do: 'no', n: a.n, say: 'Nobody answered on the phone in time.', closed: true }); return;
    }
    if (seen.has(a.n)) return; seen.add(a.n); if (state.get().asks.length >= MOST_OPEN) { tell({ do: 'no', n: a.n, say: 'Too many questions at once.' }); return; } state.set({ asks: [...state.get().asks, a] });
  }
  return { state,
    async connect(code: Code, me: { evm: string; solana: string }): Promise<void> {
      stop(null); const mine = ++turn, who = token(random), keys = newKeys(random); state.set({ at: 'joining', host: code.site.replace(/^https?:\/\//, '') });
      try {
        const shared = agree(keys.secret, code.key, code.id); await ask(code.site, who, '', { do: 'join', id: code.id, key: keys.open, box: seal(random, shared, code.id, 'phone', 1, { do: 'hello', evm: me.evm, solana: me.solana } satisfies Reply) });
        const next: Line = createLine({ kept: { site: code.site, id: code.id, side: 'phone', token: who, keys: shared, out: 1, in: 0 }, random, ask, ...(later ? { later } : {}), onMail: m => { if (line === next) hear(m); }, onEnd: () => { if (line === next) { line = null; stop('The website ended the connection.'); } } });
        if (mine !== turn) { next.close(); return; } line = next; owner = me.evm; state.set({ at: 'on', since: now() }); next.start();
      } catch (error) { if (mine !== turn) return; stop(null); const { status } = error as PairError; throw new PairError(status === 404 || status === 410 ? 'This code is too old. Close it on the website and open a new one.' : status === 409 ? 'Another phone already used this code. Open a new one on the website.' : error instanceof PairError ? error.message : 'This code did not work. Open a new one on the website.', status); }
    },
    /** The owner said yes. False when the website took the question back a moment earlier. */
    take(n: number): boolean { if (!line || !state.get().asks.some(a => a.n === n)) return false; taken.add(n); return true; },
    /** `sent` is said while it is still on its way, and one of the others ends the question. */
    answer(reply: Exclude<Reply, { do: 'hello' }>): void { tell(reply); if (reply.do !== 'sent') { taken.delete(reply.n); state.set({ asks: without(reply.n) }); } },
    close: () => stop(null),
    /** Another wallet, or none any more: the old addresses are not shared any longer. */
    only(evm: string | null): void { if (owner && evm !== owner) stop(null); },
    pause() { line?.pause(); }, resume() { line?.start(); }, quiet() { if (state.get().ended) state.set({ ended: null }); },
  };
}
export type Link = ReturnType<typeof createLink>;
