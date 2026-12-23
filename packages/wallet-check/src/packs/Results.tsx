// What an opening ends with: one card with its three choices, or a table with every card from a run of several packs.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { sellBack } from '../../../packs/src/demo';
import type { Pack, Pull, Tier } from '../../../packs/src/types';
import { heatColour, TIER_HEAT, TIER_NAME } from './heat';

/** One opened pack. `auto`: a common that was sold the moment it was pulled, because the visitor asked for that. */
export type Rip = { key: string; card: Pull; auto: boolean; outcome: 'open' | 'kept' | 'sold'; paid: number };
/** `gift`: the gift this one pack came out of. Its giver paid, so the next thing to do is not another pack but telling people. */
export type Opening = { pack: Pack; rips: Rip[]; at: number; replay: boolean; gift?: string; note?: string };
type Finish = (sell: string[], again: boolean) => void;

export const money = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 });
export const percent = (value: number) => `${Number((value * 100).toFixed(1))}%`;
export const picture = (id: string) => `/api/packs/image/${id}`;
export const heat = (tier: Tier) => ({ '--heat': heatColour(TIER_HEAT[tier]) }) as CSSProperties;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** The result stands next to the card, on wide screens and on a phone held sideways. Otherwise it lies below it. The same rule is in packs.css. */
export const beside = () => matchMedia('(min-width: 820px), (max-height: 480px)').matches;

export function Result({ opening: { pack, rips, at, replay, gift }, flat, busy, ago, onPlace, onNext, onRest, onShare, onFinish }: { opening: Opening; flat: boolean; busy: boolean; ago: string; onPlace: (panel: DOMRect) => void; onNext: () => void; onRest: () => void; onShare: () => void; onFinish: Finish }) {
  const rip = rips[at], { card } = rip, left = rips.length - at - 1, offer = sellBack(card.value, pack.buyback);
  const [value, setValue] = useState(0), panel = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const measure = () => { const p = panel.current; if (p) onPlace(beside() ? new DOMRect(p.offsetLeft, p.offsetTop - p.offsetHeight / 2, p.offsetWidth, p.offsetHeight) : new DOMRect(p.offsetLeft - p.offsetWidth / 2, p.offsetTop, p.offsetWidth, p.offsetHeight)); };
    measure(); addEventListener('resize', measure); return () => removeEventListener('resize', measure);
  }, [onPlace]);
  useEffect(() => {
    if (still()) { setValue(card.value); return; }
    let frame = 0; const from = performance.now() + 250;
    const step = (t: number) => { const k = Math.min(1, Math.max(0, (t - from) / 1100)); setValue(card.value * (1 - (1 - k) ** 4)); if (k < 1) frame = requestAnimationFrame(step); };
    frame = requestAnimationFrame(step); return () => cancelAnimationFrame(frame);
  }, [card]);
  return <div className="k-result" ref={panel} style={heat(card.tier)}>
    {flat && <img src={picture(card.front)} alt=""/>}
    <p className="k-rarity"><i/>{TIER_NAME[card.tier]}{rip.auto && <span>Auto-sold for {money(rip.paid)}</span>}{!gift && !replay && <button className="g-secondary f-tell" onClick={onShare}>Share</button>}</p>
    <p className="k-value" aria-label={money(card.value)}>{money(value === card.value ? value : Math.round(value))}</p>
    <h2>{card.name}</h2>
    <dl><div><dt>Grade</dt><dd>{card.grade || 'Not listed'}</dd></div><div><dt>Pack price</dt><dd>{money(pack.price)}</dd></div>{(replay || rips.length > 1) && !rip.auto && <div><dt>Sell straight back</dt><dd>{pack.buyback}% · {money(offer)}</dd></div>}</dl>
    <div className="k-actions">
      {gift && replay ? <><button className="g-action" data-next onClick={onShare}>Share your pull</button><button className="g-secondary k-wide" onClick={() => onFinish([], false)}>Done</button></>
        : gift ? <><button className="g-action" data-next onClick={onShare}>Share your pull</button>
          <button className="g-secondary" disabled={busy} onClick={() => onFinish([], false)}>Keep<small>Worth {money(card.value)}</small></button>
          <button className="g-secondary" disabled={busy} onClick={() => onFinish([rip.key], false)}>Sell back<small>{pack.buyback}% · {money(offer)}</small></button></>
        : replay ? <button className="g-action" data-next onClick={() => onFinish([], false)}>Back to packs</button>
        : left > 0 ? <><button className="g-action" data-next onClick={onNext}>Next pack</button>{left > 1 && <button className="g-secondary k-wide" onClick={onRest}>Open the other {left} at once</button>}</>
        : rips.length > 1 ? <button className="g-action" data-next onClick={onRest}>See all {rips.length} cards</button>
        : rip.outcome !== 'open' ? <><button className="g-action" data-next disabled={busy} onClick={() => onFinish([], true)}>{busy ? 'Getting your card…' : 'Rip another'}</button><button className="g-secondary k-wide" disabled={busy} onClick={() => onFinish([], false)}>Done</button></>
        : <><button className="g-action" data-next disabled={busy} onClick={() => onFinish([rip.key], true)}>{busy ? 'Getting your card…' : 'Sell back & rip another'}</button>
          <button className="g-secondary" disabled={busy} onClick={() => onFinish([rip.key], false)}>Sell back<small>{pack.buyback}% · {money(offer)}</small></button>
          <button className="g-secondary" disabled={busy} onClick={() => onFinish([], false)}>Keep<small>Worth {money(card.value)}</small></button></>}
    </div>
    <p className="g-fine">{card.wallet || 'Someone'} really pulled this card {ago}. This is a demo, so nothing is owned or paid out.</p>
  </div>;
}

export function Tally({ opening: { pack, rips, at }, busy, onTurn, onShare, onFinish }: { opening: Opening; busy: boolean; onTurn: (tier: Tier) => void; onShare: (rip: Rip) => void; onFinish: Finish }) {
  const [keep, setKeep] = useState<ReadonlySet<string>>(new Set()), [up, setUp] = useState(() => still() ? rips.length : at + 1);
  const turn = useRef(onTurn), next = useRef<HTMLButtonElement>(null); turn.current = onTurn;
  // Cards that were not opened one by one turn over here, one after the other.
  useEffect(() => { if (up >= rips.length) return; const timer = setTimeout(() => { turn.current(rips[up].card.tier); setUp(up + 1); }, up === at + 1 ? 520 : 260); return () => clearTimeout(timer); }, [up, rips, at]);
  const total = (list: Rip[], of: (r: Rip) => number) => list.reduce((sum, r) => sum + Math.round(of(r) * 100), 0) / 100, offer = (r: Rip) => sellBack(r.card.value, pack.buyback);
  const open = rips.filter(r => r.outcome === 'open'), auto = rips.filter(r => r.auto), sell = open.filter(r => !keep.has(r.key)), all = sell.length === open.length;
  const more = `rip ${rips.length} more`, some = all ? 'all' : String(sell.length), done = up >= rips.length;
  useEffect(() => { if (done && !busy) next.current?.focus({ preventScroll: true }); }, [done, busy]);
  return <div className="k-tally">
    <header><h2>{done ? `Worth ${money(total(rips, r => r.card.value))}` : 'Turning them over'}</h2><p>{rips.length} packs for {money(pack.price * rips.length)}{done && auto.length > 0 && `. ${auto.length} ${auto.length === 1 ? 'common' : 'commons'} auto-sold for ${money(total(auto, r => r.paid))}`}{done && open.length > 0 && '. Tap a card to keep it.'}</p></header>
    <ul>{rips.map((r, i) => { const kept = keep.has(r.key), shown = i < up, locked = !shown || r.outcome !== 'open' || busy;
      return <li key={r.key} style={heat(r.card.tier)} data-up={shown} data-kept={kept} data-sold={r.outcome === 'sold'}>
        <button disabled={locked} aria-pressed={kept} aria-label={shown ? `Keep ${r.card.name}, worth ${money(r.card.value)}` : 'Card face down'} onClick={() => setKeep(old => { const next = new Set(old); if (!next.delete(r.key)) next.add(r.key); return next; })}>
          <span className="k-flip"><span className="k-face"><img src={picture(r.card.front)} alt=""/></span><span className="k-back" aria-hidden="true"/></span>
          <span className="k-card-text">{shown && <><b><i/>{money(r.card.value)}</b><strong>{r.card.name}</strong><small>{r.auto ? `Auto-sold ${money(r.paid)}` : kept ? 'Keeping' : `Sell for ${money(offer(r))}`}</small></>}</span>
        </button></li>; })}</ul>
    <footer><div className="k-actions" data-row="true">
      <button className="g-action" ref={next} data-next disabled={busy || !done} onClick={() => onFinish(sell.map(r => r.key), true)}>{busy ? 'Getting your cards…' : !open.length ? more[0].toUpperCase() + more.slice(1) : sell.length ? `Sell ${some} back & ${more}` : `Keep all & ${more}`}</button>
      {sell.length > 0 && <button className="g-secondary" disabled={busy || !done} onClick={() => onFinish(sell.map(r => r.key), false)}>Sell {some} back<small>{pack.buyback}% · {money(total(sell, offer))}</small></button>}
      <button className="g-secondary" disabled={busy || !done} onClick={() => onFinish([], false)}>{open.length ? <>Keep all<small>Worth {money(total(open, r => r.card.value))}</small></> : 'Done'}</button>
      <button className="g-secondary" disabled={!done} onClick={() => onShare(rips.reduce((a, b) => b.card.value > a.card.value ? b : a))}>Share the best<small>{money(Math.max(...rips.map(r => r.card.value)))}</small></button>
    </div>
    <p className="g-fine">These cards were really pulled by other people. This is a demo, so nothing is owned or paid out.</p></footer>
  </div>;
}
