// One battle, from the first pack to the winner's table. The cards were dealt before this starts; here they are only shown.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { cents, check, pot, type BattleCard } from '../../../battles/src/engine';
import { sellBack } from '../../../packs/src/demo';
import { TIERS } from '../../../packs/src/types';
import { useCount } from '../count';
import { rects } from './Battle';
import { trapTab } from './focus';
import { heatColour, TIER_NAME } from './heat';
import { heat, money, picture } from './Results';
import type { PackScene } from './scene';
import type { PackSound } from './sound';
import { loadDecks, mine, type Battles, type Fight as Playing } from './useBattles';

export type Won = { card: BattleCard; sold: boolean; paid: number; rate: number };
const wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function Count({ value }: { value: number }) { const now = useCount(value); return <>{money(now === value ? value : Math.round(now))}</>; }

export function Fight({ fight, b, scene, sound, onWon }: { fight: Playing; b: Battles; scene: PackScene | null; sound: PackSound | null; onWon: (cards: Won[]) => void }) {
  const { battle, replay } = fight, deal = battle.deal!, me = mine(battle), rounds = battle.rounds, n = battle.seats.length;
  const [at, setAt] = useState(-1), [up, setUp] = useState<boolean[][]>(() => rounds.map(() => battle.seats.map(() => false))), [steps, setSteps] = useState<number[]>([]);
  const [settled, setSettled] = useState(0), [ended, setEnded] = useState(false), [ticks, setTicks] = useState(0), [soundOn, setSoundOn] = useState(sound?.on ?? true), [asleep, setAsleep] = useState(false);
  const root = useRef<HTMLDivElement>(null), skipped = useRef(false), places = useRef(new Map<string, DOMRect>());
  const totals = battle.seats.map((_, s) => deal.cards.reduce((sum, row, r) => sum + (up[r][s] ? cents(row[s].value) : 0), 0) / 100);
  const best = Math.max(...totals), leader = settled > 0 || ended ? totals.indexOf(best) : -1;

  useEffect(() => {
    let gone = false; const hold = async (ms: number) => { const until = performance.now() + ms; while (!gone && !skipped.current && performance.now() < until) await wait(30); }, over = () => gone || skipped.current;
    const pictures = (r: number) => Promise.all(deal.cards[r]?.map(c => scene ? Promise.race([scene.loadCard(c).catch(() => null), wait(7000).then(() => null)]) : null) ?? []);
    const show = (r: number, s: number) => setUp(old => old.map((row, i) => i === r ? row.map((v, j) => v || j === s) : row));
    void (async () => {
      const arena = scene?.enterArena(); let next = pictures(0); sound?.wake(); setAsleep(!!sound?.on && sound.asleep);
      await arena?.begin(rects(root.current), rounds[0]); let sum = battle.seats.map(() => 0), lead = -1;
      // Friends start together: everybody counts down to the same moment.
      while (!over()) { const left = Math.ceil((fight.from - Date.now()) / 1000); if (left <= 0) break; if (left <= 3) { sound?.count(false); setTicks(left); } await hold((fight.from - Date.now()) % 1000 || 1000); }
      if (!over()) { setTicks(0); sound?.count(true); }
      for (let r = 0; r < rounds.length && !over(); r++) {
        const images = await next; if (over()) break; next = pictures(r + 1); setAt(r); setSteps([]);
        // Long battles speed up in the middle; the first and the last round always get their time.
        const pace = r === 0 || r === rounds.length - 1 ? 1 : rounds.length > 6 ? 2.8 : rounds.length > 4 ? 1.7 : 1.1, tiers = deal.cards[r].map(c => c.tier);
        if (arena) await arena.round(rounds[r], images, tiers, rounds.length > 1 ? r / (rounds.length - 1) : 0.5, pace, { step: (s, t) => setSteps(old => { const now = [...old]; now[s] = t; return now; }), reveal: s => { if (!gone) show(r, s); } });
        else { await hold(700); deal.cards[r].forEach((c, s) => { show(r, s); if (!over()) sound?.card(c.tier); }); }
        if (over()) break;
        await hold(calm() ? 250 : 420 / pace); sum = sum.map((v, s) => v + cents(deal.cards[r][s].value)); const all = sum.reduce((a, v) => a + v, 0) || 1, top = sum.indexOf(Math.max(...sum)); setSettled(r + 1);
        await arena?.weigh(sum.map(v => v / all), top, lead >= 0 && top !== lead); lead = top; if (over()) break;
        await hold((r === rounds.length - 1 ? 900 : 620) / pace); if (over()) break; await arena?.collect(pace);
      }
      if (gone) return;
      setUp(old => old.map(row => row.map(() => true))); setSettled(rounds.length); setTicks(0); await wait(30); if (gone) return;
      root.current?.querySelectorAll<HTMLElement>('[data-card]').forEach(e => places.current.set(e.dataset.card!, e.getBoundingClientRect()));
      setEnded(true); if (!replay) b.finish(battle); if (arena) await arena.flood(deal.winner, deal.winner === me); else if (deal.winner === me) sound?.hit('epic'); else sound?.fall();
    })();
    const resize = () => scene?.arena?.resize(rects(root.current)); addEventListener('resize', resize);
    return () => { gone = true; removeEventListener('resize', resize); scene?.skip(); void scene?.arena?.end(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a battle is played once, from beginning to end
  }, [battle]);
  useEffect(() => { (root.current?.querySelector<HTMLElement>('[data-next]') ?? root.current)?.focus({ preventScroll: true }); }, [ended]);

  const skip = () => { skipped.current = true; scene?.skip(); };
  const label = (s: number) => battle.seats[s].you ? 'You' : battle.seats[s].name;
  return <div className="k-opening b-fight" ref={root} role="dialog" aria-modal="true" aria-label="Pack battle" tabIndex={-1} data-phase={ended ? 'tally' : 'battle'} data-flat={!scene} onClickCapture={() => { if (asleep) { sound?.wake(); setTimeout(() => setAsleep(false)); } }} onKeyDown={e => { if (e.key === 'Escape') { if (ended) b.close(); else skip(); } else trapTab(e, root.current); }}>
    <div className="k-corner"><button onClick={() => { if (!asleep) setSoundOn(sound?.toggle() ?? false); }} aria-pressed={soundOn && !asleep}>{asleep ? 'Tap for sound' : soundOn ? 'Sound on' : 'Sound off'}</button>{!ended && <button onClick={skip}>Skip</button>}</div>
    <p className="k-hidden" aria-live="polite">{ended ? `${label(deal.winner)} won with ${money(deal.totals[deal.winner] / 100)}.` : at >= 0 && up[at].every(Boolean) ? battle.seats.map((_, s) => `${label(s)} ${money(totals[s])}`).join(', ') : ''}</p>
    {!ended && <><p className="k-place b-place"><b>{Math.max(1, at + 1)}</b> of {rounds.length}<span>{rounds[Math.max(0, at)].category} {money(rounds[Math.max(0, at)].price)}</span></p>
      {ticks > 0 && <p className="b-ticks" key={ticks} aria-hidden="true">{ticks}</p>}
      <ol className="b-seats" data-count={n}>{battle.seats.map((seat, s) => { const card = at >= 0 && up[at][s] ? deal.cards[at][s] : null, lit = steps[s];
        return <li key={s} data-lead={s === leader} data-you={seat.you}>
          <header><p className="b-name"><strong>{label(s)}</strong>{seat.bot && <small>Bot</small>}</p><p className="b-total"><Count value={totals[s]}/></p></header>
          <div className="b-ring">{!scene && card && <img src={picture(card.front)} alt=""/>}</div>
          <p className="b-card" style={card ? heat(card.tier) : lit !== undefined ? heat(TIERS[lit]) : undefined} data-up={!!card}>{card ? <><b><i/>{money(card.value)}</b><span>{card.name}</span></> : lit !== undefined && settled <= at ? <span className="b-rise">{TIER_NAME[TIERS[lit]]}{lit < 3 && '…'}</span> : null}</p>
          <ul className="b-pile" aria-hidden="true">{rounds.map((_, r) => { const c = up[r][s] ? deal.cards[r][s] : null; return <li key={r} data-card={c ? `${r}-${s}` : undefined} style={c ? heat(c.tier) : undefined}>{c && (r < at || settled > r) && <img src={picture(c.front)} alt=""/>}</li>; })}</ul>
        </li>; })}</ol></>}
    {ended && <End fight={fight} b={b} me={me} places={places.current} sound={sound} onWon={onWon} label={label}/>}
  </div>;
}

function End({ fight: { battle, decks, replay }, b, me, places, sound, onWon, label }: { fight: Playing; b: Battles; me: number; places: Map<string, DOMRect>; sound: PackSound | null; onWon: (cards: Won[]) => void; label: (seat: number) => string }) {
  const deal = battle.deal!, won = deal.winner === me, all = pot(deal), total = deal.totals.reduce((a, v) => a + v, 0) / 100, table = useRef<HTMLUListElement>(null), [checked, setChecked] = useState<'' | 'busy' | 'yes' | 'no' | 'error'>('');
  const cards = all.map(card => { const r = deal.cards.findIndex(row => row.includes(card)); return { card, at: `${r}-${deal.cards[r].indexOf(card)}`, rate: battle.rounds[r].buyback }; }), SHOWN = 12, rest = cards.slice(SHOWN);
  const offer = cards.reduce((sum, c) => sum + cents(sellBack(c.card.value, c.rate)), 0) / 100, over = deal.totals[deal.winner] - Math.max(...deal.totals.filter((_, i) => i !== deal.winner));
  // Every card flies from where it lay to the winner's table.
  useLayoutEffect(() => { if (calm()) return; table.current?.querySelectorAll<HTMLElement>('[data-at]').forEach((e, i) => { const from = places.get(e.dataset.at!), to = e.getBoundingClientRect(); if (from) e.animate([{ transform: `translate(${from.left + from.width / 2 - to.left - to.width / 2}px, ${from.top + from.height / 2 - to.top - to.height / 2}px) scale(${Math.max(0.15, from.width / to.width)})`, opacity: 0.6 }, { opacity: 1, offset: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 900, delay: 180 + i * 55, easing: 'cubic-bezier(.2,.9,.25,1)', fill: 'backwards' }); }); }, [places]);
  const settle = (sell: boolean) => { if (won && !replay) { onWon(cards.map(c => ({ card: c.card, rate: c.rate, sold: sell, paid: sell ? sellBack(c.card.value, c.rate) : 0 }))); if (sell) sound?.sell(); } };
  const verify = async () => { setChecked('busy'); try { setChecked(await check(battle, decks ?? await loadDecks(battle.id!)) ? 'yes' : 'no'); } catch { setChecked('error'); } };
  const next = b.live?.id === battle.id ? b.live.next : undefined, canCheck = !!decks || !!battle.id;
  const again = battle.id ? next ? 'join the rematch' : 'ask for a rematch' : 'battle again', Again = again[0].toUpperCase() + again.slice(1);
  return <div className="k-tally b-end" data-won={won}>
    <header><h2>{won ? 'You take every card' : `${label(deal.winner)} takes every card`}</h2>
      <p>{deal.tied.length > 1 ? `A tie at ${money(deal.totals[deal.winner] / 100)}, so the winner was drawn at random.` : `Ahead by ${money(over / 100)}. ${cards.length} cards worth ${money(total)}.`}</p>
      <ol className="b-final">{battle.seats.map((s, i) => ({ s, i })).sort((x, y) => deal.totals[y.i] - deal.totals[x.i]).map(({ i }) => <li key={i} data-lead={i === deal.winner} style={{ '--share': deal.totals[i] / Math.max(...deal.totals, 1) } as CSSProperties}><span>{label(i)}</span><b>{money(deal.totals[i] / 100)}</b></li>)}</ol></header>
    <ul ref={table}>{cards.slice(0, SHOWN).map(({ card, at }) => <li key={at} data-at={at} style={heat(card.tier)}><div className="b-won"><img src={picture(card.front)} alt=""/><span className="k-card-text"><b><i/>{money(card.value)}</b><strong>{card.name}</strong></span></div></li>)}{rest.length > 0 && <li className="b-rest">and {rest.length} more worth {money(rest.reduce((sum, c) => sum + cents(c.card.value), 0) / 100)}</li>}</ul>
    <footer>{b.problem && <p className="k-note" role="alert">{b.problem}</p>}<div className="k-actions" data-row="true">
      {replay ? <button className="g-action" data-next onClick={b.close}>Back</button> : won ? <><button className="g-action" data-next disabled={b.busy} onClick={() => { settle(true); void b.rematch(); }}>Sell all & {again}</button><button className="g-secondary" disabled={b.busy} onClick={() => { settle(true); b.close(); }}>Sell all back<small>{money(offer)}</small></button><button className="g-secondary" disabled={b.busy} onClick={() => { settle(false); b.close(); }}>Keep all<small>Worth {money(total)}</small></button></>
        : <><button className="g-action" data-next disabled={b.busy} onClick={() => void b.rematch()}>{Again}</button><button className="g-secondary" disabled={b.busy} onClick={b.close}>Done</button></>}</div>
      <p className="g-fine">{checked === 'yes' ? 'Checked. The deck was sealed before the battle, and dealing it again gives exactly these cards.' : checked === 'no' ? 'This does not match the sealed deck. Please report this battle.' : checked === 'error' ? 'The deck did not load. Try again in a moment.' : 'A demo with cards other people really pulled. Nothing is owned or paid out.'}{canCheck && checked !== 'yes' && checked !== 'no' && <button className="b-check" disabled={checked === 'busy'} onClick={() => void verify()}>{checked === 'busy' ? 'Dealing it again…' : 'Check that it was fair'}</button>}</p></footer>
  </div>;
}
