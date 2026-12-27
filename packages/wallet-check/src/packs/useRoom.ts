// One room of Rumble as this browser sees it: who is in, what the clock says, the rounds as they are handed out, and the chat.
import { useCallback, useEffect, useRef, useState } from 'react';
import { newSeed } from '../../../battles/src/engine';
import { check, ROOM_API, roomUrl, type Message, type Proof, type Room, type Round } from '../../../rumble/src/rules';
import { setClock } from './clock';
import { placeNow, setPlace } from './room-link';
import type { PackSound } from './sound';

const KEYS = 'error402-room-keys';
const read = <T,>(store: () => Storage, key: string, or: T): T => { try { return JSON.parse(store().getItem(key) ?? 'null') as T ?? or; } catch { return or; } };
const write = (store: () => Storage, key: string, value: unknown) => { try { store().setItem(key, JSON.stringify(value)); } catch { /* private browsing: it lasts as long as the page */ } };
const local = () => localStorage;
const keyOf = (id: string) => read<Record<string, string>>(local, KEYS, {})[id] ?? '';
type Answer = { room: Room; chat: Message[]; gone: number[]; key?: string };
class Refused extends Error { constructor(message: string, readonly status: number) { super(message); } }
async function ask<T = Answer>(id: string, query: string, body?: object): Promise<T> {
  const key = id && keyOf(id), asked = performance.now(), response = await fetch(`${ROOM_API}${query}`, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) } }).catch(() => null);
  const data = await response?.json().catch(() => null) as (T & Partial<Answer> & { error?: string }) | null;
  if (!response?.ok || !data) throw new Refused(data?.error ?? 'No connection. Trying again…', response?.status ?? 0);
  if (data.room) setClock(data.room.now, response.url, asked);
  if (data.key && data.room) write(local, KEYS, Object.fromEntries([...Object.entries(read<Record<string, string>>(local, KEYS, {})), [data.room.id, data.key]].slice(-20)));
  return data;
}

export function useRoom({ on, link, sound }: { on: boolean; link?: string; sound: () => PackSound | null }) {
  const [room, setRoom] = useState<Room | null>(null), [chat, setChat] = useState<Message[]>([]), [here, setHere] = useState(!!link), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [said, setSaid] = useState(''), [plays, setPlays] = useState(true), [closed, setClosed] = useState(false);
  const now = useRef<Room | null>(null), last = useRef(0), entered = useRef(''), sat = useRef(0), wants = useRef(true), sending = useRef(false), stir = useRef(0);

  /** Puts an answer together with what is already known: the rounds and messages it brings are only the new ones. */
  const take = useCallback((a: Answer) => {
    const old = now.current, same = old?.id === a.room.id;
    if (same && (a.room.game < old.game || (a.room.game === old.game && a.room.now < old.now))) return; // overtaken by a newer answer
    const known: Round[] = same && old.game === a.room.game ? old.rounds : [], rounds = [...known.slice(0, a.room.from), ...a.room.rounds], next: Room = { ...a.room, from: 0, rounds: rounds.length < known.length ? known : rounds };
    if (same && next.state === 'waiting' && next.players.length > old.players.length && old.state === 'waiting') sound()?.join();
    else if (same && next.asks.length > old.asks.length) sound()?.join(); // somebody is at the door
    if (!same || a.chat.length || next.state !== old.state || next.players.length !== old.players.length || next.asks.length !== old.asks.length) stir.current = Date.now();
    now.current = next; setRoom(next); if (!same) last.current = 0;
    const fresh = a.chat.filter(m => m.n > last.current); last.current = Math.max(last.current, ...a.chat.map(m => m.n));
    if (!same) setChat(a.chat); else if (fresh.length || a.gone.length) setChat(list => { const gone = new Set(a.gone), left = list.filter(m => !gone.has(m.n)); return fresh.length || left.length < list.length ? [...left, ...fresh].slice(-150) : list; });
  }, [sound]);
  const run = useCallback(async (work: () => Promise<void>) => { setBusy(true); setProblem(''); sound()?.wake(); try { await work(); } catch (error) { setProblem((error as Error).message); } finally { setBusy(false); } }, [sound]);

  // A link, or the room this tab was in before a reload. Opening the link is the answer to it: whoever does is in, or at the door of a private room.
  useEffect(() => {
    const id = link ?? placeNow()?.id; if (!id || !on || entered.current === id) return; entered.current = id;
    void run(async () => { let got = await ask(id, `?id=${id}`); if (got.room.state === 'closed') { if (link) take(got); return; } if (!got.room.me) got = await ask(id, '', { do: 'join', id, seed: newSeed() }); sat.current = got.room.game; if (got.room.state === 'waiting' && got.room.me && !got.room.me.plays && got.room.me.door !== 'asks') { wants.current = false; setPlays(false); } if (link) setHere(true); take(got); });
  }, [link, on, run, take]);

  const id = room?.id, over = room?.state === 'closed';
  useEffect(() => { if (id) setPlace(over ? null : { id, inside: here }); }, [id, over, here]);
  useEffect(() => {
    if (!id || over || !here) return; let gone = false, timer = 0, misses = 0;
    const again = (ms: number) => { clearTimeout(timer); timer = window.setTimeout(next, ms); };
    const next = async () => {
      const r = now.current!; if (document.hidden) { again(1500); return; }
      try {
        take(await ask(id, `?id=${id}&game=${r.game}&rounds=${r.rounds.length}&chat=${last.current}`)); misses = 0; setProblem(p => p.startsWith('No connection') ? '' : p);
        // The next game in the same room: everybody who is still here and wants to play sits down or asks again, with a new number.
        const fresh = now.current!; if (!gone && fresh.state === 'waiting' && fresh.me && !fresh.me.plays && fresh.me.door !== 'out' && wants.current && sat.current < fresh.game) { sat.current = fresh.game; take(await ask(id, '', { do: 'play', id, seed: newSeed() })); }
      } catch (error) { if (gone) return; const e = error as Refused; if (e.status === 404) { setProblem(e.message); return; } if (++misses > 2 && e.status === 0) setProblem(e.message); }
      // While people sit and wait and nothing happens, the page asks less often. Still often enough to hear of the start before the count.
      const r2 = now.current, every = r2?.every ?? 1500, quiet = (r2?.state === 'waiting' || r2?.state === 'over') && Date.now() - stir.current > 20_000;
      if (!gone) again(Math.min(10_000, (quiet ? Math.max(every, 4000) : every) * (1 + misses) * (0.85 + Math.random() * 0.3)));
    };
    again(now.current?.every ?? 1500); const back = () => { if (!document.hidden) again(0); }; document.addEventListener('visibilitychange', back);
    return () => { gone = true; clearTimeout(timer); document.removeEventListener('visibilitychange', back); };
  }, [id, over, here, take]);

  const send = (body: object) => run(async () => take(await ask(id!, '', { ...body, id })));
  return {
    room, chat, busy, problem, said, plays, setPlays, closed, setClosed, arriving: !!link && !room && busy,
    /** The room covers the page. Without it, a room that is still open waits in the panel. */
    here: here && (!!room || busy || !!problem), enter: () => { sound()?.wake(); setHere(true); }, leave: () => { setHere(false); setProblem(''); setSaid(''); if (now.current?.state === 'closed') { setRoom(null); now.current = null; } },
    link: room ? roomUrl(room.id, `${location.origin}/`) : '', host: room?.me?.n === 1,
    make: (pack: string) => run(async () => { wants.current = plays; const got = await ask('', '', { do: 'make', pack, plays, private: closed, seed: newSeed() }); sat.current = 1; entered.current = got.room.id; setHere(true); take(got); }),
    play: () => { wants.current = true; setPlays(true); return send({ do: 'play', seed: newSeed() }); }, watch: () => { wants.current = false; setPlays(false); return send({ do: 'watch' }); },
    bots: (to: number) => send({ do: 'bots', to }), start: () => send({ do: 'start' }), again: () => send({ do: 'again' }), close: () => send({ do: 'close' }),
    hide: (n: number) => send({ do: 'hide', n }), mute: (who: number) => send({ do: 'mute', who }),
    /** The door of a private room, and the way out of any. */
    let: (who: number | 'all') => send({ do: 'let', who }), remove: (who: number) => send({ do: 'remove', who }),
    /** Says something. True if it was posted; otherwise `said` tells why not. */
    say: async (text: string): Promise<boolean> => {
      if (sending.current || !id) return false; sending.current = true; setSaid('');
      try { take(await ask(id, '', { do: 'say', id, text })); return true; } catch (error) { setSaid((error as Error).message); return false; } finally { sending.current = false; }
    },
    /** This browser's key to the room, which proves what it won in it. */
    seat: () => id ? keyOf(id) : '',
    check: async (): Promise<boolean> => { const r = now.current!; return check(r, await ask<Proof>(r.id, `?id=${r.id}&proof=1`)); },
  };
}
export type RoomDesk = ReturnType<typeof useRoom>;
