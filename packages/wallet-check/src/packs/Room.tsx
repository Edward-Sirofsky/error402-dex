// A room of Rumble, over the whole page: the lobby with its code, every round, the winner, and the chat next to all of it.
// The same view works on a phone, on a desktop and on a big screen at an event. The clock is the server's, so everybody rips together.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type RefCallback } from 'react';
import { cents, type BattleCard } from '../../../battles/src/engine';
import { cardsOf, ENTRY, FILL, MAX_PLAYERS, MAX_TEXT, MODE, nameOf, placeOf, RANK_MS, ROUND_MS, winnerOf, type Room, type Round } from '../../../rumble/src/rules';
import { nth, shortName } from '../../../gifts/src/gift';
import { sellBack } from '../../../packs/src/demo';
import { TIERS } from '../../../packs/src/types';
import { Brand } from '../Brand';
import { Qr } from '../Qr';
import { rects } from './Battle';
import { here } from './clock';
import type { Won } from './Fight';
import { trapTab } from './focus';
import { dropMinis, fetchMini, Mini } from './mini';
import { CopyLink } from './Gift';
import { heatColour, priceHeat, TIER_HEAT, TIER_NAME } from './heat';
import { heat, money, picture } from './Results';
import type { PackScene } from './scene';
import type { Sharing } from './Share';
import type { PackSound } from './sound';
import type { RoomDesk } from './useRoom';
import './room.css';

const wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches, touch = () => matchMedia('(pointer: coarse)').matches;
const some = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
/** Said before anybody joins: whoever goes out first has opened one pack of their two. */
const FIRST_OUT = 'If you go out in round 1, your second pack stays in the game.';
const QUICK = ['🔥', '😱', '👏', '😂', 'GG'];

export function RoomView({ o, scene, sound, box, inert, onWon, onShare }: { o: RoomDesk; scene: PackScene | null; sound: PackSound | null; box: RefCallback<HTMLElement>; inert?: boolean; onWon: (cards: Won[]) => void; onShare: (what: Sharing) => void }) {
  const room = o.room, root = useRef<HTMLDivElement>(null), playing = isPlaying(room), [soundOn, setSoundOn] = useState(sound?.on ?? true), [asleep, setAsleep] = useState(!!sound?.on && sound.asleep), [full, setFull] = useState(false), [wide, setWide] = useState<boolean | null>(null);
  useEffect(() => { root.current?.focus({ preventScroll: true }); const see = () => setFull(!!document.fullscreenElement); document.addEventListener('fullscreenchange', see); return () => { document.removeEventListener('fullscreenchange', see); if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); }; }, []);
  // On a phone the keyboard takes the lower half; the room moves up with it, so the line being typed stays in sight. Some phones push the page up as well.
  useEffect(() => { const v = window.visualViewport; if (!v) return; const fit = () => { if (v.scale > 1.01) return; const s = root.current?.style; s?.setProperty('--tall', `${v.height}px`); s?.setProperty('--push', `${Math.max(0, v.offsetTop)}px`); const typing = touch() && v.height < 560 && !!root.current?.contains(document.activeElement) && document.activeElement?.tagName === 'INPUT'; root.current?.setAttribute('data-short', String(typing)); root.current?.setAttribute('data-tiny', String(typing && v.height < 330)); }, seen = root.current;
    // A folded phone is just as low without a keyboard, so what counts is whether somebody is typing.
    fit(); v.addEventListener('resize', fit); v.addEventListener('scroll', fit); seen?.addEventListener('focusin', fit); seen?.addEventListener('focusout', fit); const late = () => setTimeout(fit); seen?.addEventListener('focusout', late); return () => { v.removeEventListener('resize', fit); v.removeEventListener('scroll', fit); seen?.removeEventListener('focusin', fit); seen?.removeEventListener('focusout', fit); seen?.removeEventListener('focusout', late); }; }, []);
  // Nobody touches their phone while they wait for the start or watch, so the screen is asked to stay on.
  const open = !!room && room.state !== 'closed';
  useEffect(() => { if (!open || !('wakeLock' in navigator)) return; let gone = false, lock: WakeLockSentinel | null = null; const hold = () => { if (!document.hidden && (!lock || lock.released)) void navigator.wakeLock.request('screen').then(got => { if (gone) void got.release(); else lock = got; }).catch(() => undefined); }; hold(); document.addEventListener('visibilitychange', hold); return () => { gone = true; document.removeEventListener('visibilitychange', hold); void lock?.release().catch(() => undefined); }; }, [open]);
  const wake = () => { if (asleep) { sound?.wake(); setTimeout(() => setAsleep(false)); } };
  return <div className={`o-room ${playing ? 'k-opening' : 'f-over'}`} ref={root} inert={inert} role="dialog" aria-modal="true" aria-label={`${MODE} room`} tabIndex={-1} data-flat={!scene} data-host={o.host} data-chat={!!room && room.state !== 'closed'} onClickCapture={wake} onKeyDown={e => trapTab(e, root.current)}>
    <header className="o-top"><Brand/><span>
      <button onClick={() => { if (!asleep) setSoundOn(sound?.toggle() ?? false); }} aria-pressed={soundOn && !asleep}>{asleep ? 'Tap for sound' : soundOn ? 'Sound on' : 'Sound off'}</button>
      {!touch() && <button onClick={() => void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => undefined)}>{full ? 'Smaller' : 'Full screen'}</button>}
      <button onClick={o.leave}>Leave</button></span></header>
    {!room ? o.problem ? <Word title="No room here" text={o.problem} onLeave={o.leave}/> : <div className="o-main o-word"><h1>Opening the room…</h1></div>
      : room.state === 'closed' ? <Word title="This room is closed" text="The host has left, or nobody started it in time." onLeave={o.leave}/>
      : playing ? <Show key={`${room.id}${room.game}`} o={o} room={room} scene={scene} sound={sound} onWon={onWon} onShare={onShare} wide={wide ?? o.host} setWide={setWide}/> : <Lobby o={o} room={room} box={box} scene={scene}/>}
    {room && room.state !== 'closed' && <Chat o={o} room={room}/>}
  </div>;
}
const Word = ({ title, text, onLeave }: { title: string; text: string; onLeave: () => void }) => <div className="o-main o-word"><div className="k-result"><h1>{title}</h1><p>{text}</p><button className="g-action" onClick={onLeave}>Go to the packs</button></div></div>;
export const isPlaying = (room: Room | null) => !!room && (room.state === 'running' || room.state === 'over');

/** Stands in for the pack where the browser cannot draw it in 3D. */
const FlatPack = ({ pack, still }: { pack: Room['pack']; still?: string }) => still ? <span className="o-pack o-alone" data-real="true"><img src={still} alt=""/></span> : <span className="o-pack o-alone" style={{ '--pack': heatColour(0.24 + 0.76 * priceHeat(pack.price)) } as CSSProperties}><i>402</i></span>;

function Lobby({ o, room, box, scene }: { o: RoomDesk; room: Room; box: RefCallback<HTMLElement>; scene: PackScene | null }) {
  const { players, bots, me, pack } = room, n = players.length, robot = useMemo(() => new Set(bots), [bots]), phone = typeof navigator !== 'undefined' && !!navigator.share && touch(), starting = room.state === 'starting', [chosen, setChosen] = useState(0);
  const fill = FILL.filter(f => f > n && f <= room.most);
  // What the first round needs is made now, so the count runs without a hitch.
  useEffect(() => { if (!scene) return; const later = setTimeout(() => void scene.prepare(pack), 1200); return () => clearTimeout(later); }, [scene, pack.code]);
  return <div className="o-main o-lobby">
    <div className="o-join"><Qr text={o.link} label="QR code with the link to this room"/><div><h1>Scan to join</h1><p>{money(pack.price)} {pack.category} packs, {ENTRY} each. Real cards, demo packs.</p><small>{FIRST_OUT}</small>
      <div className="f-row"><CopyLink link={o.link} className="g-secondary"/>{phone && <button className="g-secondary" onClick={() => void navigator.share({ title: MODE, text: `Rip ${money(pack.price)} ${pack.category} packs with me. The better half stays in, until one is left.`, url: o.link }).catch(() => undefined)}>Share</button>}</div></div></div>
    <div className="f-stage o-stage" ref={box}>{!scene && <FlatPack pack={pack}/>}</div>
    {o.host && !starting && room.asks.length > 0 && <Door o={o} room={room}/>}
    <div className="o-people"><p><b>{n}</b> {n === 1 ? 'player' : 'players'}{room.watching > 0 && `, ${room.watching} watching`}</p>
      <ul>{[...players].reverse().map(p => { const name = nameOf(room.id, p), text = <>{p === me?.n ? `You, ${name}` : name}{robot.has(p) && <small>Bot</small>}</>; return <li key={p} data-you={p === me?.n} data-bot={robot.has(p)}>
        {o.host && p !== me?.n && !starting ? <><button aria-expanded={chosen === p} onClick={() => setChosen(chosen === p ? 0 : p)}>{text}</button>{chosen === p && <button className="o-out" aria-label={`Remove ${name} from the game`} onClick={() => { setChosen(0); void o.remove(p); }}>Remove</button>}</> : text}</li>; })}</ul></div>
    <div className="o-do">{o.problem && <p className="k-note" role="alert">{o.problem}</p>}
      {o.host ? <>{fill.length > 0 && <div className="o-fill" role="group" aria-label="Fill up with bots"><span>Bots, up to</span>{fill.map(f => <button key={f} disabled={o.busy} onClick={() => void o.bots(f)}>{f}</button>)}</div>}
        <button className="g-action" disabled={o.busy || starting || n < 2} onClick={() => void o.start()}>{starting ? 'Dealing the cards…' : n < 2 ? 'Waiting for players' : `Start with ${n} players`}</button></>
        : <p className="o-wait">{starting ? 'Dealing the cards…' : me?.plays ? <>You are <b>{nameOf(room.id, me.n)}</b>. The host starts the game.</> : me?.door === 'asks' ? <>You are <b>{nameOf(room.id, me.n)}</b>. Waiting for the host to let you in.</> : me?.door === 'out' ? 'You are not in this game. You can still watch.' : 'You are watching. The host starts the game.'}</p>}
      {me && me.door !== 'out' && <button className="m-link" disabled={o.busy || starting} onClick={() => void (me.plays || me.door === 'asks' ? o.watch() : o.play())}>{me.plays || me.door === 'asks' ? 'Just watch' : me.door === 'watches' ? 'Ask to play' : 'Play too'}</button>}</div>
  </div>;
}

/** The door of a private room, for the host: everybody who wants to play. Their own screen tells them the same name. */
function Door({ o, room }: { o: RoomDesk; room: Room }) {
  const { asks } = room;
  return <section className="o-door" aria-label="At the door"><header><p aria-live="polite"><b>{asks.length}</b> at the door</p>{asks.length > 1 && <button className="g-secondary" onClick={() => void o.let('all')}>Let all in</button>}</header>
    <ul>{asks.map(n => { const name = nameOf(room.id, n); return <li key={n}><span>{name}</span><button className="o-nope" aria-label={`Do not let ${name} in`} onClick={() => void o.remove(n)}>✕</button><button className="o-let" aria-label={`Let ${name} in`} onClick={() => void o.let(n)}>Let in</button></li>; })}</ul></section>;
}

type How = 'mine' | 'few' | 'all';
type View = { at: number; round: Round; /** Somebody came in halfway, or changed what they look at: the cards are pictures until the next round. */ late?: boolean };
/** What somebody sees of a round: their own pack, everybody's at once, or the last few side by side. */
export const howOf = (round: Round, me: number, wide: boolean): How => round.order.length <= 4 ? 'few' : !wide && !round.win && round.order.includes(me) ? 'mine' : 'all';
/** The places in the order they are shown, as indexes into the round. */
export const seatsOf = (round: Round, me: number, how: How) => how === 'mine' ? [round.order.indexOf(me)] : round.order.map((_, x) => x).sort((a, b) => round.win ? a - b : round.order[a]! - round.order[b]!);
/** One game from the first count to the winner. Whoever comes in late lands in the middle of it, together with everybody else. */
function Show({ o, room, scene, sound, onWon, onShare, wide, setWide }: { o: RoomDesk; room: Room; scene: PackScene | null; sound: PackSound | null; onWon: (cards: Won[]) => void; onShare: (what: Sharing) => void; wide: boolean; setWide: (on: boolean) => void }) {
  const me = room.me?.plays ? room.me.n : 0, root = useRef<HTMLDivElement>(null), latest = useRef(room), save = useSaved(room, me, onWon), wideNow = useRef(wide); latest.current = room; wideNow.current = wide;
  const [view, setView] = useState<View | null>(null), [up, setUp] = useState<ReadonlySet<number>>(new Set()), [turned, setTurned] = useState<ReadonlySet<number>>(new Set()), [steps, setSteps] = useState<Record<number, number>>({}), [ranked, setRanked] = useState(false), [ticks, setTicks] = useState(0), [still, setStill] = useState(''), [done, setDone] = useState(false);
  useEffect(() => {
    let gone = false; const { startsAt, length, pack } = room, from = (i: number) => here(startsAt + i * ROUND_MS), arena = scene?.enterArena();
    const until = async (time: number) => { for (let left = time - Date.now(); !gone && left > 0; left = time - Date.now()) await wait(Math.min(left, 200)); };
    const pictures = (cards: BattleCard[]) => Promise.all(cards.map(c => scene ? Promise.race([scene.loadCard(c).catch(() => null), wait(4500).then(() => null)]) : null));
    void (async () => {
      sound?.wake(); arena?.dim(priceHeat(pack.price)); if (scene && room.players.length > 4) void scene.portrait(pack).then(url => { if (!gone) setStill(url); }, () => undefined); let i = 0; while (i < length && Date.now() > from(i + 1) - 1500) i++;
      for (; i < length && !gone; i++) {
        while (!gone && !latest.current.rounds[i]) { if (latest.current.state === 'over' && Date.now() > from(length)) break; await wait(100); }
        const round = latest.current.rounds[i]; if (gone) return; if (!round) break; const start = from(i), n = round.order.length, mine = round.win ? -1 : round.order.indexOf(me);
        const see = () => howOf(round, me, wideNow.current), of = (how: How) => seatsOf(round, me, how).map(x => round.cards[x]!); let how = see(), images = how === 'all' ? null : pictures(of(how));
        if (how === 'all') for (const c of round.cards) fetchMini(c.front);
        const everybody = new Set(round.order.map((_, x) => x)), flip = (x: number) => setUp(old => new Set(old).add(x)), enter = async (late = false) => { setUp(new Set()); setTurned(new Set()); setSteps({}); setRanked(false); setView({ at: i, round, late }); await wait(40); };
        if (Date.now() > start + 1800) { // in the middle of a round: show where it stands
          await enter(true); arena?.dim(priceHeat(pack.price)); setUp(everybody); setTurned(everybody); await until(start + RANK_MS); setRanked(true); await until(from(i + 1) - 1300); continue;
        }
        await until(start - (i ? 1300 : 4600)); if (gone) return; await enter(); if (gone) return;
        how = see(); const seats = seatsOf(round, me, how), cards = of(how), lanes = !!arena && how !== 'all'; if (how !== 'all') images ??= pictures(cards);
        if (lanes) void arena.begin(rects(root.current), pack); else arena?.dim(priceHeat(pack.price));
        if (!i) for (let t = 3; t > 0 && !gone; t--) { await until(start - t * 1000); if (gone) return; if (Date.now() < start - t * 1000 + 500) { sound?.count(false); setTicks(t); } }
        await until(start); if (gone) return; setTicks(0); if (!i) sound?.count(true);
        // The room's cards turn from the lowest to the highest, so the best one is always the last.
        void (async () => { let hot = 0; const list = round.order.map((_, x) => x).reverse(), span = RANK_MS - 4300; for (const [k, x] of list.entries()) { await until(start + 3200 + span * (k / Math.max(1, list.length - 1)) ** 0.8); if (gone) return; setTurned(old => new Set(old).add(x)); if (see() !== 'all') continue; const t = TIERS.indexOf(round.cards[x]!.tier); if (t > hot) { hot = t; arena?.horizon(TIER_HEAT[round.cards[x]!.tier], 0.44 + t * 0.13); } if (k === list.length - 1 || TIERS.indexOf(round.cards[x]!.tier) > 1) sound?.card(round.cards[x]!.tier); } })();
        if (how !== 'all') void (async () => {
          const shown = await images; if (gone) return;
          if (arena) await arena.round(pack, shown!, cards.map(c => c.tier), length > 1 ? i / (length - 1) : 1, 1.15, { step: (s, t) => setSteps(old => ({ ...old, [seats[s]!]: t })), reveal: s => { if (gone) return; flip(seats[s]!); if (how === 'mine') { const t = cards[s]!.tier; if (see() === 'mine') arena.horizon(TIER_HEAT[t], 0.44 + TIERS.indexOf(t) * 0.13); } } });
          else { await until(start + 3400); seats.forEach(flip); sound?.card(cards[0]!.tier); }
        })();
        await until(start + RANK_MS); if (gone) return; setUp(everybody); setTurned(everybody); setRanked(true); if (mine >= 0 && !round.win) { if (mine < round.keep) sound?.hit(mine === 0 ? 'rare' : 'uncommon'); else sound?.fall(); } else sound?.push(0.4);
        if (lanes && how === 'few' && !round.win) { const sum = cards.reduce((a, c) => a + cents(c.value), 0) || 1; await arena.weigh(cards.map(c => cents(c.value) / sum), seats.indexOf(0), true); }
        await until(from(i + 1) - 1750); if (gone) return; if (lanes && i < length - 1) await arena.collect(1.2);
      }
      await until(from(length) - 700); if (gone) return; await arena?.collect(1.2); if (gone) return; setDone(true); setView(null); 
    })();
    const resize = () => { if (root.current?.querySelector('.b-ring')) scene?.arena?.resize(rects(root.current)); }; addEventListener('resize', resize);
    return () => { gone = true; removeEventListener('resize', resize); scene?.skip(); void scene?.arena?.end(); dropMinis(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a game is shown once, from where it is to its end
  }, []);

  const name = (n: number) => n === me ? 'You' : nameOf(room.id, n);
  if (done && room.rounds.length) return <Done o={o} room={room} me={me} name={name} save={save} sound={sound} scene={scene} onShare={onShare}/>;
  if (!view) return <div className="o-main o-word" ref={root}><h1>{room.length ? 'Get ready' : 'Dealing the cards…'}</h1><p>{some(room.players.length, 'player')}, {money(room.pack.price)} {room.pack.category} packs.</p></div>;
  const { round, at, late } = view, how = howOf(round, me, wide), seats = seatsOf(round, me, how), shown = how === 'all' || (late && how === 'mine') ? turned : up, n = round.order.length, champion = round.win ? name(round.order[0]!) : '', mine = round.order.indexOf(me), out = !!me && mine < 0, got = cardsOf(room.rounds.slice(0, at + 1), me).length;
  const title = round.win ? champion === 'You' ? 'You win!' : `${champion} wins!` : n === 2 ? 'The final' : n <= 4 ? 'Last ' + n : `Round ${at + 1}`;
  const line = round.win ? `${champion === 'You' ? 'Your' : 'The winner’s'} last ${some(n, 'pack')}` : !ranked ? n === 2 ? 'The better card wins' : `${n} rip, ${round.keep} ${round.keep === 1 ? 'stays' : 'stay'} in` : mine >= 0 ? mine < round.keep ? `${nth(mine + 1)} of ${n}. You’re through!` : `${nth(mine + 1)} of ${n}. You’re out, and you keep your ${got === 1 ? 'card' : `${got} cards`}.` : n === 2 ? `${name(round.order[0]!)} takes it` : `${round.keep} ${round.keep === 1 ? 'is' : 'are'} left`;
  return <div className="o-main o-show" ref={root} data-how={how}>
    <div className="o-head" key={`${at}${ranked}`} data-result={ranked && mine >= 0 && !round.win ? mine < round.keep ? 'in' : 'out' : undefined}><h2>{title}</h2><p aria-live="polite">{line}</p>{out && !round.win && <small>You finished {nth(placeOf(room.rounds, me))}. Your cards are safe.</small>}</div>
    {ticks > 0 && <p className="b-ticks" key={ticks} aria-hidden="true">{ticks}</p>}
    {how === 'all' ? <Wall round={round} price={room.pack.price} still={still} up={turned} ranked={ranked} name={name} me={me}/> : <ol className="b-seats o-seats" data-count={seats.length}>{seats.map((x, s) => { const card = shown.has(x) ? round.cards[x]! : null, lit = late ? undefined : steps[x], through = ranked && !round.win ? x < round.keep : null;
      return <li key={s} data-lead={ranked && x === 0} data-out={through === false}>
        {how === 'few' && <header><p className="b-name"><strong>{round.win ? `Pack ${s + 1}` : name(round.order[x]!)}</strong>{through !== null && <small>{through ? n === 2 ? 'Wins' : 'Through' : 'Out'}</small>}</p></header>}
        <div className="b-ring">{(!scene || late) && (card ? <img src={picture(card.front)} alt=""/> : <FlatPack pack={room.pack} still={still}/>)}</div>
        <p className="b-card" style={card ? heat(card.tier) : lit !== undefined ? heat(TIERS[lit]!) : undefined} data-up={!!card}>{card ? <><b><i/>{money(card.value)}</b><span>{shortName(card)}</span></> : lit !== undefined ? <span className="b-rise">{TIER_NAME[TIERS[lit]!]}{lit < 3 && '…'}</span> : null}</p>
      </li>; })}</ol>}
    {how === 'mine' && <Bars round={round} mine={mine} ranked={ranked}/>}
    {how !== 'few' && mine >= 0 && !round.win && <div className="g-periods w-ways o-view" role="group" aria-label="What you see">{([[true, 'Everyone'], [false, 'My pack']] as const).map(([on, text]) => <button key={text} aria-pressed={wide === on} onClick={() => { if (on === wide) return; setWide(on); scene?.arena?.veil(); setView(v => v && { ...v, late: true }); }}>{text}</button>)}</div>}
  </div>;
}

/** Everybody's card of this round as a row of bars, best first, with the line that cuts the room in half. */
function Bars({ round, mine, ranked }: { round: Round; mine: number; ranked: boolean }) {
  const top = Math.log(Math.max(2, ...round.cards.map(c => c.value))), low = Math.log(Math.max(1, Math.min(...round.cards.map(c => c.value)) * 0.6));
  return <ol className="o-bars" data-ranked={ranked} aria-hidden="true" style={{ '--keep': round.keep / round.cards.length } as CSSProperties}>{round.cards.map((c, i) => <li key={c.id} data-you={i === mine} data-in={i < round.keep} style={{ ...heat(c.tier), '--share': ranked ? 0.12 + 0.88 * (Math.log(Math.max(1, c.value)) - low) / Math.max(0.1, top - low) : 0.06, transitionDelay: `${ranked ? i * 9 : 0}ms` } as CSSProperties}/>)}</ol>;
}

/** The largest cards that fit `n` times into a place, with their prices under them. Where they would get tiny, as in a full room on a phone, the prices make way for the cards. */
export function fitWall(n: number, W: number, H: number) {
  const best = (gap: number, label: number) => { let top = { cols: 1, w: 0, score: 0 }; for (let cols = 1; cols <= n; cols++) { const rows = Math.ceil(n / cols), w = Math.min((W - gap * (cols - 1)) / cols, ((H - gap * (rows - 1)) / rows - label) / 1.62), even = n % cols === 0 || rows === 1 ? 1.16 : n % cols >= cols / 2 ? 1.04 : 1; if (w * even > top.score) top = { cols, w: Math.floor(w), score: w * even }; } return top; };
  let gap = 8, tiny = false, { cols, w } = best(gap, 24); if (w < 36) { gap = 5; tiny = true; ({ cols, w } = best(gap, 0)); }
  return { cols, w: Math.max(8, Math.min(w, 250)), gap, tiny };
}

/** Everybody's pack at once. They turn over from the lowest to the highest, then the room sorts itself and the lower half goes dark. */
function Wall({ round, price, still, up, ranked, name, me }: { round: Round; price: number; still: string; up: ReadonlySet<number>; ranked: boolean; name: (n: number) => string; me: number }) {
  const root = useRef<HTMLUListElement>(null), places = useRef(new Map<number, DOMRect>()), n = round.order.length, [size, setSize] = useState({ cols: 8, w: 60, gap: 8, tiny: false });
  useLayoutEffect(() => {
    const e = root.current!, fit = () => { const box = e.getBoundingClientRect(), W = Math.floor(box.width) - 2, H = Math.floor(box.height), next = fitWall(n, W, H); setSize(old => old.cols === next.cols && old.w === next.w && old.gap === next.gap && old.tiny === next.tiny ? old : next); };
    fit(); const watch = new ResizeObserver(fit); watch.observe(e); return () => watch.disconnect();
  }, [n]);
  const list = round.order.map((_, x) => x); if (!ranked && !round.win) list.sort((a, b) => round.order[a]! - round.order[b]!);
  useLayoutEffect(() => {
    const tiles = [...root.current!.querySelectorAll<HTMLElement>('[data-x]')], was = places.current; places.current = new Map(tiles.map(t => [Number(t.dataset.x), t.getBoundingClientRect()]));
    if (ranked && !calm()) for (const t of tiles) { const a = was.get(Number(t.dataset.x)), b = t.getBoundingClientRect(); if (a && (a.left !== b.left || a.top !== b.top)) t.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 900, easing: 'cubic-bezier(.3,.9,.3,1)' }); }
  }, [ranked, size, round]);
  return <ul className="o-wall" ref={root} data-ranked={ranked} data-tiny={size.tiny} style={{ '--cols': size.cols, '--gap': `${size.gap}px`, '--w': `${size.w}px`, '--pack': heatColour(0.24 + 0.76 * priceHeat(price)) } as CSSProperties}>{list.map(x => { const c = round.cards[x]!, open = up.has(x);
    return <li key={round.win ? c.id : round.order[x]} data-x={x} data-up={open} data-out={ranked && !round.win && x >= round.keep} data-best={ranked && x === 0} data-you={!round.win && round.order[x] === me} data-tag={size.w <= 92} style={heat(c.tier)}>
      <div className="o-flip">{still ? <span className="o-pack" data-real="true"><img src={still} alt=""/></span> : <span className="o-pack"><i>402</i></span>}<span className="o-face"><Mini id={c.front}/></span></div>
      <p><b>{open ? money(c.value) : size.w > 92 ? name(round.order[x]!) : ''}</b></p>{open && size.w > 92 && !round.win && <small>{name(round.order[x]!)}</small>}</li>; })}</ul>;
}

type Saver = ReturnType<typeof useSaved>;
/** The cards of this game are kept unless they are sold, also when somebody leaves in the middle. Each one only once. */
function useSaved(room: Room, me: number, onWon: (cards: Won[]) => void) {
  const place = `error402-room-saved-${room.id}-${room.game}`, count = () => { try { return Number(sessionStorage.getItem(place)) || 0; } catch { return saved.current; } }, saved = useRef(0), latest = useRef({ room, onWon }); latest.current = { room, onWon };
  const [settled, setSettled] = useState(() => count());
  const save = useRef((sell: boolean) => {
    const { room, onWon } = latest.current, open = room.rounds.filter((_, i) => Date.now() > here(room.startsAt + i * ROUND_MS + RANK_MS)), all = cardsOf(open, me), fresh = all.slice(count()); if (!fresh.length) return;
    try { sessionStorage.setItem(place, String(all.length)); } catch { /* private browsing */ } saved.current = all.length; setSettled(all.length);
    onWon(fresh.map(card => ({ card, rate: room.pack.buyback, sold: sell, paid: sell ? sellBack(card.value, room.pack.buyback) : 0 })));
  });
  useEffect(() => () => save.current(false), []);
  return { settled, save: (sell: boolean) => save.current(sell) };
}

function Done({ o, room, me, name, save, sound, scene, onShare }: { o: RoomDesk; room: Room; me: number; name: (n: number) => string; save: Saver; sound: PackSound | null; scene: PackScene | null; onShare: (what: Sharing) => void }) {
  const { rounds, pack } = room, winner = winnerOf(rounds), won = winner === me, mine = useMemo(() => me ? cardsOf(rounds, me).sort((a, b) => b.value - a.value) : [], [rounds, me]), [sold, setSold] = useState(false), [checked, setChecked] = useState<'' | 'busy' | 'yes' | 'no' | 'error'>(''), root = useRef<HTMLDivElement>(null);
  const total = (cards: BattleCard[]) => cards.reduce((sum, c) => sum + cents(c.value), 0) / 100, offer = mine.reduce((sum, c) => sum + cents(sellBack(c.value, pack.buyback)), 0) / 100, open = save.settled < mine.length, place = me ? placeOf(rounds, me) : 0;
  const top = [...new Set([winner, ...rounds.slice(0, -1).reverse().flatMap(r => r.order)])].slice(0, 3), rows = place > 3 ? [...top, me] : top, best = useMemo(() => cardsOf(rounds, winner).reduce((a, c) => c.value > a.value ? c : a), [rounds, winner]);
  useEffect(() => {
    let gone = false; const arena = scene?.enterArena(), at = () => rects(root.current)[0]; if (!scene || !arena) return;
    void Promise.race([scene.loadCard(best).catch(() => null), wait(4500).then(() => null)]).then(images => { if (!gone && at()) void arena.crown(at()!, images, best.tier, won); });
    const watch = new ResizeObserver(() => { if (at() && scene.arena?.bodies) arena.resize([at()!]); }); watch.observe(root.current!.querySelector('.b-ring')!); return () => { gone = true; watch.disconnect(); void arena.end(); };
  }, [scene, best, won]);
  const share = () => onShare({ pack, card: { ...mine[0], back: mine[0].back ?? null, at: '', wallet: '' }, rumble: { room: room.id, game: room.game, seat: o.seat(), place, seats: room.players.length, bots: room.bots.length, cards: mine.length, total: total(mine), others: mine.slice(1) } });
  const settle = (sell: boolean) => { save.save(sell); setSold(sell); if (sell) sound?.sell(); };
  const verify = async () => { setChecked('busy'); try { setChecked(await o.check() ? 'yes' : 'no'); } catch { setChecked('error'); } };
  return <div className="o-main o-done" data-won={won} ref={root}>
    <div className="o-head"><h2>{won ? 'You win' : `${name(winner)} wins`}<span> {MODE}</span>{won && '!'}</h2></div>
    <div className="o-hero" style={heat(best.tier)}><div className="b-ring">{!scene && <img src={picture(best.front)} alt=""/>}</div><p className="b-card" data-up="true"><b><i/>{money(best.value)}</b><span>{shortName(best)}</span></p></div>
    <section className="k-result o-result" aria-label="How it ended">
      <ol className="o-rank">{rows.map(p => <li key={p} data-you={p === me} data-first={p === winner}><span>{nth(placeOf(rounds, p))}</span><strong>{name(p)}</strong><b>{money(total(cardsOf(rounds, p)))}</b></li>)}</ol>
      {mine.length > 0 && <div className="o-mine"><button className="g-secondary f-tell f-dawn" aria-label={won ? 'Share your win' : 'Share your cards'} onClick={share}>Share{won && <i> your win</i>}</button><p><strong>Your {mine.length === 1 ? 'card' : `${mine.length} cards`}</strong><span>{open ? `Worth ${money(total(mine))}` : sold ? `Sold for ${money(offer)}` : 'In My collection'}</span></p>
        <ul>{mine.map(c => <li key={c.id} style={heat(c.tier)} title={c.name}><img src={picture(c.front)} alt={c.name}/><b>{money(c.value)}</b></li>)}</ul></div>}
      {o.problem && <p className="k-note" role="alert">{o.problem}</p>}
      <div className="k-actions">{o.host && <button className="g-action" disabled={o.busy} onClick={() => void o.again()}>{o.busy ? 'Setting it up…' : 'Play again'}</button>}
        {open && <><button className="g-secondary" onClick={() => settle(true)}>Sell {mine.length === 1 ? 'it' : 'all'} back<small>{money(offer)}</small></button><button className="g-secondary" onClick={() => settle(false)}>Keep {mine.length === 1 ? 'it' : 'all'}<small>Worth {money(total(mine))}</small></button></>}</div>
      {!o.host && <p className="o-wait">{room.me?.door === 'asks' ? 'Stay here. The host can let you in for the next game.' : room.me?.door === 'in' && o.plays ? 'Stay here, and you are in the next game.' : 'Stay here to watch the next game.'}</p>}
      <p className="g-fine">{checked === 'yes' ? 'Checked. The deck was sealed before the first player came in, and dealing it again gives exactly these cards.' : checked === 'no' ? 'This does not match the sealed deck. Please report this game.' : checked === 'error' ? 'The deck did not load. Try again in a moment.' : 'Demo cards.'}{checked !== 'yes' && checked !== 'no' && <button className="b-check" disabled={checked === 'busy'} onClick={() => void verify()}>{checked === 'busy' ? 'Dealing it again…' : 'Check that it was fair'}</button>}</p>
    </section>
  </div>;
}

function Chat({ o, room }: { o: RoomDesk; room: Room }) {
  const [text, setText] = useState(''), [chosen, setChosen] = useState(0), list = useRef<HTMLOListElement>(null), low = useRef(true), me = room.me;
  // New messages push the old ones up, unless somebody is reading further back.
  useLayoutEffect(() => { const e = list.current; if (e && low.current) e.scrollTop = e.scrollHeight; }, [o.chat]);
  const say = async (line: string) => { if (!line.trim()) return; low.current = true; if (await o.say(line) && line === text) setText(''); };
  return <aside className="o-chat" aria-label="Live chat">
    <h3>Live chat</h3>
    <ol ref={list} role="log" aria-live="polite" tabIndex={0} onScroll={e => { const t = e.currentTarget; low.current = t.scrollHeight - t.scrollTop - t.clientHeight < 40; }}>
      {!o.chat.length && <li className="o-first">Say hi to the room.</li>}
      {o.chat.map(m => <li key={m.n} data-chosen={chosen === m.n} onClick={o.host && touch() ? e => { if (!(e.target as Element).closest('button')) setChosen(chosen === m.n ? 0 : m.n); } : undefined} data-who={m.who === me?.n ? 'you' : m.who === 1 ? 'host' : undefined}><b>{m.who === me?.n ? 'You' : nameOf(room.id, m.who)}{m.who === 1 && <small>Host</small>}</b> <span>{m.text}</span>
        {o.host && <button className="o-more" aria-label={`Moderate the message from ${nameOf(room.id, m.who)}`} aria-expanded={chosen === m.n} onClick={() => setChosen(chosen === m.n ? 0 : m.n)}>⋯</button>}
        {chosen === m.n && o.host && <span className="o-rule"><button onClick={() => { setChosen(0); void o.hide(m.n); }}>Delete</button>{m.who !== 1 && <><button aria-label={`Mute ${nameOf(room.id, m.who)}`} onClick={() => { setChosen(0); void o.mute(m.who); }}>Mute</button><button aria-label={`Remove ${nameOf(room.id, m.who)} from the game`} onClick={() => { setChosen(0); void o.remove(m.who); }}>Remove</button></>}</span>}</li>)}</ol>
    {me && <><div className="o-quick" role="group" aria-label="Quick messages">{QUICK.map(q => <button key={q} disabled={me.muted} onClick={() => void say(q)}>{q}</button>)}</div>
      {o.said && <p className="o-no" role="alert">{o.said}</p>}
      <form className="o-say" onSubmit={e => { e.preventDefault(); void say(text); }}><input value={text} maxLength={MAX_TEXT} disabled={me.muted} placeholder={me.muted ? 'The host has muted you' : 'Say something'} aria-label="Your message" enterKeyHint="send" autoComplete="off" onChange={e => setText(e.target.value)}/><button type="submit" disabled={me.muted || !text.trim()}>Send</button></form></>}
  </aside>;
}

// ---- On the page: the panel that opens a room, and how it works ------------------------------------------------------

type Offer = { code: string; category: string; edition: string; price: number };
const warm = (price: number) => ({ '--heat': heatColour(0.24 + 0.76 * priceHeat(price)) }) as CSSProperties;
export function RoomTicket({ o, shown, pack, onPack }: { o: RoomDesk; shown: Offer[]; pack?: Offer; onPack: (code: string) => void }) {
  const open = o.room && o.room.state !== 'closed' ? o.room : null;
  if (open) return <aside className="g-ticket k-ticket" aria-label={MODE}><div className="g-ticketheading"><h3>{o.host ? 'Your room is open' : 'You are in a room'}</h3><span>Demo</span></div>
    <div className="k-scroll"><div className="g-fields"><div className="g-field"><label>In the room</label><div className="g-amountrow"><output>{some(open.players.length, 'player')}</output></div><small>{open.asks.length ? `${open.asks.length} at the door` : `${money(open.pack.price)} ${open.pack.category} packs`}</small></div></div></div>
    <div className="k-buy">{o.problem && <p className="k-note" role="alert">{o.problem}</p>}<button className="g-action" onClick={o.enter}>Go back in</button>{o.host && <button className="g-secondary" disabled={o.busy} onClick={() => void o.close()}>Close the room</button>}</div></aside>;
  return <aside className="g-ticket k-ticket" aria-label={MODE}><div className="g-ticketheading"><h3>{MODE}</h3><span>Demo, nobody pays</span></div>
    {pack ? <><div className="k-scroll">
      <div className="k-editions" role="radiogroup" aria-label="Pack">{shown.map(p => <button key={p.code} role="radio" aria-checked={p === pack} style={warm(p.price)} onClick={() => onPack(p.code)}><i/>{money(p.price)}{shown.filter(x => x.price === p.price).length > 1 && <small>{p.edition}</small>}</button>)}</div>
      <div className="g-fields b-stakes"><div className="g-field"><label>Entry</label><div className="g-amountrow"><output>{some(ENTRY, 'pack')}</output></div><small>{money(pack.price * ENTRY)} each</small></div>
        <div className="g-field"><label>Players</label><div className="g-amountrow"><output>Up to {MAX_PLAYERS}</output></div><small>Friends, a crowd or bots</small></div></div>
      <label className="k-switch"><span><strong>I play too</strong><small>{o.plays ? 'You rip too, and you see everyone’s packs.' : 'You only host. Good for a big screen.'}</small></span><input type="checkbox" role="switch" checked={o.plays} onChange={e => o.setPlays(e.target.checked)}/></label>
      <label className="k-switch"><span><strong>Private room</strong><small>{o.closed ? 'You let each player in. Everyone else can only watch.' : 'Off: anyone with the link can play.'}</small></span><input type="checkbox" role="switch" checked={o.closed} onChange={e => o.setClosed(e.target.checked)}/></label>
    </div><div className="k-buy">{o.problem && <p className="k-note" role="alert">{o.problem}</p>}<button className="g-action" disabled={o.busy} onClick={() => void o.make(pack.code)}>{o.arriving ? 'Joining the room…' : o.busy ? 'Opening the room…' : 'Open a room'}</button></div></> : <p className="k-note">Loading…</p>}
  </aside>;
}
export function RoomBoard() {
  return <section className="g-center k-board b-board" aria-label={`About ${MODE}`}><div className="k-tabs"><div role="tablist" aria-label={`About ${MODE}`}><button role="tab" aria-selected="true">How it works</button></div></div>
    <div className="b-how"><div><strong>Everybody rips at once</strong><p>The whole room opens the same pack at the same second.</p></div><div><strong>The better half stays</strong><p>Half the room goes out every round, until one is left.</p></div><div><strong>You keep your cards</strong><p>Every card you rip is yours. {FIRST_OUT} The winner rips the last packs too.</p></div><div><strong>Join with a link</strong><p>Send the link or show the code. No name, no sign-up. Make the room private to choose who plays.</p></div></div></section>;
}
