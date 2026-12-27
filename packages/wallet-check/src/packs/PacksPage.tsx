// The Packs page: choose a pack, look at real odds and real prizes, and play demo openings.
// A demo replays cards somebody really pulled, chosen at random from recent history, and cannot spend money.
// Real packs only appear on Solana while they are switched on. See shop.ts and Checkout.tsx.
import { MODE } from '../../../rumble/src/rules';
import { isPlaying, RoomBoard, RoomTicket, RoomView } from './Room';
import { useRoom } from './useRoom';
import type { Look } from '../look';
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { averageReturn, drawPulls, sellBack } from '../../../packs/src/demo';
import { MAX_PACKS, type RipIntent } from '../../../packs/src/handoff';
import { TIERS, type Card, type Pack, type Pull, type Tier } from '../../../packs/src/types';
import { createPortal } from 'react-dom';
import { BattleBoard, BattleTicket, Seats } from './Battle';
import { CollectionBoard, CollectionBox, offer, type Saved } from './Collection';
import { Fight, type Won } from './Fight';
import { trapTab } from './focus';
import { GiftBoard, GiftScreen, GiftTicket, Welcome } from './Gift';
import type { Opened, Waiting } from '../../../markets/src/rip';
import { Checkout, STEP_TEXT } from './Checkout';
import { heatColour, priceHeat, TIER_HEAT, TIER_NAME } from './heat';
import { useShop, type Real } from './shop';
import { beside, heat, money, Odds, percent, picture, Result, Tally, type Opening, type Rip, type Selling } from './Results';
import { openPacks, ripReport } from './rip-report';
import { PackScene, type Phase } from './scene';
import { PackSound } from './sound';
import { ShareSheet, type Sharing } from './Share';
import { useBattles } from './useBattles';
import { useFree, useGifts, useVisit } from './useGifts';
import { freeLeft, type Gift } from '../../../gifts/src/gift';
import { setGlass, wantsSolid } from '../glass/field';
import './packs.css';

type Loaded<T> = { data: T; at: number; stale: boolean };
type Board = 'inside' | 'pulls';
type Way = 'rip' | 'battle' | 'gift' | 'room';
/** One card that is already decided: a past pull to watch again, or the card out of a gift. */
type One = { card: Pull; pack: Pack; gift?: string; note?: string; again?: boolean; /** Which pack of a friend's present this is, and how many are left after it. */ nth?: number; free?: number };
type Pictures = Awaited<ReturnType<PackScene['loadCard']>>;
const HISTORY_KEY = 'error402-demo-rips', HISTORY_MAX = 150;
/** The strip along the top of the stage that holds the switch between single packs and battles. */
const MODES = 54;
const plural = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const ago = (at: string, now: number) => { const s = Math.max(0, (now - Date.parse(at)) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`; };

async function read<T>(path: string, signal?: AbortSignal): Promise<Loaded<T>> {
  // Packs on sale come from the shop itself: `till:mainnet` or `till:devnet`.
  const response = path.startsWith('till:') ? await fetch('/api/till/list', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ on: path.slice(5) }), signal }) : await fetch(`/api/packs/${path}`, { signal });
  const body = await response.json().catch(() => null) as (Loaded<T> & { error?: string }) | null;
  if (!response.ok || !body || !('data' in body)) throw new Error(body?.error ?? 'Pack data did not load.');
  return body;
}
/** What was loaded before, so that going back to a pack or to this page shows it at once while it refreshes. */
const kept = new Map<string, Loaded<unknown>>();
/** Loads once, then again every `every` ms while the page is visible. Old data stays on screen if a refresh fails. */
function useLive<T>(path: string | null, every = 0) {
  const [state, setState] = useState<{ path: string | null; value?: Loaded<T>; error?: string }>({ path });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    if (!path) return;
    const stop = new AbortController();
    const load = () => read<T>(path, stop.signal).then(value => { kept.set(path, value); setState({ path, value }); }, error => { if (!stop.signal.aborted) setState(old => ({ path, value: old.path === path ? old.value : undefined, error: (error as Error).message })); });
    void load(); const timer = every ? setInterval(() => { if (!document.hidden) void load(); }, every) : undefined;
    return () => { stop.abort(); clearInterval(timer); };
  }, [path, every, again]);
  const current = state.path === path ? state : undefined, value = current?.value ?? (path ? kept.get(path) as Loaded<T> | undefined : undefined);
  return { value, error: current?.error, retry: () => setAgain(n => n + 1) };
}
function savedRips(): Saved[] { try { const list = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? '[]') as unknown; return Array.isArray(list) ? (list as Saved[]).filter(p => p && typeof p.front === 'string' && typeof p.value === 'number' && TIERS.includes(p.tier)).map(p => p.rip ? p : { ...p, rip: crypto.randomUUID() }) : []; } catch { return []; } }

/** Enough of a pack to open one that was paid for earlier and is not on the list any more. */
const remembered = (w: Waiting): Pack => { const none = { common: 0, uncommon: 0, rare: 0, epic: 0 }, any = { from: 0, to: 0 }; return { code: w.pack, category: w.category, edition: `$${w.price}`, price: w.price, odds: none, stock: none, ranges: { common: any, uncommon: any, rare: any, epic: any }, average: null, buyback: w.rate, open: false }; };

/** `wallet`: the connected zkSYS address, if there is one. Ripping works the same without it.
 *  `real`: given on Solana, where packs can be bought. `elsewhere`: leads to the network where they can. */
export default function PacksPage({ look, wallet, link, real, elsewhere }: { look: Look; wallet?: string; real?: Real; elsewhere?: () => void; link?: { intent?: RipIntent; error?: string; battle?: string; room?: string; gift?: string; pull?: string } }) {
  const [demo, setDemo] = useState(false), selling = !!real?.open, buying = selling && !demo, shop = useShop(real), [checkout, setCheckout] = useState<{ pack: Pack; count: number } | null>(null), [payError, setPayError] = useState(''), [saleError, setSaleError] = useState('');
  const list = useLive<Pack[]>(buying ? `till:${real!.on}` : 'list', 60_000);
  const [picked, setCategory] = useState(link?.intent ? '' : 'Pokémon'), [code, setCode] = useState(link?.intent?.pack ?? '');
  const [count, setCount] = useState(link?.intent?.count ?? 1), [autoSell, setAutoSell] = useState(link?.intent?.autoSell ?? false);
  const [board, setBoard] = useState<Board>('inside'), [tier, setTier] = useState<Tier>('epic'), [tall, setTall] = useState(false), [collection, setCollection] = useState(false);
  const [way, setWay] = useState<Way>(link?.battle ? 'battle' : link?.room ? 'room' : 'rip'), battling = way === 'battle', gifting = way === 'gift', rooming = way === 'room', [sharing, setSharing] = useState<Sharing | null>(null), [stageScene, setStageScene] = useState<PackScene | null>(null), [stageBox, setStageBox] = useState<HTMLElement | null>(null);
  const [phase, setPhase] = useState<Phase>('browse'), [reached, setReached] = useState(-1);
  const [opening, setOpening] = useState<Opening | null>(null), [preparing, setPreparing] = useState(false), [unwrapping, setUnwrapping] = useState(false), [problem, setProblem] = useState(link?.error ?? ''), [notice, setNotice] = useState(link?.intent ? 'Filled in from your agent’s link. Check it, then rip.' : '');
  const [rips, setRips] = useState(savedRips), [soundOn, setSoundOn] = useState(true), [flat, setFlat] = useState(false), [now, setNow] = useState(Date.now);
  const canvas = useRef<HTMLCanvasElement>(null), stage = useRef<HTMLElement>(null), dialog = useRef<HTMLDivElement>(null), ripButton = useRef<HTMLButtonElement>(null), melted = useRef<HTMLSpanElement>(null), cover = useRef<HTMLElement | null>(null);
  const scene = useRef<PackScene | null>(null), sound = useRef<PackSound | null>(null), pictures = useRef<(Pictures | null)[]>([]), place3d = useRef(() => {});
  const packs = useMemo(() => list.value?.data.filter(p => p.open) ?? [], [list.value]);
  // An agent's link names a pack, not a category, so the category comes from the list.
  const category = picked || (packs.find(p => p.code === code)?.category ?? 'Pokémon');
  const categories = useMemo(() => [...new Set(packs.map(p => p.category))], [packs]);
  const shown = useMemo(() => packs.filter(p => p.category === category), [packs, category]);
  const pack = shown.find(p => p.code === code) ?? shown[Math.min(1, shown.length - 1)];
  const pulls = useLive<Pull[]>(pack ? `pulls?pack=${pack.code}` : null, 60_000);
  const inside = useLive<Card[]>(pack && board === 'inside' ? `cards?pack=${pack.code}&tier=${tier}` : null);
  const noise = useCallback(() => sound.current, []), b = useBattles({ on: battling, link: link?.battle, packs, sound: noise }), g = useGifts({ on: gifting, sound: noise }), o = useRoom({ on: rooming, link: link?.room, sound: noise }), visit = useVisit(link), { gifts: free, keep: keepFree, open: openFree, seen: seenFree } = useFree();
  useEffect(() => { if (visit.gift) keepFree(visit.gift); }, [visit.gift, keepFree]);
  /** Free packs of the kind on screen. They go before anything that costs money. */
  const present = free.find(f => f.pack.code === pack?.code);
  const inRoom = rooming && o.here, playing = inRoom && isPlaying(o.room), ripping = opening !== null || !['browse', 'lobby'].includes(phase) || b.fight !== null || playing;
  /** Something covers the page while the packs keep floating: a guest who just arrived, or the big screen. */
  const onScreen = gifting && g.screen && !!g.live, covered = (visit.here || onScreen || inRoom) && !ripping, away = ripping || covered;

  /** What a double click on a pack does: the same as the button. */
  const ripNow = useRef(() => {}), [touch] = useState(() => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
  const linked = useRef(link?.intent?.pack);
  useEffect(() => {
    if (!linked.current || !list.value) return;
    if (!packs.some(p => p.code === linked.current)) { setNotice(''); setProblem('The pack from that link is not open right now. Here is another one.'); }
    linked.current = undefined;
  }, [list.value, packs]);

  // The scene lives as long as the page does.
  useEffect(() => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, noise = new PackSound(); sound.current = noise; setSoundOn(noise.on);
    let made: PackScene | null = null;
    try { made = new PackScene(canvas.current!, { phase: setPhase, tier: setReached, melted: share => { melted.current?.style.setProperty('--done', String(share)); }, open: () => ripNow.current(), hover: over => { if (stage.current) stage.current.style.cursor = over ? 'pointer' : ''; } }, noise, calm); } catch { setFlat(true); setGlass(wantsSolid() ? 'solid' : 'css'); }
    scene.current = made; setStageScene(made);
    if (import.meta.env.DEV) (window as unknown as { packScene?: PackScene | null }).packScene = made;
    const measure = () => { const over = cover.current; if (over) { const o = over.getBoundingClientRect(); made?.setStage({ left: o.left, top: o.top, width: o.width, height: over.dataset.card === 'true' || o.height < 180 ? 0 : o.height }); return; } const e = stage.current, r = e?.getBoundingClientRect(); if (e && r) made?.setStage({ left: r.left, top: r.top + MODES, width: r.width, height: getComputedStyle(e).visibility === 'hidden' ? 0 : r.height - MODES }); };
    place3d.current = measure;
    const resize = () => { made?.resize(); measure(); };
    const watch = new ResizeObserver(measure); if (stage.current) watch.observe(stage.current);
    const move = (e: PointerEvent) => { if (e.pointerType !== 'mouse') return; made?.move(e.clientX, e.clientY); made?.over((e.target as Element | null)?.closest?.('.k-stage') ? { x: e.clientX, y: e.clientY } : null); };
    measure(); addEventListener('resize', resize); addEventListener('scroll', measure, { passive: true, capture: true }); addEventListener('pointermove', move, { passive: true });
    const clock = setInterval(() => setNow(Date.now()), 30_000);
    return () => { clearInterval(clock); watch.disconnect(); removeEventListener('resize', resize); removeEventListener('scroll', measure, { capture: true }); removeEventListener('pointermove', move); made?.dispose(); noise.dispose(); scene.current = null; };
  }, []);
  useEffect(() => { place3d.current(); }, [tall, collection, covered, visit.gift?.mine, visit.shared]);
  // The page behind stops scrolling while it is covered, which can change its width.
  useEffect(() => { scene.current?.setCover(covered); window.dispatchEvent(new Event('resize')); }, [covered, stageScene]);
  const box = useCallback((e: HTMLElement | null) => { cover.current = e; place3d.current(); }, []);
  useEffect(() => { if (!battling && !playing) scene.current?.leaveArena(); }, [battling, playing]);
  const first = useRef(true);
  useEffect(() => { scene.current?.setTheme(look, first.current); first.current = false; }, [look, flat]);
  const show = visit.here ? visit.pack : onScreen ? g.live!.pack : inRoom && o.room ? o.room.pack : pack, stand = visit.here || onScreen || rooming ? 1 : gifting ? g.live?.size ?? g.size : count;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the scene only cares which pack it is, not every stock change
  useEffect(() => { if (show && !ripping && !battling) void scene.current?.setPack(show, stand, visit.here); }, [show?.code, stand, ripping, battling, visit.here]);

  // Demo cards make room for new ones. Cards somebody paid for always stay on the list.
  const store = (change: (old: Saved[]) => Saved[]) => setRips(old => { let room = HISTORY_MAX; const next = change(old).filter(c => c.real || room-- > 0); try { localStorage.setItem(HISTORY_KEY, JSON.stringify(next)); } catch {} return next; });
  const record = useCallback((done: Rip[], { code, price, category, buyback: rate }: Pack) => store(old => {
    const known = new Map(old.map(r => [r.rip, r]));
    const fresh = done.filter(r => !known.has(r.key)).map(r => ({ ...r.card, rip: r.key, outcome: r.outcome, paid: r.paid, rate, from: { code, price, category }, ...(r.real ? { real: r.real } : {}) }));
    return [...fresh, ...old.map(r => { const d = r.rip ? done.find(x => x.key === r.rip) : undefined; return d ? { ...r, outcome: d.outcome, paid: d.paid } : r; })];
  }), []);
  /** The winner of a battle gets every card on the table. */
  const won = useCallback((cards: Won[]) => store(old => [...cards.map(({ card, sold, paid, rate }): Saved => ({ ...card, back: card.back ?? null, at: new Date().toISOString(), wallet: '', rip: crypto.randomUUID(), outcome: sold ? 'sold' : 'kept', paid, rate })), ...old]), []);
  const sellOne = async (card: Saved) => {
    sound.current?.wake(); let paid = offer(card, packs);
    if (card.real) {
      const o = shop.offers[card.id]; if (!o?.open || shop.step) return; setSaleError('');
      try { const [sold] = await shop.sell([{ id: card.id, least: o.amount }]); if (!sold || sold.paid === null) { setSaleError(sold?.note ?? 'The sale did not go through.'); return; } paid = sold.paid; } catch (error) { setSaleError((error as Error).message); return; }
    }
    sound.current?.sell(); store(old => old.map(c => c.rip === card.rip ? { ...c, outcome: 'sold', paid } : c));
  };

  const close = useCallback(async (sold = false) => {
    setOpening(null); setReached(-1);
    if (scene.current) await scene.current.close(sold); else setPhase('browse');
    ripButton.current?.focus({ preventScroll: true });
  }, []);
  /** Starts a run of packs, or replays one past pull. Says whether it began. `sold`: the card on screen was just sold and goes up in gold first. */
  const start = useCallback(async (one?: One, sold = false) => {
    const from: Pack | undefined = one?.pack ?? pack, replay = !!one && (!one.gift || !!one.again); if (!from || preparing) return false;
    if (!one && present && !visit.here) return freeing.current(present, sold);
    if (!one && buying) { setProblem(''); setNotice(''); sound.current?.wake(); if (opening) await close(sold); if (!real!.wallet) real!.connect(); else if (pack) { setPayError(''); setCheckout({ pack, count }); } return false; }
    setProblem(''); setNotice(''); sound.current?.wake(); setPreparing(true);
    try {
      const cards = one ? [one.card] : drawPulls(pulls.value?.data ?? [], count);
      // Every card is settled, and its pictures loaded, before anything starts to move.
      pictures.current = await Promise.all(cards.map(card => scene.current ? scene.current.loadCard(card) : null));
      const made: Rip[] = cards.map(card => { const auto = !one && autoSell && card.tier === 'common'; return { key: one?.gift ? `gift-${one.gift}${one.nth === undefined ? '' : `-${one.nth}`}` : crypto.randomUUID(), card, auto, outcome: auto ? 'sold' : 'open', paid: auto ? sellBack(card.value, from.buyback) : 0 }; });
      if (one && visit.here) await scene.current?.setPack(from, 1, true);
      setReached(-1); setOpening({ pack: from, rips: made, at: 0, replay, gift: one?.gift, note: one?.note, ...(one?.free ? { free: one.free } : {}) });
      if (!replay) record(made, from);
      if (scene.current) void scene.current.open(cards[0], pictures.current[0]!, sold); else setPhase('shown');
      return true;
    } catch (error) { setProblem((error as Error).message); if (opening) void close(); return false; }
    finally { setPreparing(false); }
  }, [pack, preparing, pulls.value, count, autoSell, record, close, opening, visit.here, buying, real]);
  /** Opens packs that were really paid for. The cards are already in the wallet, so they are written down before anything is shown. */
  const reveal = useCallback(async (from: Pack, won: Opened[], owner: string) => {
    const at = new Date().toISOString(), made = won.map(({ memo, card, sold, proof }): Rip => ({ key: memo, card: { ...card, at, wallet: '' }, auto: sold !== null, outcome: sold !== null ? 'sold' : 'open', paid: sold ?? 0, real: { on: shop.on, wallet: owner, memo, proof } }));
    record(made.map(r => r.outcome === 'open' ? { ...r, outcome: 'kept' } : r), from); setPreparing(true);
    try {
      pictures.current = await Promise.all(made.map(r => scene.current ? scene.current.loadCard(r.card, true) : null));
      setReached(-1); setOpening({ pack: from, rips: made, at: 0, replay: false }); if (scene.current) void scene.current.open(made[0].card, pictures.current[0]!, false); else setPhase('shown');
    } catch { setNotice('Your cards are in your wallet and in My collection. The opening could not be shown.'); } finally { setPreparing(false); }
  }, [record, shop.on]);
  const pay = async () => {
    // What was on the page when it opened. The list may change in the meantime; the shop then asks another price and the payment is refused.
    if (!checkout || !shop.address || shop.step) return; const { pack: from, count } = checkout, owner = shop.address; setPayError(''); sound.current?.wake();
    try { const { opened, note } = await shop.buy(from, count, autoSell && !!from.turbo); setCheckout(null); setNotice(note); if (opened.length) await reveal(from, opened, owner); } catch (error) { setPayError((error as Error).message); }
  };
  const openWaiting = async (w: Waiting) => {
    if (shop.step || opening) return; setProblem(''); setNotice(''); sound.current?.wake();
    try { const { opened, note } = await shop.open(w); setNotice(note); if (opened) await reveal(packs.find(p => p.code === w.pack && p.price === w.price) ?? remembered(w), [opened], w.wallet); } catch (error) { setProblem((error as Error).message); }
  };
  // The shop's own offer for every real card on screen. A brand-new card can take a few seconds before it has one.
  const { offer: askOffer } = shop, wanted = (collection ? rips.filter(c => c.real && c.real.on === shop.on && c.outcome !== 'sold' && now - Date.parse(c.at) < 72.5 * 3600_000).map(c => c.id) : opening?.rips.filter(r => r.real && r.outcome === 'open').map(r => r.card.id) ?? []).slice(0, 30).join(' ');
  useEffect(() => {
    if (!wanted) return; let alive = true, timer: ReturnType<typeof setTimeout>;
    const ask = async (left: string[], tries: number) => { const again: string[] = []; for (const id of left) { if (!alive) return; const o = await askOffer(id); if (!o?.open) again.push(id); } if (alive && again.length && tries > 0) timer = setTimeout(() => void ask(again, tries - 1), 4000); };
    void ask(wanted.split(' '), collection ? 0 : 6); return () => { alive = false; clearTimeout(timer); };
  }, [wanted, askOffer, collection]);
  /** Opens the next free pack from a friend. */
  const unwrapNext = async (g: Gift, sold = false): Promise<boolean> => {
    if (unwrapping) return false; sound.current?.wake(); setUnwrapping(true); setProblem('');
    try { const { card, n, next } = await openFree(g), began = await starting.current({ card, pack: g.pack, gift: g.id, note: g.note, nth: n, free: freeLeft(next) }, sold); if (began) keepFree(next); return began; }
    catch (error) { setProblem((error as Error).message); if (opening) void close(sold); return false; } finally { setUnwrapping(false); }
  };
  const freeing = useRef(unwrapNext); freeing.current = unwrapNext;
  /** Takes the pack out of a gift. The card is settled on the server; what follows is the same opening as always. */
  const unwrap = async () => {
    if (visit.gift?.friend) { const g = free.find(f => f.id === visit.gift!.id) ?? visit.gift; if (!preparing && freeLeft(g)) await unwrapNext(g); return; }
    if (preparing || unwrapping || visit.gift?.state !== 'open' || visit.gift.mine) return; sound.current?.wake(); setUnwrapping(true); setProblem('');
    try { const { card, opened } = await visit.open(); if (await starting.current({ card, pack: visit.gift.pack, gift: visit.gift.id, note: visit.gift.note })) opened(); } catch (error) { setProblem((error as Error).message); } finally { setUnwrapping(false); }
  };
  const starting = useRef(start); starting.current = start;
  const watch = () => { const card = visit.gift?.mine ?? visit.shared?.card; if (card && visit.pack) void start({ card, pack: visit.pack, ...(visit.gift ? { gift: visit.gift.id, note: visit.gift.note, again: rips.some(r => r.rip === `gift-${visit.gift!.id}`) } : {}) }); };
  const leave = () => { if (visit.pack) { setCategory(visit.pack.category); setCode(visit.pack.code); } setProblem(''); visit.leave(); };
  ripNow.current = () => { if (opening) return; if (visit.here) void unwrap(); else if (way === 'rip') void start(); };
  const next = () => {
    if (!opening) return; const at = opening.at + 1;
    setReached(-1); setOpening({ ...opening, at }); if (scene.current) void scene.current.open(opening.rips[at].card, pictures.current[at]!); else setPhase('shown');
  };
  const layOut = () => { if (!opening) return; if (scene.current) scene.current.tally(Math.max(...opening.rips.map(r => TIER_HEAT[r.card.tier]))); else setPhase('tally'); };
  /** What just happened, for a few seconds. After that the space goes back to the odds. */
  const briefly = (text: string) => { setNotice(text); setTimeout(() => setNotice(now => now === text ? '' : now), 7000); };
  /** The visitor has decided. Cards in `sell` are sold back, every other open card is kept. */
  const finish = (sell: string[], again: boolean) => {
    if (!opening || preparing || shop.step) return;
    if (opening.rips.some(r => r.real)) { void settle(sell, again); return; }
    const done = opening.rips.map((r): Rip => r.outcome !== 'open' ? r : sell.includes(r.key) ? { ...r, outcome: 'sold', paid: sellBack(r.card.value, opening.pack.buyback) } : { ...r, outcome: 'kept' });
    if (!opening.replay) record(done, opening.pack); // A gift can be watched again from where it was opened; everything else goes on to the packs.
    if (visit.here && !(opening.replay && opening.gift)) leave();
    const more = again && opening.free ? free.find(f => f.id === opening.gift) : undefined;
    if (more) { void unwrapNext(more, sell.length > 0); return; }
    if (again) { void start(undefined, sell.length > 0); return; }
    if (!opening.replay) { const sold = done.filter(r => r.outcome === 'sold'), kept = done.length - sold.length; briefly(`Demo: ${[kept && `${plural(kept, 'card')} kept`, sold.length && `${plural(sold.length, 'card')} sold back for ${money(sold.reduce((sum, r) => sum + r.paid, 0))}`].filter(Boolean).join(', ')}.`); }
    void close(sell.length > 0);
  };
  /** The same decision about cards that are really owned. Kept cards need nothing: they are already in the wallet. */
  const settle = async (sell: string[], again: boolean) => {
    if (!opening) return; const going = opening.rips.filter(r => r.outcome === 'open' && sell.includes(r.key) && shop.offers[r.card.id]?.open); setSaleError('');
    let done = opening.rips, failed = '';
    if (going.length) {
      try { const results = await shop.sell(going.map(r => ({ id: r.card.id, least: shop.offers[r.card.id]!.amount }))); done = done.map(r => { const x = results.find(s => s.card === r.card.id); return x && x.paid !== null ? { ...r, outcome: 'sold', paid: x.paid } : r; }); failed = results.find(r => r.paid === null)?.note ?? ''; }
      catch (error) { setSaleError((error as Error).message); return; }
    }
    if (failed) { record(done.filter(r => r.outcome === 'sold'), opening.pack); setOpening({ ...opening, rips: done }); setSaleError(failed); return; }
    const all = done.map((r): Rip => r.outcome === 'open' ? { ...r, outcome: 'kept' } : r), sold = all.filter(r => r.outcome === 'sold'), kept = all.length - sold.length; record(all, opening.pack);
    await close(sold.length > 0); briefly([kept && `${plural(kept, 'card')} kept, in your wallet`, sold.length && `${plural(sold.length, 'card')} sold for ${money(sold.reduce((sum, r) => sum + r.paid, 0))}`].filter(Boolean).join(', ') + '.');
    if (again && pack) { setPayError(''); setCheckout({ pack, count }); }
  };
  const sale: Selling | undefined = real ? { offers: shop.offers, step: shop.step ? shop.step === 'paying' ? 'Selling…' : STEP_TEXT[shop.step] : '', problem: saleError } : undefined;
  useEffect(() => { setSaleError(''); }, [opening?.at, collection]);
  // Buttons come and go during an opening; keyboard focus always moves to the one that continues it.
  useEffect(() => { if (opening && !preparing && !sharing) (dialog.current?.querySelector<HTMLButtonElement>('[data-next]') ?? dialog.current)?.focus({ preventScroll: true }); }, [opening, phase, preparing, sharing]);
  const fresh = opening?.gift && !opening.replay && phase === 'shown', { seen } = visit;
  const { gift: from, free: more } = opening ?? {}, ofFriend = !!opening?.rips[0]?.key.startsWith(`gift-${from}-`);
  useEffect(() => { if (fresh) { if (ofFriend) seenFree(from!); else seen(); } }, [fresh, seen, seenFree, from, more, ofFriend]);
  // An opened pack counts for the wallet that was connected at that moment. Watching a pull again does not count.
  const holder = useRef(wallet), counted = useRef(new Set<string>()); holder.current = wallet;
  useEffect(() => {
    const ids = openPacks(opening, phase).filter(id => !counted.current.has(id)); for (const id of ids) counted.current.add(id);
    if (opening && holder.current && ids.length) ripReport.add(holder.current.toLowerCase(), opening.pack.code, ids);
  }, [opening, phase]);
  useEffect(() => { const send = () => void ripReport.send(); send(); addEventListener('online', send); return () => removeEventListener('online', send); }, []);
  const share = (r: Rip) => { if (opening) setSharing({ pack: opening.pack, card: r.card, gift: opening.gift, note: opening.note, ...(r.real ? { memo: r.real.memo } : {}) }); };

  // The card takes whatever space its details leave free: beside them on a wide screen, above them on a phone.
  const place = useCallback((r: DOMRect) => { const wide = Math.min(r.left - 20, Math.max(440, Math.min(640, innerWidth * 0.23))), edge = Math.min(40, innerHeight * 0.05); if (scene.current) scene.current.cardArea = beside() ? { left: Math.max(0, r.left - 60 - wide), top: edge, width: wide, height: innerHeight - 2 * edge } : { left: 0, top: 66, width: innerWidth, height: Math.max(120, r.top - 66) }; }, []);

  // One pointer path for both the stage (throw, choose) and the opening (melt, turn).
  const pointer = {
    onPointerDown: (e: React.PointerEvent) => { if (e.button > 0 || (e.target as HTMLElement).closest('button, a, input')) return; sound.current?.wake(); if (scene.current?.down(e.clientX, e.clientY, e.pointerId)) { e.currentTarget.setPointerCapture(e.pointerId); } },
    onPointerMove: (e: React.PointerEvent) => { if (e.pointerType !== 'mouse') scene.current?.move(e.clientX, e.clientY); },
    onPointerUp: () => scene.current?.up(), onPointerCancel: () => scene.current?.up(),
  };
  const keys = (e: React.KeyboardEvent) => {
    // Escape never sells anything: it skips ahead, lays out what is left, and finally keeps every card.
    if (e.key === 'Escape') { if (phase === 'tally') finish([], false); else if (phase === 'shown') { if (opening && opening.rips.length > 1) layOut(); else finish([], false); } else scene.current?.skip(); return; }
    trapTab(e, dialog.current);
  };

  if (!list.value && list.error && !visit.here && !opening) return <section className="g-section k-empty"><h2>Packs could not load.</h2><p>{list.error}</p><button className="g-connect" onClick={list.retry}>Try again</button></section>;
  const back = pack ? averageReturn(pack.average, pack.price, pack.buyback) : null, stock = pack ? TIERS.reduce((sum, t) => sum + pack.stock[t], 0) : 0;
  const current = opening?.rips[opening.at];
  const tile = (c: Card, note: string, key: string, replay?: Pull) => {
    const body = <><img src={picture(c.front)} alt="" loading="lazy" decoding="async"/><span className="k-card-text"><b><i/>{money(c.value)}</b><strong>{c.name}</strong><small>{note}</small></span></>;
    return replay ? <button className="k-card" key={key} style={heat(c.tier)} disabled={preparing} onClick={() => pack && void start({ card: replay, pack })} aria-label={`Replay ${c.name}, ${money(c.value)}, ${TIER_NAME[c.tier]}`}>{body}</button> : <div className="k-card" key={key} style={heat(c.tier)}>{body}</div>;
  };

  return <>
    <canvas ref={canvas} className="k-canvas" data-over={away} aria-hidden="true" hidden={flat}/>{flat && <div className="g-glow" aria-hidden="true"/>}
    <div className="k-packs" data-away={away} data-tall={collection || (tall && way === 'rip')} data-battle={battling} inert={away || !!sharing || !!checkout}>
      <aside className="g-markets" aria-label="Pack categories" data-coming={!list.value && !list.error}><p className="g-label">Card packs</p>
        {categories.map(name => { const from = packs.filter(p => p.category === name), low = Math.min(...from.map(p => p.price)); return <button className="market" key={name} aria-pressed={name === category} onClick={() => { setCategory(name); setCode(''); setNotice(''); }}>
          <span className="coin" aria-hidden="true">{name[0]}</span><span><strong>{name}</strong><small>From {money(low)}</small></span></button>; })}
        {!list.value && <p className="k-note">Loading packs…</p>}
      </aside>

      <section className="k-stage" ref={e => { stage.current = e; setStageBox(e); }} aria-label={battling ? 'Battle' : `${category} packs`} data-way={way} {...pointer}>
        <div className="g-periods w-ways k-modes" role="group" aria-label="Rip, battle, gift or play with a room">{([['rip', 'Rip packs'], ['battle', 'Battle'], ['room', MODE], ['gift', 'Gift']] as const).map(([id, text]) => <button key={id} aria-pressed={way === id} onClick={() => { setWay(id); setCollection(false); setNotice(''); }}>{text}</button>)}</div>
        <h2 className={flat && !battling ? 'k-flat-title' : 'k-hidden'}>{category}</h2>
        {battling && stageBox && createPortal(<Seats b={b} scene={stageScene}/>, stageBox)}
        {pack && !flat && way === 'rip' && <span className="k-hint">{touch ? 'Double-tap' : 'Double-click'} any {money(pack.price)} pack to open it. Grab one to throw it.</span>}
      </section>

      {collection ? <CollectionBoard cards={rips} packs={packs} offers={shop.offers} wallet={shop.address} on={real?.on} step={sale?.step ?? ''} problem={saleError} onSell={card => void sellOne(card)} onShare={setSharing} onClose={() => setCollection(false)}/> : battling ? <BattleBoard b={b}/> : gifting ? <GiftBoard g={g} now={now}/> : rooming ? <RoomBoard/> : <section className="g-center k-board" aria-label="Prizes and pulls">
        <div className="k-tabs"><div role="tablist" aria-label="Prizes and pulls">{([['inside', "What's inside"], ['pulls', 'Latest pulls']] as const).map(([id, label]) => <button key={id} role="tab" aria-selected={board === id} onClick={() => setBoard(id)}>{label}</button>)}</div>
          {board === 'inside' && <span className="k-tiers" role="group" aria-label="Rarity">{[...TIERS].reverse().map(t => <button key={t} aria-pressed={tier === t} style={heat(t)} onClick={() => setTier(t)}><i/>{TIER_NAME[t]}{pack && <small>{percent(pack.odds[t])}</small>}</button>)}</span>}
          <button className="k-expand" aria-expanded={tall} onClick={() => setTall(!tall)}>{tall ? 'Show less' : 'See all'}</button>
        </div>
        <div className="k-row" role="tabpanel" tabIndex={0} key={`${board}${pack?.code}${tier}`}>
          {board === 'inside' && (inside.value ? inside.value.data.length ? inside.value.data.map(c => tile(c, c.grade || TIER_NAME[c.tier], c.id)) : <p className="k-note">No {TIER_NAME[tier].toLowerCase()} cards are listed right now.</p> : <p className="k-note">{inside.error ?? 'Loading cards…'}</p>)}
          {board === 'pulls' && (pulls.value ? pulls.value.data.slice(0, 24).map(p => tile(p, `${ago(p.at, now)} by ${p.wallet}`, p.id + p.at, p)) : <p className="k-note">{pulls.error ?? 'Loading pulls…'}</p>)}
        </div>
      </section>}

      <div className="k-side">{battling ? <BattleTicket b={b} shown={shown}/> : gifting ? <GiftTicket g={g} shown={shown} pack={pack} onPack={setCode}/> : rooming ? <RoomTicket o={o} shown={shown} pack={pack} onPack={setCode}/> : <aside className="g-ticket k-ticket" aria-label="Rip packs" data-coming={!list.value && !list.error}>
        <div className="g-ticketheading"><h3>Rip</h3>{selling ? <span className="k-money" role="group" aria-label="Real or demo packs"><button aria-pressed={!demo} onClick={() => { setDemo(false); setNotice(''); setProblem(''); }}>{real!.on === 'devnet' ? 'Test money' : 'Real'}</button><button aria-pressed={demo} onClick={() => { setDemo(true); setNotice(''); setProblem(''); }}>Demo</button></span> : <span>Demo, replays real pulls</span>}</div>
        {free.some(f => f !== present) && <div className="k-waiting" role="status"><strong>🎁 Free packs for you</strong><ul>{free.filter(f => f !== present).map(f => <li key={f.id}><span>{freeLeft(f)} × {money(f.pack.price)} {f.pack.category}</span><button className="g-secondary" onClick={() => { setCategory(f.pack.category); setCode(f.pack.code); setNotice(''); }}>Show</button></li>)}</ul></div>}
        {shop.waiting.length > 0 && <div className="k-waiting" role="status"><strong>Waiting to open</strong><ul>{shop.waiting.map(w => <li key={w.memo}><span>{money(w.price)} {w.category}</span><button className="g-secondary" disabled={!!shop.step || !!opening} onClick={() => void openWaiting(w)}>{shop.step === 'opening' ? 'Opening…' : 'Open'}</button></li>)}</ul></div>}
        {pack ? <><div className="k-scroll">
          <div className="k-editions" role="radiogroup" aria-label="Pack">{shown.map(p => <button key={p.code} role="radio" aria-checked={p === pack} style={{ '--heat': heatColour(0.24 + 0.76 * priceHeat(p.price)) } as CSSProperties} title={`${p.edition.startsWith('$') ? p.category : p.edition}, ${money(p.price)}`} onClick={() => { setCode(p.code); setNotice(''); }}><i/>{money(p.price)}{shown.filter(o => o.price === p.price).length > 1 && <small>{p.edition}</small>}</button>)}</div>
          {present ? <div className="g-fields"><div className="g-field"><label>{present.note || 'A gift from a friend'}</label><div className="g-amountrow"><output>Free</output><span className="k-token">{plural(freeLeft(present), 'pack')} left</span></div><small>{money(pack.price)} {pack.category} pack, already paid for</small></div></div> : <div className="g-fields"><div className="g-field"><label>You pay</label><div className="g-amountrow"><output>{(pack.price * count).toLocaleString('en-US')}</output><span className="k-token">USDC</span>
              <span className="k-count" role="group" aria-label="How many packs"><button aria-label="One pack fewer" disabled={count <= 1} onClick={() => setCount(count - 1)}>−</button><b aria-live="polite">{count}</b><button aria-label="One pack more" disabled={count >= MAX_PACKS} onClick={() => setCount(count + 1)}>+</button></span></div>
              <small>{count} × {money(pack.price)} {pack.edition.startsWith('$') ? pack.category : pack.edition} pack</small></div>
            <span className="g-downarrow" aria-hidden="true">↓</span>
            <div className="g-field"><label>You receive</label><div className="g-amountrow"><output>{pack.category === 'Watches' ? plural(count, 'watch or card', 'watches or cards') : plural(count, 'graded card')}</output></div><small>{count > 1 ? 'Each worth' : 'Worth'} {money(pack.ranges.common.from)} or more</small></div></div>}
          {!present && (!buying || pack.turbo) && <label className="k-switch"><span><strong>Auto-sell commons</strong><small>{autoSell ? `Commons turn into USDC at ${pack.buyback}% of their value. You decide about the rest.` : 'Off. You decide about every card.'}</small></span><input type="checkbox" role="switch" checked={autoSell} onChange={e => setAutoSell(e.target.checked)}/></label>}
          <Odds pack={pack}/>
          <div className="g-details"><div className="g-detail"><span>Cards in stock</span><span>{stock.toLocaleString('en-US')}</span></div><div className="g-detail"><span>Sell it straight back for</span><span>{pack.buyback}% of its value</span></div>
            {back !== null && !(buying && real!.on === 'devnet') && <div className="g-detail" title="Average card value × buyback, as a share of the pack price"><span>Average return if sold back</span><span>{back.toFixed(1)}%</span></div>}</div>
          </div><div className="k-buy"><p className="k-note" aria-live="polite">{problem || notice}{(list.value?.stale || pulls.value?.stale) && ' The supplier is not answering, so these figures may be a few minutes old.'}</p>{elsewhere && <button className="m-link" onClick={elsewhere}>Real packs are on Solana</button>}{present ? <button className="g-action k-gift" ref={ripButton} disabled={preparing || unwrapping} onClick={() => void start()}><span aria-hidden="true">🎁</span> {preparing || unwrapping ? 'Getting your pack…' : 'Open gift pack'}</button> : buying ? <button className="g-action" ref={ripButton} disabled={preparing || !!shop.step} onClick={() => void start()}>{preparing ? 'Getting your cards…' : !real!.wallet ? 'Connect wallet to buy' : count > 1 ? `Buy ${count} packs` : 'Buy this pack'}</button> : <button className="g-action" ref={ripButton} disabled={preparing || !pulls.value?.data.length} onClick={() => void start()}>{preparing ? `Getting your ${count > 1 ? 'cards' : 'card'}…` : pulls.value ? count > 1 ? `Rip ${count} demo packs` : 'Rip a demo pack' : pulls.error ? 'Pulls did not load' : 'Loading…'}</button>}</div>
        </> : <p className="k-note">{list.value ? 'No packs are open in this category right now.' : 'Loading…'}</p>}
      </aside>}
        <CollectionBox cards={rips} onOpen={() => setCollection(true)}/>
      </div>
    </div>
    {b.fight && <Fight key={`${b.fight.battle.promise}${b.fight.from}`} fight={b.fight} b={b} scene={stageScene} sound={sound.current} onWon={won}/>}

    {inRoom && <RoomView o={o} scene={stageScene} sound={sound.current} box={box} inert={!!sharing} onWon={won} onShare={setSharing}/>}

    {covered && onScreen && <GiftScreen g={g} box={box}/>}
    {covered && visit.here && <Welcome v={visit} flat={flat} box={box} busy={preparing || unwrapping} problem={problem} pointer={pointer} onOpen={() => void unwrap()} onWatch={watch} onLeave={leave}
      onShare={() => { if (visit.gift?.mine) setSharing({ pack: visit.gift.pack, card: visit.gift.mine, gift: visit.gift.id, note: visit.gift.note }); }}/>}

    {opening && current && <div className="k-opening" inert={!!sharing} ref={dialog} role="dialog" aria-modal="true" aria-label="Opening packs" tabIndex={-1} data-phase={phase} data-flat={flat} onKeyDown={keys} {...pointer}>
      {opening.rips.length > 1 && phase !== 'tally' && <p className="k-place"><b>{opening.at + 1}</b> of {opening.rips.length}</p>}
      <div className="k-corner"><button onClick={() => setSoundOn(sound.current?.toggle() ?? false)} aria-pressed={soundOn}>{soundOn ? 'Sound on' : 'Sound off'}</button>{!['shown', 'selling', 'tally'].includes(phase) && <button onClick={() => scene.current?.skip()}>Skip</button>}</div>
      <p className="k-hidden" aria-live="polite">{phase === 'sealed' ? 'The pack is ready to open.' : phase === 'facedown' ? 'The card is face down.' : phase === 'shown' ? `${current.card.name}, ${TIER_NAME[current.card.tier]}, worth ${money(current.card.value)}` : ''}</p>
      {phase === 'sealed' && <div className="k-prompt"><strong>Burn it open</strong><span>Press and drag across the metal</span><span className="k-done" ref={melted}/><button className="g-connect" data-next onClick={() => scene.current?.melt()}>Open it for me</button></div>}
      {(phase === 'climbing' || phase === 'facedown' || phase === 'turning') && <ol className="k-scale" aria-hidden="true">{TIERS.map((t, i) => <li key={t} style={heat(t)} data-lit={i <= reached} data-now={i === reached}>{TIER_NAME[t]}</li>)}</ol>}
      {phase === 'facedown' && <div className="k-prompt k-prompt-low"><button className="g-connect" data-next onClick={() => scene.current?.release()}>Turn it over</button></div>}
      {phase === 'shown' && <Result key={current.key} opening={opening} flat={flat} busy={preparing || !!shop.step} selling={sale} ago={ago(current.card.at, now)} onPlace={place} onNext={next} onRest={layOut} onShare={() => share(current)} onFinish={finish}/>}
      {phase === 'tally' && <Tally opening={opening} busy={preparing || !!shop.step} selling={sale} onTurn={t => sound.current?.card(t)} onShare={share} onFinish={finish}/>}
    </div>}
    {checkout && real?.wallet && (buying || shop.step) && <Checkout pack={checkout.pack} count={checkout.count} turbo={autoSell && !!checkout.pack.turbo} test={real.on === 'devnet'} balance={shop.balance} step={shop.step} problem={payError} onPay={() => void pay()} onTrade={real.trade} onClose={() => setCheckout(null)}/>}
    {sharing && <ShareSheet {...sharing} wallet={wallet} onClose={() => setSharing(null)}/>}
  </>;
}
