// Takes the place of the website's own switch.ts: which chains can be swapped on right now, and our fee. No answer means closed.
import { useSyncExternalStore } from 'react';
import { CLOSED, LIVE_API, parseLive, readLive, type Live } from '../../../../packages/markets/src/live';
import { SITE } from './site';
/** A test build can bring its own setting for as long as the website does not answer this question yet. Never used once it does. */
const OWN: Live = process.env.EXPO_PUBLIC_TEST_SWAPS ? { ...readLive({ LIVE_SWAPS: process.env.EXPO_PUBLIC_TEST_SWAPS, ...(process.env.EXPO_PUBLIC_TEST_FEE ? { AVALANCHE_FEE: process.env.EXPO_PUBLIC_TEST_FEE } : {}) }), relay: false } : CLOSED;
let now: Live = OWN, asked: Promise<Live> | null = null, at = 0, answered = false; const listeners = new Set<() => void>();
export function loadLive(fresh = false): Promise<Live> {
  if (asked && !fresh && Date.now() - at < 300_000) return asked; at = Date.now();
  // The partner road to KyberSwap only serves the website itself, so the app always asks KyberSwap directly.
  return asked = fetch(SITE + LIVE_API, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(8000) }).then(r => r.ok && /json/.test(r.headers.get('content-type') ?? '') ? r.json() : null).then(raw => raw ? { ...parseLive(raw), relay: false } : OWN).catch(() => OWN).then(live => { if (!answered || JSON.stringify(live) !== JSON.stringify(now)) { answered = true; now = live; for (const tell of listeners) tell(); } return live; });
}
const listen = (tell: () => void) => { listeners.add(tell); void loadLive(); return () => { listeners.delete(tell); }; };
export const liveNow = (): Live => now;
export const useLive = (): Live => useSyncExternalStore(listen, () => now, () => now);
/** False until the website has answered for the first time. Until then nothing is open, but nobody should read that it is closed either. */
export const useAnswered = (): boolean => useSyncExternalStore(listen, () => answered, () => answered);
