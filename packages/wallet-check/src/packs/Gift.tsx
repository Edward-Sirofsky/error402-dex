// Gifting on the page: the panel that makes a link, the big screen for a room, and what a guest sees when they open it.
import { useEffect, useRef, useState, type CSSProperties, type RefCallback } from 'react';
import { freeLeft, MAX_FRIEND, MAX_GIFT, MAX_NOTE, money, nth, rivals, shortName, type Gift, type GiftPull } from '../../../gifts/src/gift';
import type { Pack } from '../../../packs/src/types';
import { GiftInApp } from '../app/GetApp';
import { Brand } from '../Brand';
import { Qr } from '../Qr';
import { trapTab } from './focus';
import { heatColour, priceHeat, TIER_NAME } from './heat';
import { heat, picture } from './Results';
import type { GiftDesk, Visit } from './useGifts';
import './gift.css';

const warm = (price: number) => ({ '--heat': heatColour(0.24 + 0.76 * priceHeat(price)) }) as CSSProperties;
const SIZES = { friend: [1, 3, 5, 10, 15, MAX_FRIEND], room: [5, 10, 25, 50, 75, MAX_GIFT] };
const packs = (n: number) => `${n} ${n === 1 ? 'pack' : 'packs'}`;
const when = (at: number, now: number) => { const s = Math.max(0, (now - at) / 1000); return s < 60 ? 'just now' : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`; };

export function CopyLink({ link, className }: { link: string; className: string }) {
  const [copied, setCopied] = useState(false); useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(t); }, [copied]);
  return <button className={className} onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true), () => document.getElementById('gift-link')?.focus())}>{copied ? 'Copied, now send it' : 'Copy link'}</button>;
}
/** People who have opened a pack but not turned their card over yet. */
const ripping = (gift: Gift) => { const n = gift.opened - (gift.pulls?.length ?? 0); return n > 0 ? n === 1 ? 'One pack is being ripped right now' : `${n} packs are being ripped right now` : ''; };
const Progress = ({ gift }: { gift: Gift }) => <div className="f-progress" style={{ '--part': gift.opened / gift.size } as CSSProperties}><span/><p><b>{gift.opened}</b> of {gift.size} opened</p></div>;

export function GiftTicket({ g, shown, pack, onPack }: { g: GiftDesk; shown: Pack[]; pack?: Pack; onPack: (code: string) => void }) {
  const { live } = g, phone = typeof navigator !== 'undefined' && !!navigator.share && matchMedia('(pointer: coarse)').matches;
  if (live) return <aside className="g-ticket k-ticket" aria-label="Your gift">
    <div className="g-ticketheading"><h3>{live.state === 'gone' ? 'All opened' : live.state === 'closed' ? 'Gift stopped' : 'Your gift is ready'}</h3><span>Demo</span></div>
    <div className="k-scroll">
      {live.state === 'open' && <div className="f-invite"><Qr text={g.link}/><p>{live.friend ? `Send the link, or let your friend scan the code. Whoever opens it first gets ${live.size === 1 ? 'the pack' : `all ${live.size} packs`}, for free.` : live.size === 1 ? 'Whoever opens the link or scans the code gets the pack.' : `Everyone who opens the link or scans the code gets 1 of ${live.size} packs.`} No wallet or sign-up.</p>
        <input id="gift-link" readOnly value={g.link} aria-label="Link to this gift" onFocus={e => e.target.select()}/></div>}
      <Progress gift={live}/>
      <div className="g-fields"><div className="g-field"><label>{live.note || (live.friend ? 'Your friend gets' : 'Everyone gets')}</label><div className="g-amountrow"><output>{live.friend && live.size > 1 ? `${live.size} × ` : ''}{money(live.pack.price)}</output><span className="k-token">{live.pack.category} {live.friend && live.size > 1 ? 'packs' : 'pack'}</span></div></div></div>
    </div>
    <div className="k-buy">{g.problem && <p className="k-note" aria-live="polite">{g.problem}</p>}
      {live.state === 'open' && <div className="f-row"><CopyLink link={g.link} className="g-action"/>{phone && <button className="g-secondary" onClick={() => void navigator.share({ title: live.friend && live.size > 1 ? `${live.size} packs for you` : 'A pack for you', text: live.friend && live.size > 1 ? `🎁 I sent you ${live.size} free ${money(live.pack.price)} ${live.pack.category} demo packs` : `🎁 Rip a ${money(live.pack.price)} ${live.pack.category} demo pack on me`, url: g.link }).catch(() => undefined)}>Share</button>}</div>}
      <div className="f-row">{!live.friend && <button className="g-secondary" onClick={() => g.setScreen(true)}>Big screen</button>}{live.state === 'open' && <button className="g-secondary" disabled={g.busy} onClick={() => void g.stop()}>Stop gift</button>}<button className="g-secondary" onClick={g.leave}>New gift</button></div></div>
  </aside>;
  return <aside className="g-ticket k-ticket" aria-label="Gift packs">
    <div className="g-ticketheading"><h3>Gift</h3><span>Demo, nobody pays</span></div>
    {pack ? <><div className="k-scroll">
      <div className="k-editions" role="radiogroup" aria-label="Pack">{shown.map(p => <button key={p.code} role="radio" aria-checked={p === pack} style={warm(p.price)} onClick={() => onPack(p.code)}><i/>{money(p.price)}{shown.filter(o => o.price === p.price).length > 1 && <small>{p.edition}</small>}</button>)}</div>
      <div className="g-periods f-to" role="group" aria-label="Who gets the packs">{([['friend', 'One friend'], ['room', 'A whole room']] as const).map(([id, text]) => <button key={id} aria-pressed={g.to === id} onClick={() => g.setTo(id)}>{text}</button>)}</div>
      <p className="b-label" id="f-size">{g.to === 'friend' ? 'How many packs you send' : 'How many people get one'}</p>
      <div className="b-pick f-sizes" role="group" aria-labelledby="f-size">{SIZES[g.to].map(n => <button key={n} aria-pressed={g.size === n} onClick={() => g.setSize(n)}>{n}</button>)}</div>
      <label className="f-field"><span>Event or message, if you like</span><input value={g.note} maxLength={60} placeholder="Happy birthday!" onChange={e => g.setNote(e.target.value)}/>{g.note.trim() !== '' && g.said !== g.note.trim().replace(/\s+/g, ' ') && <small>Shows as “{g.said}”. Up to {MAX_NOTE} letters, no links.</small>}</label>
      <div className="g-fields"><div className="g-field"><label>You give</label><div className="g-amountrow"><output>{packs(g.size)}</output></div><small>{g.size} × {money(pack.price)} {pack.category}{g.size > 1 && `, ${money(pack.price * g.size)} in total`}</small></div></div>
      <p className="k-note">{g.to === 'friend' ? 'They arrive as free packs, not as money. Your friend presses “🎁 Open gift pack” until all of them are open.' : 'You get one link and QR code. Each person can open one pack.'}</p>
    </div><div className="k-buy">{g.problem && <p className="k-note" aria-live="polite">{g.problem}</p>}<button className="g-action" disabled={g.busy} onClick={() => void g.make(pack)}>{g.busy ? 'Wrapping it…' : g.to === 'friend' ? `🎁 Gift ${packs(g.size)}` : 'Make the gift link'}</button></div></> : <p className="k-note">Loading…</p>}
  </aside>;
}

const Pulled = ({ pull: { card, at }, now }: { pull: GiftPull; now: number }) => <div className="k-card" style={heat(card.tier)}><img src={picture(card.front)} alt="" decoding="async"/><span className="k-card-text"><b><i/>{money(card.value)}</b><strong>{shortName(card)}</strong><small>{TIER_NAME[card.tier]}, {when(at, now)}</small></span></div>;

export function GiftBoard({ g, now }: { g: GiftDesk; now: number }) {
  const { live, list } = g, [tab, setTab] = useState<'how' | 'mine'>(list.length ? 'mine' : 'how'), pulls = live?.pulls ?? [];
  if (live) return <section className="g-center k-board" aria-label="Pulled so far"><div className="k-tabs"><div role="tablist" aria-label="This gift"><button role="tab" aria-selected="true">Pulled so far {live.opened}</button></div>{pulls.length > 0 && <span className="b-score">Best {money(Math.max(...pulls.map(p => p.card.value)))}</span>}</div>
    <div className="k-row" role="tabpanel" tabIndex={0}>{pulls.map(p => <Pulled key={p.card.id} pull={p} now={now}/>)}{!pulls.length && <p className="k-note">{ripping(live) || 'Every card shows up here the moment somebody turns it over.'}</p>}</div></section>;
  return <section className="g-center k-board b-board" aria-label="About gifts">
    <div className="k-tabs"><div role="tablist" aria-label="About gifts">{([['how', 'How it works'], ['mine', `Your gifts${list.length ? ` ${list.length}` : ''}`]] as const).map(([id, text]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{text}</button>)}</div></div>
    {tab === 'how' ? <div className="b-how"><div><strong>For one friend</strong><p>Send up to {MAX_FRIEND} packs at a time, as often as you like. They open them for free, one by one.</p></div><div><strong>For a whole room</strong><p>One link and QR code for everyone. Each person who scans it rips one pack.</p></div><div><strong>No wallet needed</strong><p>It opens on any phone, without an app or sign-up. The cards are shuffled when you make the gift. Nobody can see what is coming, not even you.</p></div><div><strong>Watch it live</strong><p>Put the big screen on a TV and see every pull as it happens.</p></div></div>
      : <div className="k-row" role="tabpanel" tabIndex={0}>{list.map(m => <button className="k-card f-made" key={m.id} style={warm(m.price)} disabled={g.busy} onClick={() => void g.show(m.id)}><span className="f-price">{money(m.price)}</span><span className="k-card-text"><b><i/>{m.opened} of {m.size} opened</b><strong>{m.note || m.category}</strong><small>{when(m.made, now)}</small></span></button>)}{!list.length && <p className="k-note">Gifts you make show up here.</p>}</div>}
  </section>;
}

/** For a TV or a projector: the code to scan, the packs, and every pull the moment it happens. */
export function GiftScreen({ g, box }: { g: GiftDesk; box: RefCallback<HTMLElement> }) {
  const root = useRef<HTMLDivElement>(null), gift = g.live!, pulls = gift.pulls ?? [], left = gift.size - gift.opened;
  useEffect(() => { root.current?.focus({ preventScroll: true }); void document.documentElement.requestFullscreen?.().catch(() => undefined); return () => { if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined); }; }, []);
  return <div className="f-over f-screen" ref={root} role="dialog" aria-modal="true" aria-label="Big screen" tabIndex={-1} onKeyDown={e => { if (e.key === 'Escape') g.setScreen(false); else trapTab(e, root.current); }}>
    <header className="f-top"><Brand/><button className="g-secondary" onClick={() => g.setScreen(false)}>Close</button></header>
    <Qr text={g.link}/><div className="f-scan">{gift.note && <p className="f-note">{gift.note}</p>}<h1>{gift.state === 'open' ? `Scan to rip a ${money(gift.pack.price)} pack` : gift.state === 'gone' ? 'Every pack is open' : 'This gift has ended'}</h1><p>{gift.state === 'open' ? `${left} of ${packs(gift.size)} left. Real cards, demo packs.` : `${packs(gift.opened)} opened.`}</p></div>
    <div className="f-stage" ref={box}/>
    <ul className="f-wall" aria-label="Pulled so far">{(ripping(gift) || !pulls.length) && <li className="f-none" data-live={!!ripping(gift)}>{ripping(gift) || 'The first pull lands here'}</li>}{pulls.slice(0, 12).map(({ card }) => <li key={card.id} style={heat(card.tier)}><img src={picture(card.front)} alt=""/><b>{money(card.value)}</b><span>{TIER_NAME[card.tier]}</span></li>)}</ul>
  </div>;
}

/** What a link opens. One button, and the rest of the site stays out of the way until the pack is open. */
export function Welcome({ v, flat, box, busy, problem, onOpen, onShare, onWatch, onLeave, pointer }: { v: Visit; flat: boolean; box: RefCallback<HTMLElement>; busy: boolean; problem: string; onOpen: () => void; onShare: () => void; onWatch: () => void; onLeave: () => void; pointer: object }) {
  const root = useRef<HTMLDivElement>(null), { gift, shared } = v, pack = v.pack, card = gift?.mine ?? shared?.card, ready = !!(gift || shared || v.problem);
  useEffect(() => { (root.current?.querySelector<HTMLElement>('[data-next]') ?? root.current)?.focus({ preventScroll: true }); }, [ready]);
  const say = (title: string, text: string, buttons: React.ReactNode) => <><h1>{title}</h1><p>{text}</p><div className="f-do">{buttons}</div></>, leave = (text: string, first = true) => <button className={first ? 'g-action' : 'g-secondary'} data-next={first || undefined} onClick={onLeave}>{text}</button>;
  return <div className="f-over" ref={root} role="dialog" aria-modal="true" aria-label={shared ? 'A shared pull' : 'A gift for you'} data-flat={flat && !card} tabIndex={-1} onKeyDown={e => trapTab(e, root.current)} {...pointer}>
    <header className="f-top"><Brand/></header>
    <div className="f-stage" ref={box} data-card={!!card} style={card ? heat(card.tier) : undefined}>{card && <img src={picture(card.front)} alt={card.name}/>}</div>
    <div className="f-sheet" aria-live="polite">
      {(gift?.note || shared?.note) && <p className="f-note">{gift?.note || shared?.note}</p>}
      {card && pack && <p className="k-rarity" style={heat(card.tier)}><i/>{TIER_NAME[card.tier]} pull, {money(card.value)}</p>}
      {!ready ? <p className="f-wait">{v.problem || 'Getting it ready…'}</p>
        : v.problem ? say('This link did not open', v.problem, <><button className="g-action" data-next onClick={v.retry}>Try again</button>{leave('Go to error402', false)}</>)
        : shared?.rumble ? say(shared.rumble.place === 1 ? `Rumble win, ${money(shared.rumble.total)}` : `${nth(shared.rumble.place)} of ${shared.rumble.seats} in a Rumble`, `${shared.rumble.cards === 1 ? 'One card' : `${shared.rumble.cards} cards`} against ${rivals(shared.rumble)}. ${shared.rumble.cards === 1 ? 'This is it' : 'This is the best one'}: ${shortName(shared.card)}.`, <>{leave('Start your own Rumble')}<button className="g-secondary" disabled={busy} onClick={onWatch}>{busy ? 'Loading…' : 'Watch it open'}</button></>)
        : shared ? say(shortName(shared.card), `Ripped from a ${money(shared.pack.price)} ${shared.pack.category} demo pack${shared.gift ? ', a gift' : ''}.`, <>{leave('Rip your own pack')}<button className="g-secondary" disabled={busy} onClick={onWatch}>{busy ? 'Loading…' : 'Watch it open'}</button></>)
        : gift!.friend && gift!.state === 'taken' ? say('This gift has an owner', 'It was for one person, and somebody else has already opened it.', leave('Rip a demo pack anyway'))
        : gift!.friend && gift!.got && gift!.state !== 'open' ? say(gift!.state === 'gone' ? 'All your gift packs are open' : 'This gift has ended', `You opened ${gift!.got.length} of ${gift!.size}. Your cards are in My collection.`, leave('Go to my cards'))
        : gift!.friend && freeLeft(gift!) ? say(gift!.got ? `${freeLeft(gift!)} free ${freeLeft(gift!) === 1 ? 'pack' : 'packs'} left` : gift!.size === 1 ? `A free ${money(gift!.pack.price)} pack for you` : `${gift!.size} free ${money(gift!.pack.price)} packs for you`, `${gift!.pack.category}, one graded card in each, worth ${money(gift!.pack.ranges.common.from)} or more.${gift!.size > 1 ? ' Open them now or later.' : ''}`, <><button className="g-action k-gift" data-next disabled={busy} onClick={onOpen}><span aria-hidden="true">🎁</span> {busy ? 'Getting your pack…' : 'Open gift pack'}</button>{gift!.got ? leave('Later', false) : <GiftInApp id={gift!.id}>Open in the 402 app</GiftInApp>}</>)
        : card ? say(shortName(card), `You ripped this from your ${money(gift!.pack.price)} pack.`, <><button className="g-action" data-next onClick={onShare}>Share your pull</button><button className="g-secondary" disabled={busy} onClick={onWatch}>{busy ? 'Loading…' : 'Watch it again'}</button>{leave('Go to error402', false)}</>)
        : gift!.state !== 'open' ? say(gift!.state === 'gone' ? gift!.size === 1 ? 'This pack is gone' : 'Every pack is gone' : 'This gift has ended', gift!.state === 'gone' ? gift!.size === 1 ? 'Somebody has already opened this one.' : `All ${gift!.size} packs from this gift have been opened.` : 'The person who made it has stopped it, or it is too old.', leave('Rip a demo pack anyway'))
        : say(`You got a ${money(gift!.pack.price)} ${gift!.pack.category} pack`, `One graded card is inside, worth ${money(gift!.pack.ranges.common.from)} or more.`, <><button className="g-action" data-next disabled={busy} onClick={onOpen}>{busy ? 'Getting your pack…' : 'Rip it open'}</button><GiftInApp id={gift!.id}>Open in the 402 app</GiftInApp></>)}
      {problem && <p className="f-problem">{problem}</p>}
      <p className="f-fine">Demo. The cards are real pulls by other people, so nothing is owned or paid out.</p>
    </div>
  </div>;
}
