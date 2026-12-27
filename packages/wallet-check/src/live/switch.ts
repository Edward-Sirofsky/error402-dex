// What is switched on right now, asked from our own server (see markets/src/live.ts). No answer means closed.
import { useSyncExternalStore } from 'react';
import { CLOSED, LIVE_API, parseLive, type Live } from '../../../markets/src/live';
let now: Live = CLOSED, asked: Promise<Live> | null = null, at = 0, answered = false; const listeners = new Set<() => void>();
export function loadLive(fresh = false): Promise<Live> {
  if (asked && !fresh && Date.now() - at < 300_000) return asked;
  at = Date.now();
  return asked = fetch(LIVE_API, { cache: 'no-store', signal: AbortSignal.timeout(8000) }).then(r => r.ok ? r.json() : null).then(parseLive).catch(() => CLOSED).then(live => { if (!answered || JSON.stringify(live) !== JSON.stringify(now)) { answered = true; now = live; for (const tell of listeners) tell(); } return live; });
}
const listen = (tell: () => void) => { listeners.add(tell); void loadLive(); const timer = setInterval(() => { if (!document.hidden) void loadLive(true); }, 300_000); return () => { listeners.delete(tell); clearInterval(timer); }; };
export const liveNow = (): Live => now;
export const useLive = (): Live => useSyncExternalStore(listen, () => now, () => CLOSED);
/** False until our server has answered for the first time. Until then nothing is open, but nobody should read that it is closed either. */
export const useAnswered = (): boolean => useSyncExternalStore(listen, () => answered, () => false);
