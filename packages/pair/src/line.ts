// One end of a connection, the same code on both sides. It numbers and seals what it sends, opens what arrives in order, and
// keeps asking for more. `kept` is everything needed to go on after a page was reloaded.
import { MAX_MAILS, PAIR_API, seal, unseal, type Keys, type Random, type Side } from './pair.js';

export class PairError extends Error { constructor(message: string, readonly status = 0) { super(message); } }
export type Send = <T>(site: string, token: string, query: string, body?: object, signal?: AbortSignal) => Promise<T>;
export const send: Send = async <T>(site: string, token: string, query: string, body?: object, signal?: AbortSignal): Promise<T> => {
  const r = await fetch(`${site}${PAIR_API}${query}`, { method: body ? 'POST' : 'GET', cache: 'no-store', headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: signal ?? AbortSignal.timeout(30_000) }).catch(() => null);
  const data = await r?.json().catch(() => null) as (T & { error?: string }) | null; if (!r || !data) throw new PairError('No connection. Check your internet and try again.'); if (!r.ok) throw new PairError(data.error ?? 'The connection is not working right now.', r.status); return data;
};
export type Kept = { site: string; id: string; side: Side; token: string; keys: Keys; /** How many were sent, and how many were read. */ out: number; in: number };
export type Line = { kept: Kept; say: (what: unknown) => Promise<void>; start: () => void; pause: () => void; close: () => void };
export function createLine({ kept, random, onMail, onEnd, onKept, ask = send, later = ms => new Promise(done => setTimeout(done, ms)) }: { kept: Kept; random: Random; onMail: (say: unknown) => void; onEnd: () => void; onKept?: (kept: Kept) => void; ask?: Send; later?: (ms: number) => Promise<void> }): Line {
  let running = 0, over = false, stop: AbortController | null = null, queue: Promise<unknown> = Promise.resolve(); const other: Side = kept.side === 'web' ? 'phone' : 'web', end = () => { if (over) return; over = true; running++; stop?.abort(); onEnd(); };
  async function loop(mine: number) {
    let failed = 0;
    while (mine === running && !over) try {
      stop = new AbortController(); const wait = stop, timer = setTimeout(() => wait.abort(), 35_000);
      const { mail, closed } = await ask<{ mail: { n: number; box: string } | null; closed: boolean }>(kept.site, kept.token, `?id=${kept.id}&after=${kept.in}&wait=1`, undefined, wait.signal).finally(() => clearTimeout(timer)); if (mine !== running || over) return; failed = 0;
      if (mail) { kept.in = mail.n; onKept?.(kept); const said = unseal(kept.keys, kept.id, other, mail.n, mail.box); if (said !== null) onMail(said); } else if (closed) end();
    } catch (error) {
      if (mine !== running || over) return; const { status } = error as PairError; if (status === 403 || status === 404 || status === 410) { end(); return; }
      await later(Math.min(15_000, 1000 * 2 ** failed++));
    }
  }
  return { kept,
    // One after another, because each box carries its number. A box that got no answer is sent again exactly as it was.
    say(what) {
      const run = async () => {
        if (over) throw new PairError('This connection has ended.', 410); const n = kept.out + 1; if (n > MAX_MAILS) { end(); throw new PairError('This connection is worn out. Scan a new code.', 429); } const box = seal(random, kept.keys, kept.id, kept.side, n, what);
        for (let i = 0; ; i++) try { await ask(kept.site, kept.token, '', { do: 'post', id: kept.id, n, box }); kept.out = n; onKept?.(kept); return; } catch (error) { const { status } = error as PairError; if (status === 404 || status === 410 || status === 409) { end(); throw error; } if (i >= 3) throw error; await later(700 * 2 ** i); }
      }, next = queue.then(run, run); queue = next.catch(() => {}); return next;
    },
    start() { if (!over) void loop(++running); }, pause() { running++; stop?.abort(); },
    close() { if (over) return; void ask(kept.site, kept.token, '', { do: 'close', id: kept.id }).catch(() => {}); end(); } };
}
