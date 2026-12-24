// The page's side of sponsored swaps. The server decides what is covered; the page only asks and reports.
import { useCallback, useEffect, useRef, useState } from 'react';
import { NO_OFFER, SPONSOR_API, type Offer, type Request, type Sponsor, type Status } from '../../../sponsors/src/rules';
import { SwapError, type Quote } from '../../../markets/src/types';

const wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
export async function askSponsors<T>(body: object, keepalive = false): Promise<T> {
  let response: Response; try { response = await fetch(SPONSOR_API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store', keepalive, signal: AbortSignal.timeout(25_000) }); } catch { throw new SwapError('The site did not answer. Check your connection and try again.'); }
  const answer = await response.json().catch(() => null) as (T & { error?: string }) | null; if (!response.ok || !answer) throw new SwapError(answer?.error ?? 'The site did not answer properly. Try again in a moment.'); return answer;
}
export function useOffer(on: boolean, wallet: string | undefined): { offer: Offer; load: () => void } {
  const [offer, setOffer] = useState(NO_OFFER), turn = useRef(0);
  const load = useCallback(() => { if (!on) return; const mine = ++turn.current; void fetch(`${SPONSOR_API}${wallet ? `?wallet=${wallet}` : ''}`, { cache: 'no-store', signal: AbortSignal.timeout(8000) }).then(r => r.ok ? r.json() as Promise<Offer> : null).then(o => { if (o && mine === turn.current && Array.isArray(o.sponsors)) setOffer(o); }, () => {}); }, [on, wallet]);
  useEffect(() => { load(); const timer = setInterval(() => { if (!document.hidden) load(); }, 60_000); return () => { turn.current++; clearInterval(timer); }; }, [load]);
  return { offer: on ? offer : NO_OFFER, load };
}
/** Sets the fee of this swap aside, or says why that is not possible. Nothing has been sent yet at this point. */
export const holdFee = async (s: Sponsor, q: Quote, wallet: string): Promise<string> => (await askSponsors<{ hold: string }>({ do: 'hold', id: s.id, wallet, from: q.from.id, to: q.to.id, input: q.input.toString(), output: q.output.toString() })).hold;
export const releaseFee = (hold: string): void => { void askSponsors({ do: 'release', hold }, true).catch(() => {}); };
/** Tells the server which transaction it was. Asked again a few times, because the network needs a moment to show it. */
export async function reportSwap(hold: string, tx: string): Promise<void> { for (let i = 0; i < 7; i++) { try { if ((await askSponsors<{ state: string }>({ do: 'swapped', hold, tx }, true)).state !== 'waiting') return; } catch (error) { if (!/did not answer/.test((error as Error).message)) return; } await wait(1500 * (i + 1)); } }

/** Requests this browser made. Whoever has the private link can see the request, so it stays here and is never sent along with anything else. */
const PLACE = 'error402-sponsor';
export type Kept = { key: string; /** The payment, written down the moment the wallet gave it out. */ tx?: string };
export const keptRequests = (): Kept[] => { try { const list = JSON.parse(localStorage.getItem(PLACE) ?? '[]') as Kept[]; return Array.isArray(list) ? list.filter(k => typeof k?.key === 'string') : []; } catch { return []; } };
export const keepRequest = (one: Kept): void => { try { localStorage.setItem(PLACE, JSON.stringify([{ ...keptRequests().find(k => k.key === one.key), ...one }, ...keptRequests().filter(k => k.key !== one.key)].slice(0, 12))); } catch { /* The link still works. */ } };
export type { Request, Status };
