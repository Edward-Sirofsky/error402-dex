// Pack battles on the page: the seats on the stage, the panel that sets one up, and the battles played before.
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { BOTS, entry, MAX_SEATS, MIN_SEATS } from '../../../battles/src/engine';
import type { Pack } from '../../../packs/src/types';
import { heatColour, priceHeat } from './heat';
import { money, picture } from './Results';
import type { PackScene } from './scene';
import { mine, worth, type Battles } from './useBattles';
import './battle.css';

const warm = (price: number) => ({ '--heat': heatColour(0.24 + 0.76 * priceHeat(price)) }) as CSSProperties;
const label = (p: { edition: string; price: number }) => `${p.edition.startsWith('$') ? '' : `${p.edition} `}${money(p.price)}`;
export const rects = (root: Element | null) => [...root?.querySelectorAll('.b-ring') ?? []].map(e => { const { left, top, width, height } = e.getBoundingClientRect(); return { left, top, width, height }; });

/** The seats, laid over the stage. The packs in front of them are drawn by the arena. */
export function Seats({ b, scene }: { b: Battles; scene: PackScene | null }) {
  const root = useRef<HTMLOListElement>(null), { live } = b, size = live?.size ?? b.size, rounds = live?.rounds ?? b.rounds, open = !!live && live.state === 'waiting';
  const seats = Array.from({ length: size }, (_, i) => live ? live.seats[i] : b.friends ? i ? undefined : { name: 'You', bot: false, you: true } : i ? { name: BOTS[i - 1], bot: true, you: false } : { name: 'You', bot: false, you: true });
  const taken = seats.map(s => !!s), code = `${rounds.map(r => r.code)}|${taken}`;
  useEffect(() => {
    if (!scene || b.fight) return; const show = () => void scene.enterArena().lobby(rounds, () => rects(root.current), taken);
    show(); const watch = new ResizeObserver(show); watch.observe(root.current!); return () => watch.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `code` stands for the rounds and the seats
  }, [scene, code, b.fight]);
  return <ol className="b-lobby" ref={root} data-count={size} aria-label="Players">{seats.map((s, i) => <li key={i} data-free={!s}>
    <div className="b-ring">{!s && <span>{open ? 'Waiting for a friend' : 'Free seat'}</span>}{s?.you && !rounds.length && <span>Pick your packs</span>}{s && !scene && rounds[0] && <span>{rounds.length} × {label(rounds[0])}</span>}</div>
    {s && <p className="b-name"><strong>{s.you ? 'You' : s.name}</strong>{s.bot && <small>Bot</small>}</p>}</li>)}</ol>;
}

export function BattleTicket({ b, shown }: { b: Battles; shown: Pack[] }) {
  const { live, rounds, size, friends } = b, [copied, setCopied] = useState(false), seated = !!live && mine(live) >= 0;
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(t); }, [copied]);
  const copy = async () => { try { await navigator.clipboard.writeText(b.link); setCopied(true); } catch { document.getElementById('battle-link')?.focus(); } };
  const share = typeof navigator !== 'undefined' && !!navigator.share && matchMedia('(pointer: coarse)').matches;
  const list = live?.rounds ?? rounds, seats = live?.size ?? size, pays = entry(list) / 100, usual = rounds.reduce((sum, p) => sum + (p.average ?? p.price), 0) * size;
  // Always in sight right above the button, whatever has to scroll.
  const note = <p className="k-note b-odds" aria-live="polite">{b.problem || <>Your chance is <b>1 in {seats}</b>. If you lose, you keep nothing.</>}</p>;

  if (live) {
    const free = live.size - live.seats.length;
    return <aside className="g-ticket k-ticket" aria-label="Private battle">
      <div className="g-ticketheading"><h3>{live.state === 'closed' ? 'Battle closed' : live.state === 'dealt' ? 'The battle is on' : seated ? `Waiting for ${free} more` : 'A friend challenges you'}</h3><span>Private, demo</span></div>
      {live.state === 'closed' ? <><p className="k-note">Nobody took the last seat in time, or the host left. Nothing was opened.</p><div className="k-buy"><button className="g-action" onClick={() => void b.leave()}>Set up a new battle</button></div></>
        : <><div className="k-scroll">
          {seated && <div className="b-invite"><p>Send this link to your {free > 1 ? 'friends' : 'friend'}. {free > 1 ? 'They sit down by opening it, and the battle starts by itself when every seat is taken.' : 'The battle starts by itself the moment they open it.'}</p>
            <input id="battle-link" readOnly value={b.link} aria-label="Link to this battle" onFocus={e => e.target.select()}/>
            <div className="k-actions"><button className="g-action" onClick={() => void copy()}>{copied ? 'Copied, now send it' : 'Copy link'}</button>{share && <button className="g-secondary" onClick={() => void navigator.share({ title: 'error402 pack battle', text: 'I challenge you to a pack battle', url: b.link }).catch(() => undefined)}>Share</button>}</div></div>}
          <div className="g-fields b-one"><div className="g-field"><label>Each player opens</label><div className="g-amountrow"><output>{money(pays)}</output></div><small>{list.length} {list.length === 1 ? 'round' : 'rounds'}: {[...new Set(list.map(r => `${list.filter(x => x.code === r.code).length} × ${r.category} ${label(r)}`))].join(', ')}</small></div></div>
        </div><div className="k-buy">{note}{!seated ? <><div className="b-answer"><button className="g-action" disabled={b.busy || !free} onClick={() => void b.join()}>Join the battle</button><button className="g-secondary" onClick={() => void b.leave()}>Not now</button></div></>
          : <div className="b-answer" data-even="true">{live.seats[0]?.you && <button className="g-secondary" disabled={b.busy} onClick={() => void b.bots()}>{free === 1 ? 'Play a bot instead' : 'Fill with bots'}</button>}<button className="g-secondary" disabled={b.busy} onClick={() => void b.leave()}>{live.seats[0]?.you ? 'Cancel' : 'Leave'}</button></div>}</div></>}
    </aside>;
  }
  return <aside className="g-ticket k-ticket" aria-label="Set up a battle">
    <div className="g-ticketheading"><h3>Battle</h3><span>Demo, winner takes all</span></div>
    <div className="k-scroll">
      <div className="g-sides" role="group" aria-label="Play against"><button aria-pressed={!friends} onClick={() => b.setFriends(false)}>Against bots</button><button aria-pressed={friends} onClick={() => b.setFriends(true)}>Against friends</button></div>
      <div className="b-line"><span id="b-players">Players</span><div className="b-pick" role="group" aria-labelledby="b-players">{Array.from({ length: MAX_SEATS - MIN_SEATS + 1 }, (_, i) => i + MIN_SEATS).map(n => <button key={n} aria-pressed={size === n} onClick={() => b.setSize(n)}>{n}</button>)}</div></div>
      <p className="b-label" id="b-packs">Pick your packs</p>
      <div className="k-editions b-prices" role="group" aria-labelledby="b-packs">{shown.map(p => <button key={p.code} style={warm(p.price)} aria-label={`Add a ${p.category} ${label(p)} pack`} onClick={() => b.add(p.code)}><i/>{money(p.price)}{shown.filter(o => o.price === p.price).length > 1 && <small>{p.edition}</small>}</button>)}</div>
      <ul className="b-rounds" aria-label="Your packs">{b.kinds.map(({ pack: p, count, name }) => <li key={p.code} style={warm(p.price)}><button aria-label={`${count} × ${p.category} ${label(p)}. Take one away`} title={`${p.category} ${label(p)}`} onClick={() => b.remove(p.code)}><small>{count}×</small>{name && `${name} `}{money(p.price)}<span aria-hidden="true">−</span></button></li>)}{!rounds.length && <li className="k-note">Tap a price to add a pack. Tap it again for one more.</li>}</ul>
      <div className="g-fields b-stakes"><div className="g-field"><label>Each player opens</label><div className="g-amountrow"><output>{money(pays)}</output></div><small>{rounds.length} {rounds.length === 1 ? 'pack' : 'packs'}</small></div>
        <div className="g-field"><label>Winner takes</label><div className="g-amountrow"><output>{rounds.length ? `${rounds.length * size} cards` : 'Every card'}</output></div><small>{rounds.length ? `Usually about ${money(Math.round(usual))}` : 'From all players'}</small></div></div>
    </div>
    <div className="k-buy">{note}<button className="g-action" disabled={b.busy || !rounds.length} onClick={() => void b.start()}>{b.arriving ? 'Joining the battle…' : b.busy ? 'Dealing the cards…' : !rounds.length ? 'Pick your packs' : friends ? 'Create the battle' : 'Start the battle'}</button></div>
  </aside>;
}

export function BattleBoard({ b }: { b: Battles }) {
  const { record } = b, [tab, setTab] = useState<'how' | 'past'>(record.past.length ? 'past' : 'how');
  return <section className="g-center k-board b-board" aria-label="About battles">
    <div className="k-tabs"><div role="tablist" aria-label="About battles">{([['how', 'How it works'], ['past', `Your battles${record.played ? ` ${record.played}` : ''}`]] as const).map(([id, text]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{text}</button>)}</div>
      {record.played > 0 && <span className="b-score">Won {record.won} of {record.played}{record.streak > 1 && `, ${record.streak} in a row`}</span>}</div>
    {tab === 'how' ? <div className="b-how"><div><strong>Same packs for everyone</strong><p>Each round, every player opens one pack of the same kind, at the same moment.</p></div><div><strong>Highest total wins</strong><p>Card values add up over all rounds. If it is a tie, the winner is drawn at random.</p></div><div><strong>Winner takes every card</strong><p>Yours and theirs. Whoever loses keeps nothing, so only play what you can miss.</p></div><div><strong>Anyone can check it</strong><p>The deck is sealed before the first player sits down. Afterwards you can deal it again and compare.</p></div></div>
      : <div className="k-row" role="tabpanel" tabIndex={0}>{record.past.map(({ at, battle }) => { const won = battle.deal!.winner === mine(battle), best = battle.deal!.cards.flat().reduce((x, y) => y.value > x.value ? y : x); return <button className="k-card b-past" key={at} data-won={won} style={{ '--heat': heatColour(won ? 1 : 0.3) } as CSSProperties} onClick={() => b.watch(battle)} aria-label={`Watch again: ${won ? 'won' : 'lost'}, ${money(worth(battle))}`}><img src={picture(best.front)} alt="" loading="lazy"/><span className="k-card-text"><b><i/>{won ? 'Won' : 'Lost'} {money(worth(battle))}</b><strong>{battle.seats.filter(s => !s.you).map(s => s.name).join(', ')}</strong><small>Watch again</small></span></button>; })}{!record.past.length && <p className="k-note">Your battles show up here, and you can watch them again.</p>}</div>}
  </section>;
}
