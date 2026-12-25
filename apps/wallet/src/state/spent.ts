// How far this wallet is on the way to the Ember look. It is the same count as on the website: real swaps and real card
// packs, added up by our server from what the networks say. The server only gets the public addresses.
import { useSyncExternalStore } from 'react';
import { createSpent, type Spent } from '../../../../packages/spending/src/progress';
import { SPENT_API } from '../../../../packages/spending/src/rules';
import { SITE } from '../net/site';
import { session, setLook } from './session';
export const spent = createSpent({
  storage: () => localStorage, now: Date.now, wait: (run, ms) => { const t = setTimeout(run, ms); return () => clearTimeout(t); },
  ask: async (query, body) => { const r = await fetch(SITE + SPENT_API + (query && `?${query}`), { cache: 'no-store', signal: AbortSignal.timeout(20_000), ...(body ? { method: 'POST', body, headers: { 'content-type': 'application/json' } } : {}) }); return { status: r.status, body: await r.json().catch(() => null) }; },
});
/** A look that is not earned is never shown. */
const fair = () => { if (session.get().look === 'ember' && !spent.get().open) setLook('dark'); }; fair(); spent.listen(fair);
let seen = ''; const meet = () => { const { me } = session.get(); if (session.get().phase === 'welcome' && seen) spent.forget(); if (!me) { if (session.get().phase === 'welcome') seen = ''; return; } if (seen === me.evm) return; seen = me.evm; spent.seen(me.evm); spent.seen(me.solana); void spent.check(); void spent.send(); }; session.listen(meet);
export const useSpent = (): Spent => useSyncExternalStore(spent.listen, spent.get, spent.get);
