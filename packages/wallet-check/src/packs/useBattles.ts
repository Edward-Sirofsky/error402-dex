// Everything a battle needs to know between the page and the arena: how it is set up, a private one that is waiting for
// friends, the one being played, and the ones already played on this device.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { battleUrl, botBattle, face, MAX_ROUNDS, newSeed, pot, toDeck, type Battle, type Decks } from '../../../battles/src/engine';
import type { Pack, Pull } from '../../../packs/src/types';
import type { PackSound } from './sound';

const KEYS = 'error402-battle-keys', PAST = 'error402-battles', OPEN = 'error402-battle-open', PAST_MAX = 8;
export type Fight = { battle: Battle; decks?: Decks; replay: boolean; /** When it starts, by this device's clock. */ from: number };
export type Record_ = { played: number; won: number; streak: number; past: { at: number; battle: Battle }[] };
const none: Record_ = { played: 0, won: 0, streak: 0, past: [] };
const recall = <T,>(key: string, store: () => Storage, or: T): T => { try { return JSON.parse(store().getItem(key) ?? 'null') as T ?? or; } catch { return or; } };
const keep = (key: string, value: unknown, store: () => Storage) => { try { store().setItem(key, JSON.stringify(value)); } catch { /* private browsing: it lasts as long as the page */ } };
/** Three, two, one: the packs take their places, then the count starts. */
const COUNT_MS = 3600;
const local = () => localStorage, session = () => sessionStorage;
const keyOf = (id: string | null) => id ? recall<Record<string, string>>(KEYS, local, {})[id] ?? '' : '';
const saveKey = (id: string, key: string) => keep(KEYS, Object.fromEntries([...Object.entries(recall<Record<string, string>>(KEYS, local, {})), [id, key]].slice(-20)), local);
export const mine = (b: Battle) => b.seats.findIndex(s => s.you);

type Answer = { battle: Battle; key?: string };
/** This device's clock minus the server's, in ms. An answer that waited, on its way or for a busy page, makes it look too large, so
 *  the smallest one seen is the closest. Without it, a friend whose page is still loading would count down a second behind. */
let ahead = Infinity;
function setClock(now: number, url: string, asked: number) {
  const arrived = performance.getEntriesByName(url).filter((e): e is PerformanceResourceTiming => e instanceof PerformanceResourceTiming && e.startTime >= asked && e.responseEnd > 0).at(-1);
  ahead = Math.min(ahead, (arrived ? performance.timeOrigin + arrived.responseEnd : Date.now()) - now);
}
async function ask(path: string, id: string | null, body?: object): Promise<Answer & { decks: Decks }> {
  const key = keyOf(id), asked = performance.now(), response = await fetch(`/api/battles${path}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) } }).catch(() => null);
  const data = await response?.json().catch(() => null) as (Answer & { decks: Decks; error?: string }) | null;
  if (!response?.ok || !data) throw new Error(data?.error ?? 'Private battles did not answer. Try again in a moment.');
  if (data.battle) setClock(data.battle.now, response.url, asked);
  if (data.key && data.battle.id) saveKey(data.battle.id, data.key);
  return data;
}
export const loadDecks = async (id: string) => (await ask(`?id=${id}&decks=1`, id)).decks;
async function history(code: string): Promise<Pull[]> { const r = await fetch(`/api/packs/pulls?pack=${code}`).catch(() => null), body = await r?.json().catch(() => null) as { data?: Pull[] } | null; if (!r?.ok || !body?.data) throw new Error('The pack data did not load. Try again in a moment.'); return body.data; }

/** The chosen packs, each kind once with how many there are of it, in the order they were first chosen. `name` says only what is needed to tell them apart. */
export function kinds(rounds: Pack[], packs: Pack[]): { pack: Pack; count: number; name: string }[] {
  const mixed = new Set(rounds.map(r => r.category)).size > 1;
  return [...new Map(rounds.map(r => [r.code, r])).values()].map(pack => ({ pack, count: rounds.filter(r => r.code === pack.code).length,
    name: [mixed && pack.category, packs.some(o => o.code !== pack.code && o.category === pack.category && o.price === pack.price) && pack.edition].filter(Boolean).join(' ') }));
}
export function useBattles({ on, link, packs, sound }: { on: boolean; link?: string; packs: Pack[]; sound: () => PackSound | null }) {
  const [friends, setFriends] = useState(!!link), [size, setSize] = useState(2), [codes, setCodes] = useState<string[]>([]); // nobody's packs are chosen for them
  const [live, setLive] = useState<Battle | null>(null), [fight, setFight] = useState<Fight | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState('');
  const [record, setRecord] = useState<Record_>(() => { const r = recall(PAST, local, none); return Array.isArray(r.past) ? r : none; });
  const shown = useRef(''), waiting = useRef(0), entered = useRef<string | null>(null), unseen = useRef<Battle | null>(null), stock = useRef(new Map<string, { at: number; pulls: Promise<Pull[]> }>());
  const rounds = useMemo(() => codes.map(c => packs.find(p => p.code === c)).filter(p => !!p), [codes, packs]);

  /** Shows the newest state of a private battle and starts it once it has been dealt. */
  const take = useCallback((b: Battle) => {
    if (b.id) keep(OPEN, b.state === 'waiting' && mine(b) >= 0 ? b.id : null, session);
    setLive(old => {
      const seats = b.state === 'waiting' ? b.seats.length : 0; if (old?.id === b.id && seats > waiting.current) sound()?.join(); waiting.current = seats;
      return b;
    });
    if (b.state !== 'dealt' || shown.current === b.id) return;
    // Whoever is in another app or tab, for example to send the link, sees their battle from the start when they come back.
    const watched = mine(b) < 0 || recall(PAST, local, none).past?.some(p => p.battle.id === b.id);
    if (document.hidden && !watched) { unseen.current = b; sound()?.join(); return; }
    shown.current = b.id!; unseen.current = null; const from = b.startsAt + ahead, late = from < Date.now() + 900;
    setFight({ battle: b, replay: watched, from: watched ? Date.now() : late ? Date.now() + COUNT_MS : from });
  }, [sound]);
  useEffect(() => { const back = () => { if (!document.hidden && unseen.current) take({ ...unseen.current, startsAt: 0 }); }; document.addEventListener('visibilitychange', back); return () => document.removeEventListener('visibilitychange', back); }, [take]);
  const run = useCallback(async (work: () => Promise<void>) => { setBusy(true); setProblem(''); sound()?.wake(); try { await work(); } catch (error) { setProblem((error as Error).message); } finally { setBusy(false); } }, [sound]);

  // A link, or a battle this tab was already waiting in before a reload. Opening a friend's link is the answer to it: they sit
  // down at once, and the last one to do so starts the count for everybody. Once a seat costs money it has to be asked first.
  useEffect(() => {
    const id = link ?? recall<string | null>(OPEN, session, null); if (!id || !on || entered.current === id) return; entered.current = id;
    void run(async () => {
      let { battle } = await ask(`?id=${id}`, id); if (!link && battle.state !== 'waiting') return; setFriends(true);
      if (link && battle.state === 'waiting' && mine(battle) < 0 && battle.seats.length < battle.size) { try { battle = (await ask('', null, { do: 'join', id, seed: newSeed() })).battle; } catch (error) { take(battle); throw error; } }
      take(battle);
    });
  }, [link, on, run, take]);
  const id = live?.id, state = live?.state, next = live?.next;
  useEffect(() => {
    if (!id || state === 'closed' || next || (state === 'dealt' && mine(live!) < 0)) return;
    // Quick while waiting for friends; slowly after a battle, in case somebody asks for a rematch.
    let left = state === 'waiting' ? Infinity : 80, timer = 0, gone = false, asked = 0;
    const again = () => { timer = window.setTimeout(async () => { if (!document.hidden || state === 'waiting') { left--; const got = await ask(`?id=${id}`, id).catch(() => null); if (gone) return; if (got) take(got.battle); } if (left > 0) again(); }, state !== 'waiting' ? 3000 : asked++ < 180 ? 900 : 2000); };
    again(); return () => { gone = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new answer about the same battle must not restart the clock
  }, [id, state, next, take]);

  const finish = useCallback((battle: Battle) => setRecord(old => {
    const me = mine(battle); if (me < 0 || !battle.deal) return old; const won = battle.deal.winner === me;
    const now = { played: old.played + 1, won: old.won + +won, streak: won ? old.streak + 1 : 0, past: [{ at: Date.now(), battle }, ...old.past].slice(0, PAST_MAX) }; keep(PAST, now, local); return now;
  }), []);
  /** The cards of these packs, fetched ahead so that a battle starts the moment it is asked for. */
  const deck = useCallback((code: string) => {
    const old = stock.current.get(code); if (old && Date.now() - old.at < 120_000) return old.pulls;
    const pulls = history(code); stock.current.set(code, { at: Date.now(), pulls }); pulls.catch(() => stock.current.delete(code)); return pulls;
  }, []);
  useEffect(() => { if (on && !friends && !live) new Set(codes).forEach(c => void deck(c).catch(() => undefined)); }, [on, friends, live, codes, deck]);
  const start = () => run(async () => {
    if (!rounds.length) throw new Error('Choose at least one pack.');
    if (friends) { take((await ask('', null, { do: 'make', rounds: rounds.map(r => r.code), size, seed: newSeed() })).battle); return; }
    const decks: Decks = Object.fromEntries(await Promise.all([...new Set(rounds.map(r => r.code))].map(async code => [code, toDeck(await deck(code))] as const)));
    const made = await botBattle('You', size, rounds.map(face), decks); setFight({ ...made, replay: false, from: Date.now() + COUNT_MS });
  });
  const drop = () => { setLive(null); setFight(null); setProblem(''); keep(OPEN, null, session); };
  return {
    /** Opening a friend's link: on the way to their battle. */
    arriving: !!link && !live && busy,
    friends, setFriends: (f: boolean) => { setFriends(f); setProblem(''); }, size, setSize, rounds, kinds: kinds(rounds, packs), live, fight, busy, problem, record, start, finish,
    add: (code: string) => { setProblem(''); if (codes.length < MAX_ROUNDS) setCodes([...codes, code]); else setProblem(`Each player opens up to ${MAX_ROUNDS} packs.`); },
    /** Takes one pack of this kind away, the one added last. */
    remove: (code: string) => { setProblem(''); const at = codes.lastIndexOf(code); setCodes(codes.filter((_, i) => i !== at)); },
    join: () => run(async () => take((await ask('', null, { do: 'join', id: live!.id, seed: newSeed() })).battle)),
    bots: () => run(async () => { take((await ask('', live!.id, { do: 'bots', id: live!.id })).battle); }),
    leave: () => run(async () => { if (live && mine(live) >= 0 && live.state === 'waiting') await ask('', live.id, { do: 'leave', id: live.id }).catch(() => undefined); drop(); }),
    /** Against bots a rematch starts at once. With friends it makes a new battle, or joins the one a friend already made. */
    rematch: () => run(async () => {
      if (!fight?.battle.id) { setFight(null); await start(); return; }
      const got = await ask('', fight.battle.id, { do: 'rematch', id: fight.battle.id, seed: newSeed() }); setFight(null); take(got.battle);
    }),
    watch: (battle: Battle) => { sound()?.wake(); setFight({ battle, replay: true, from: Date.now() }); },
    close: () => { setFight(null); if (live?.state === 'dealt') drop(); },
    link: live?.id ? battleUrl(live.id, `${location.origin}/`) : '',
  };
}
export type Battles = ReturnType<typeof useBattles>;
export const worth = (b: Battle) => b.deal ? pot(b.deal).reduce((sum, c) => sum + Math.round(c.value * 100), 0) / 100 : 0;
