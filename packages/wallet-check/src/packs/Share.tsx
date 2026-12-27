// Sharing one pull: a picture that is ready to post, the words that go with it, and a page of its own that the post links to.
import { useEffect, useRef, useState } from 'react';
import { money, postText, postUrl, pullUrl, RIP_API, type Shared, type Won } from '../../../gifts/src/gift';
import type { Pack, Pull, Tier } from '../../../packs/src/types';
import { trapTab } from './focus';
import { drawShare } from './share-card';
import { askGifts } from './visitor';
import './gift.css';

/** `gift`: the gift this card came out of, if it was one. `wallet` below: the page is remembered as made by this wallet. */
/** `memo`: the order number of a pack that was paid for. The server asks the shop about it before the page says that the pull is real. */
export type Sharing = { pack: Pick<Pack, 'code' | 'price' | 'category'>; card: Pull; gift?: string; note?: string; memo?: string; rumble?: RumbleEnd };
/** A finished game of Rumble. `seat` is this browser's key to the room; the server looks up for itself what it won there. */
export type RumbleEnd = Won & { room: string; game: number; seat: string; others: { front: string; tier: Tier }[] };
/** Pages made since this page was opened, so that closing and opening this again does not make another one. */
const made = new Map<string, { picture: string; link: string }>();

export function ShareSheet({ pack, card, gift, note, memo, rumble, wallet, onClose }: Sharing & { wallet?: string; onClose: () => void }) {
  const id = `${rumble ? `${rumble.room}.${rumble.game}` : gift ?? pack.code}:${card.id}:${card.at}:${wallet ?? ''}`, known = made.get(id), [picture, setPicture] = useState(known?.picture ?? ''), [link, setLink] = useState(known?.link ?? ''), [failed, setFailed] = useState(''), [copied, setCopied] = useState(false);
  const root = useRef<HTMLDivElement>(null), site = `${location.origin}/`, text = postText({ pack, card, real: !!memo, rumble }), won = rumble?.place === 1, name = rumble ? 'error402-rumble.jpg' : 'error402-pull.jpg';
  useEffect(() => {
    let gone = false; root.current?.focus({ preventScroll: true }); if (made.has(id)) return;
    void (async () => {
      let drawn = '';
      try { drawn = await drawShare(pack, card, note, !!memo, rumble, rumble?.others); if (gone) return; setPicture(drawn); } catch { if (!gone) setFailed('The picture could not be made. You can still post the words.'); }
      try {
        if (!drawn) throw new Error(); const { shared } = await askGifts<{ shared: Shared }>(RIP_API, { ...(rumble ? { room: rumble.room, game: rumble.game, seat: rumble.seat } : gift ? { gift, card: card.id } : memo ? { memo } : { pack: pack.code, card: card.id }), ...(wallet ? { wallet } : {}), picture: drawn.slice(drawn.indexOf(',') + 1) });
        const page = pullUrl(shared.id, site); made.set(id, { picture: drawn, link: page }); if (!gone) setLink(page);
      } catch { if (gone) return; setLink(site); if (drawn) setFailed('The picture will not show up by itself this time. Save it and add it to your post.'); }
    })();
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `id` stands for the pull and the wallet
  }, [id]);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 2000); return () => clearTimeout(t); }, [copied]);
  const file = () => new File([Uint8Array.from(atob(picture.slice(picture.indexOf(',') + 1)), c => c.charCodeAt(0))], name, { type: 'image/jpeg' });
  const phone = picture !== '' && typeof navigator.canShare === 'function' && matchMedia('(pointer: coarse)').matches && navigator.canShare({ files: [file()] });
  return <div className="f-share" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="f-card" ref={root} role="dialog" aria-modal="true" aria-label={rumble ? 'Share this game' : 'Share this pull'} tabIndex={-1} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') onClose(); else trapTab(e, root.current); }}>
      <header><h2>{won ? 'Share your win' : rumble ? 'Share your cards' : 'Share your pull'}</h2><button className="f-close" aria-label="Close" onClick={onClose}>×</button></header>
      <div className="f-picture" data-ready={picture !== ''}>{picture && <img src={picture} alt={rumble ? `${won ? 'Rumble win' : 'Rumble'}, ${money(rumble.total)} in cards` : `${card.name}, worth ${money(card.value)}`}/>}</div>
      <p className="f-words">{text}</p>
      {link ? <a className="g-action" data-next href={postUrl(text, link)} target="_blank" rel="noopener">Post on X</a> : <button className="g-action" disabled>Making your post…</button>}
      <div className="f-more">
        {phone ? <button className="g-secondary" onClick={() => void navigator.share({ files: [file()], text: `${text} ${link || site}` }).catch(() => undefined)}>Other apps</button> : null}
        <a className="g-secondary" aria-disabled={!picture} href={picture || undefined} download={name}>Save picture</a>
        <button className="g-secondary" disabled={!link} onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true), () => undefined)}>{copied ? 'Copied' : 'Copy link'}</button>
      </div>
      <p className="f-fine" aria-live="polite">{failed || 'The words are already filled in on X. You can change them before you post.'}</p>
    </div>
  </div>;
}
