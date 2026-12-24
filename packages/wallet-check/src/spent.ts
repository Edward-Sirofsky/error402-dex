// How far this browser's wallets are on the way to the Ember look. The server counts; this only says which payments to look
// at, and keeps asking until each one was looked at. Being unlocked is remembered, but the server has the last word.
import { useSyncExternalStore } from 'react';
import { cleanWallet, LATE_MS, MOST_WALLETS, readReport, readTotals, SPENT_API, sumOf, type Report, type Totals } from '../../spending/src/rules';

const WALLETS = 'error402-spenders', UNSENT = 'error402-unsent-spending', EMBER = 'error402-ember';
export type Spent = { totals: Totals | null; /** Dollars, over all wallets used here. */ total: number; open: boolean; /** Just unlocked, and not looked at yet. */ fresh: boolean; /** Payments that are still being checked. */ checking: number; failed: boolean };
type Tools = { storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>; ask: (query: string, body?: string) => Promise<{ status: number; body: unknown }>; wait: (run: () => void, ms: number) => () => void; now: () => number };
type Unsent = Report & { at: number };

export function createSpent({ storage, ask, wait, now }: Tools) {
  // Private browsing may refuse to store anything: then all of this lasts as long as the page.
  const memory = new Map<string, string>(), read = (key: string) => { try { return storage().getItem(key) ?? memory.get(key) ?? null; } catch { return memory.get(key) ?? null; } };
  const write = (key: string, value: string | null) => { if (value === null) memory.delete(key); else memory.set(key, value); try { if (value === null) storage().removeItem(key); else storage().setItem(key, value); } catch {} };
  const list = (key: string): unknown[] => { try { const kept = JSON.parse(read(key) ?? '[]') as unknown; return Array.isArray(kept) ? kept : []; } catch { return []; } };
  const wallets = () => [...new Set(list(WALLETS).map(cleanWallet))].filter(w => w !== null).slice(-MOST_WALLETS);
  const unsent = (): Unsent[] => (list(UNSENT) as Unsent[]).filter(r => readReport(r) && typeof r.at === 'number' && now() - r.at < LATE_MS);
  const kept = read(EMBER); let state: Spent = { totals: null, total: 0, open: kept !== null, fresh: kept === 'new', checking: unsent().length, failed: false }, busy = false, failures = 0, stop = () => {}, turn = 0;
  const listeners = new Set<() => void>(), set = (change: Partial<Spent>) => { state = { ...state, ...change }; for (const tell of listeners) tell(); };

  async function check(): Promise<void> {
    const mine = ++turn, answer = await ask(new URLSearchParams(wallets().map(w => ['wallet', w])).toString()).catch(() => null), totals = answer?.status === 200 ? readTotals(answer.body) : null; if (mine !== turn) return;
    if (!totals) { set({ failed: true }); return; }
    const total = sumOf(totals), open = total >= totals.goal, fresh = open && (state.fresh || !state.open); write(EMBER, open ? fresh ? 'new' : 'open' : null); set({ totals, total, open, fresh, failed: false });
  }
  async function send(): Promise<void> {
    if (busy) return; stop(); busy = true; let again = false, counted = false;
    for (const r of unsent()) {
      const answer = await ask('', JSON.stringify({ kind: r.kind, id: r.id, wallet: r.wallet })).catch(() => null), done = answer?.status === 200 && (answer.body as { state?: unknown } | null)?.state === 'counted';
      // These answers mean that it will never count. Everything else can still work out later.
      if (done || answer?.status === 400 || answer?.status === 409) write(UNSENT, JSON.stringify(unsent().filter(u => u.kind !== r.kind || u.id !== r.id))); else again = true; counted ||= done;
    }
    busy = false; set({ checking: unsent().length }); if (counted) { failures = 0; await check(); }
    if (again) stop = wait(() => void send(), Math.min(300_000, 3000 * 2 ** failures++));
  }
  return { get: () => state, listen: (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; }, check, send,
    /** A wallet that was connected here. Its spending counts, whichever network it is on. */
    seen(address: string) { const w = cleanWallet(address), all = wallets(); if (!w || all.includes(w)) return; write(WALLETS, JSON.stringify([...all, w].slice(-MOST_WALLETS))); void check(); },
    /** A real payment went through. */
    add(report: Report) { const r = readReport(report); if (!r) return; if (!unsent().some(u => u.kind === r.kind && u.id === r.id)) write(UNSENT, JSON.stringify([...unsent(), { ...r, at: now() }])); set({ checking: unsent().length }); void send(); },
    looked() { if (state.fresh) { write(EMBER, 'open'); set({ fresh: false }); } } };
}
export const spent = createSpent({
  storage: () => localStorage, now: Date.now, wait: (run, ms) => { const t = setTimeout(run, ms); return () => clearTimeout(t); },
  ask: async (query, body) => { const r = await fetch(SPENT_API + (query && `?${query}`), { cache: 'no-store', signal: AbortSignal.timeout(20_000), ...(body ? { method: 'POST', body, headers: { 'content-type': 'application/json' } } : {}) }); return { status: r.status, body: await r.json().catch(() => null) }; },
});
let started = false; const CLOSED = { ...spent.get(), open: false, fresh: false };
const listen = (tell: () => void) => { if (!started) { started = true; void spent.check(); void spent.send(); } return spent.listen(tell); };
export const useSpent = (): Spent => useSyncExternalStore(listen, spent.get, () => CLOSED);
