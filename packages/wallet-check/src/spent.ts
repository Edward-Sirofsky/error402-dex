// How far this browser's wallets are on the way to the Ember look (see spending/src/progress.ts).
import { useSyncExternalStore } from 'react';
import { createSpent, type Spent } from '../../spending/src/progress';
import { SPENT_API } from '../../spending/src/rules';
export { createSpent, type Spent };

export const spent = createSpent({
  storage: () => localStorage, now: Date.now, wait: (run, ms) => { const t = setTimeout(run, ms); return () => clearTimeout(t); },
  ask: async (query, body) => { const r = await fetch(SPENT_API + (query && `?${query}`), { cache: 'no-store', signal: AbortSignal.timeout(20_000), ...(body ? { method: 'POST', body, headers: { 'content-type': 'application/json' } } : {}) }); return { status: r.status, body: await r.json().catch(() => null) }; },
});
let started = false; const CLOSED = { ...spent.get(), open: false, fresh: false };
const listen = (tell: () => void) => { if (!started) { started = true; void spent.check(); void spent.send(); } return spent.listen(tell); };
export const useSpent = (): Spent => useSyncExternalStore(listen, spent.get, () => CLOSED);
