// The visitor's own cards: a small box under the Rip button, and the full view it opens into.
import { useEffect, useRef, useState } from 'react';
import { buybackFor, sellBack } from '../../../packs/src/demo';
import type { Pack, Pull } from '../../../packs/src/types';
import { heat, money, picture, type Rip } from './Results';
import type { Sharing } from './Share';

/** `rate`: what the pack it came from pays for it, as a percentage. Cards from before this was kept have none; see `buybackFor`. */
export type Saved = Pull & { rip?: string; outcome?: Rip['outcome']; paid?: number; rate?: number; from?: Sharing['pack'] };
const sum = (list: Saved[], of: (c: Saved) => number) => list.reduce((total, c) => total + Math.round(of(c) * 100), 0) / 100;
/** What selling this card pays right now. */
export const offer = (c: Saved, packs: readonly Pack[]) => sellBack(c.value, c.rate || buybackFor(c, packs));
export const owned = (cards: Saved[]) => cards.filter(c => c.outcome !== 'sold');

export function CollectionBox({ cards, onOpen }: { cards: Saved[]; onOpen: () => void }) {
  const mine = owned(cards), best = [...mine].sort((a, b) => b.value - a.value);
  return <section className="g-ticket k-mine" aria-label="My collection">
    <div className="g-ticketheading"><h3>My collection{mine.length > 0 && <small>{money(sum(mine, c => c.value))}, {mine.length} {mine.length === 1 ? 'card' : 'cards'}, demo</small>}</h3><button className="g-secondary" aria-label="Expand my collection" disabled={!cards.length} onClick={onOpen}>Expand</button></div>
    {mine.length ? <ul aria-label="Your best cards">{best.slice(0, 12).map((c, i) => <li key={c.rip ?? c.id + i} style={heat(c.tier)}><button onClick={onOpen} aria-label={`${c.name}, ${money(c.value)}`} title={`${c.name}, ${money(c.value)}`}><img src={picture(c.front)} alt="" loading="lazy"/></button></li>)}</ul>
      : <p className="k-note">Cards you keep or win in a battle land here.</p>}
  </section>;
}

export function CollectionBoard({ cards, packs, onSell, onShare, onClose }: { cards: Saved[]; packs: readonly Pack[]; onSell: (card: Saved) => void; onShare: (pull: Sharing) => void; onClose: () => void }) {
  const [sold, setSold] = useState(false), mine = owned(cards), gone = cards.filter(c => c.outcome === 'sold'), list = sold ? gone : mine, root = useRef<HTMLElement>(null);
  // On a phone the button is far below the place where the cards open.
  useEffect(() => { if (root.current!.getBoundingClientRect().top < 0) root.current!.scrollIntoView({ block: 'start' }); }, []);
  return <section className="g-center k-board" ref={root} aria-label="My collection">
    <div className="k-tabs"><div role="tablist" aria-label="My collection"><button role="tab" aria-selected={!sold} onClick={() => setSold(false)}>My collection {mine.length}</button><button role="tab" aria-selected={sold} onClick={() => setSold(true)}>Sold {gone.length}</button></div>
      <span className="b-score">{sold ? `${money(sum(gone, c => c.paid ?? 0))} received` : `Worth ${money(sum(mine, c => c.value))}`}, demo</span><button className="k-expand" onClick={onClose}>Close</button></div>
    <div className="k-row" role="tabpanel" tabIndex={0}>{list.map((c, i) => <div className="k-card" key={c.rip ?? c.id + i} style={heat(c.tier)}><img src={picture(c.front)} alt="" loading="lazy" decoding="async"/><span className="k-card-text"><b><i/>{money(c.value)}</b><strong>{c.name}</strong><small>{sold ? `Sold for ${money(c.paid ?? 0)}` : c.grade || 'Kept'}</small></span>{!sold && <span className="k-two"><button className="k-sell" onClick={() => onSell(c)}>Sell for <b>{money(offer(c, packs))}</b></button>{c.from && c.rip && <button className="k-sell k-give" onClick={() => onShare({ pack: c.from!, card: c, ...(c.rip!.startsWith('gift-') ? { gift: c.rip!.slice(5) } : {}) })}>Share</button>}</span>}</div>)}{!list.length && <p className="k-note">{sold ? 'Nothing sold yet.' : 'Cards you keep or win in a battle land here.'}</p>}</div>
  </section>;
}
