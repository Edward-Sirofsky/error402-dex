// Tells the server which connected wallet opened a pack, for campaigns that ask about it (see gifts/src/wallet-rips.ts).
// The opening never waits for this. A report that does not arrive is kept in this browser and sent again.
import { LATE_MS, MAX_REPORT, OPENED_API } from '../../../gifts/src/gift';
import type { Opening } from './Results';
import type { Phase } from './common';

/** The packs of this opening that are open by now. Watching a pull again opens nothing. */
export function openPacks(opening: Pick<Opening, 'rips' | 'at' | 'replay'> | null, phase: Phase): string[] {
  if (!opening || opening.replay) return [];
  return (phase === 'tally' ? opening.rips : phase === 'facedown' || phase === 'turning' || phase === 'shown' ? opening.rips.slice(0, opening.at + 1) : []).map(r => r.key);
}

export const PLACE = 'error402-unsent-rips';
type Report = { id: string; pack: string; wallet: string; at: number };
type Tools = { storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>; post: (body: string) => Promise<number>; wait: (run: () => void, ms: number) => () => void; now: () => number };

export function createReporter({ storage, post, wait, now }: Tools) {
  let list: Report[] = [], stored = true, busy = false, failed = 0, stop = () => {};
  const valid = (r: Report | null) => !!r && typeof r.id === 'string' && typeof r.pack === 'string' && typeof r.wallet === 'string' && typeof r.at === 'number' && now() - r.at < LATE_MS;
  function read(): Report[] {
    // Read again every time, because another tab may have added or sent something.
    if (stored) try { const kept = JSON.parse(storage().getItem(PLACE) ?? '[]') as Report[]; list = Array.isArray(kept) ? kept : []; } catch { list = []; }
    return list = list.filter(valid);
  }
  // Private browsing may refuse to store anything: then the list lasts as long as the page.
  function write(next: Report[]) { list = next; try { stored = true; if (next.length) storage().setItem(PLACE, JSON.stringify(next)); else storage().removeItem(PLACE); } catch { stored = false; } }
  async function send(): Promise<void> {
    if (busy) return; stop(); const all = read(), some = all.filter(r => r.wallet === all[0]!.wallet).slice(0, MAX_REPORT); if (!some.length) return;
    busy = true;
    const status = await post(JSON.stringify({ wallet: some[0]!.wallet, opened: some.map(r => ({ id: r.id, pack: r.pack, ago: Math.max(0, now() - r.at) })) })).catch(() => 0);
    busy = false;
    // 400 means that it will never be accepted. Everything else can still work out later.
    if (status !== 200 && status !== 400) { stop = wait(() => void send(), Math.min(60_000, 2000 * 2 ** failed++)); return; }
    failed = 0; write(read().filter(r => !some.some(s => s.id === r.id && s.wallet === r.wallet))); return send();
  }
  return { send, add(wallet: string, pack: string, ids: string[]) { write([...read(), ...ids.map(id => ({ id, pack, wallet, at: now() }))]); void send(); } };
}
export const ripReport = createReporter({
  storage: () => localStorage, now: Date.now, wait: (run, ms) => { const t = setTimeout(run, ms); return () => clearTimeout(t); },
  post: async body => (await fetch(OPENED_API, { method: 'POST', body, headers: { 'content-type': 'application/json' }, keepalive: true })).status,
});
