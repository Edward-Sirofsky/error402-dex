// Gifts from both sides: making them and watching them being opened, and the visitor who arrives with a link.
import { useCallback, useEffect, useRef, useState } from 'react';
import { freeIds, keepFree } from '../free-packs';
import { cleanNote, freeLeft, GIFT_API, giftUrl, MAX_FRIEND, RIP_API, type Gift, type Shared } from '../../../gifts/src/gift';
import type { Pack } from '../../../packs/src/types';
import type { PackSound } from './sound';
import { askGifts } from './visitor';

const PLACE = 'error402-gifts', MOST = 30;
/** What this browser remembers of a gift it made, so the list is there at once. The server knows the rest. */
export type Made = { id: string; price: number; category: string; size: number; note: string; made: number; opened: number };
const recall = (): Made[] => { try { const list = JSON.parse(localStorage.getItem(PLACE) ?? '[]') as Made[]; return Array.isArray(list) ? list.filter(m => m && typeof m.id === 'string') : []; } catch { return []; } };
const known = (g: Gift): Made => ({ id: g.id, price: g.pack.price, category: g.pack.category, size: g.size, note: g.note, made: g.made, opened: g.opened });
const see = async (id: string) => (await askGifts<{ gift: Gift }>(`${GIFT_API}?id=${id}`)).gift;
const send = async (body: object) => (await askGifts<{ gift: Gift }>(GIFT_API, body)).gift;

export function useGifts({ on, sound }: { on: boolean; sound: () => PackSound | null }) {
  const [list, setList] = useState(recall), [live, setLive] = useState<Gift | null>(null), [size, setSize] = useState(1), [to, setTo] = useState<'friend' | 'room'>('friend'), [note, setNote] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), [screen, setScreen] = useState(false);
  const count = useRef(0);
  const store = (change: (old: Made[]) => Made[]) => setList(old => { const next = change(old).slice(0, MOST); try { localStorage.setItem(PLACE, JSON.stringify(next)); } catch { /* private browsing */ } return next; });
  const take = useCallback((g: Gift) => {
    // Every new card is heard, in the voice of its rarity.
    const pulls = g.pulls ?? []; if (pulls.length > count.current) sound()?.card(pulls[0]!.card.tier); count.current = pulls.length;
    setLive(g); store(old => old.some(m => m.id === g.id) ? old.map(m => m.id === g.id ? known(g) : m) : [known(g), ...old]);
  }, [sound]);
  const run = async (work: () => Promise<Gift>) => { setBusy(true); setProblem(''); sound()?.wake(); try { const g = await work(); count.current = g.pulls?.length ?? 0; take(g); } catch (error) { setProblem((error as Error).message); } finally { setBusy(false); } };
  /** Still to come: packs to be opened, or cards that are being ripped right now. */
  const id = live?.id, more = !!live && (live.state === 'open' || (live.pulls?.length ?? 0) < live.opened);
  useEffect(() => {
    if (!on || !id || !more) return; let gone = false, timer = 0;
    const again = () => { timer = window.setTimeout(async () => { if (!document.hidden) { const g = await see(id).catch(() => null); if (gone) return; if (g) take(g); } again(); }, 2500); };
    again(); return () => { gone = true; clearTimeout(timer); };
  }, [on, id, more, take]);
  return {
    list, live, size, setSize, to, setTo: (next: 'friend' | 'room') => { setTo(next); if (next === 'friend') setSize(n => Math.min(n, MAX_FRIEND)); }, note, setNote: (text: string) => setNote(text.slice(0, 60)), said: cleanNote(note), busy, problem, screen, setScreen,
    make: (pack: Pack) => run(() => send({ do: 'make', to, pack: pack.code, size, note: cleanNote(note) })),
    show: (gift: string) => run(() => see(gift)), stop: () => live && run(() => send({ do: 'stop', id: live.id })),
    leave: () => { setLive(null); setScreen(false); setProblem(''); setNote(''); },
    link: live ? giftUrl(live.id, `${location.origin}/`) : '',
  };
}
export type GiftDesk = ReturnType<typeof useGifts>;

/** Packs that somebody sent to this browser's owner. They wait on the Packs page until they are opened. */
export function useFree() {
  const [gifts, setGifts] = useState<Gift[]>([]);
  const keep = useCallback((g: Gift) => {
    if (!g.friend) return; const left = freeLeft(g);
    const ids = freeIds(); if (left && !ids.includes(g.id)) keepFree([g.id, ...ids]); else if (!left && ids.includes(g.id)) keepFree(ids.filter(id => id !== g.id));
    setGifts(old => { const others = old.filter(o => o.id !== g.id), at = old.findIndex(o => o.id === g.id); return left ? at < 0 ? [g, ...others] : old.map(o => o.id === g.id ? g : o) : others; });
  }, []);
  useEffect(() => {
    // Without a connection they simply stay on the list for the next visit. Only an answer can take one off.
    for (const id of freeIds()) void see(id).then(keep, () => undefined);
  }, [keep]);
  return { gifts, keep,
    /** Opens the next one. `n` says which, so asking again after a lost connection gives the same card. */
    open: async (g: Gift) => { const n = g.got?.length ?? 0, next = await send({ do: 'open', id: g.id, n }); return { card: next.got![n]!, n, next }; },
    seen: useCallback((id: string) => { void send({ do: 'seen', id }).catch(() => undefined); }, []) };
}
export type Free = ReturnType<typeof useFree>;

/** Somebody who came in through a link: to a gift that is waiting for them, or to a pull somebody shared. */
export function useVisit(link: { gift?: string; pull?: string } | undefined) {
  const [here, setHere] = useState(!!(link?.gift || link?.pull)), [gift, setGift] = useState<Gift | null>(null), [shared, setShared] = useState<Shared | null>(null), [problem, setProblem] = useState(''), [again, setAgain] = useState(0);
  useEffect(() => {
    if (!here) return; let gone = false; setProblem('');
    const fail = (error: unknown) => { if (!gone) setProblem((error as Error).message); };
    if (link?.gift) see(link.gift).then(g => { if (!gone) setGift(g); }, fail);
    else if (link?.pull) askGifts<{ shared: Shared }>(`${RIP_API}?id=${link.pull}`).then(({ shared }) => { if (!gone) setShared(shared); }, fail);
    return () => { gone = true; };
  }, [here, link?.gift, link?.pull, again]);
  return {
    here, gift, shared, problem, pack: gift?.pack ?? shared?.pack, retry: () => setAgain(n => n + 1),
    /** Takes a pack out of the gift. Asking twice gives the same card, so a lost connection never costs anybody their pack. The page only learns which card it is through `opened`, once the opening has started. */
    open: async () => { const g = await send({ do: 'open', id: gift!.id }); return { card: g.mine!, opened: () => setGift(g) }; },
    /** The card is face up: from now on the giver may see it too. */
    seen: useCallback(() => { if (link?.gift) void send({ do: 'seen', id: link.gift }).catch(() => undefined); }, [link?.gift]),
    /** The page behind it is the normal one, so its address becomes the normal one too. */
    leave: useCallback(() => { setHere(false); history.replaceState(null, '', '/'); }, []),
  };
}
export type Visit = ReturnType<typeof useVisit>;
