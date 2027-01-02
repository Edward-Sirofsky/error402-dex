// Choosing a coin: the well-known ones first, everything else by name or address, with a clear warning for unchecked coins.
import { useEffect, useRef, useState } from 'react';
import type { Coin } from '../../../markets/src/types';
import { units, worth, type Balances, type Engine } from './engines';
export const dollars = (v: number | null | undefined): string => v === null || v === undefined || !Number.isFinite(v) ? '' : v === 0 ? '$0' : Math.abs(v) < 0.01 ? `$${v.toLocaleString('en-US', { maximumSignificantDigits: 3, maximumFractionDigits: 12 })}` : v.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: Math.abs(v) < 1 ? 4 : 2 });
export const brief = (id: string): string => `${id.slice(0, 4)}…${id.slice(-4)}`;
export function CoinIcon({ coin, size = 32, now }: { coin: Pick<Coin, 'symbol' | 'icon'>; size?: number; /** Loads at once, for a picture that moves. */ now?: boolean }) {
  const [failed, setFailed] = useState<string | null>(null);
  return <span className="m-coin" style={{ width: size, height: size, fontSize: size * 0.42 }} aria-hidden="true">{coin.icon && failed !== coin.icon ? <img src={coin.icon} alt="" width={size} height={size} loading={now ? 'eager' : 'lazy'} decoding={now ? 'sync' : 'async'} referrerPolicy="no-referrer" onError={() => setFailed(coin.icon)}/> : coin.symbol[0]?.toUpperCase() ?? '?'}</span>;
}
/** Keeps the keyboard inside an open box, closes it with Escape and gives the focus back afterwards. */
export function useSheet(onClose: () => void) {
  const box = useRef<HTMLDivElement>(null), close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null, inside = () => [...box.current!.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]')].filter(e => e.offsetParent);
    (box.current!.querySelector<HTMLElement>('[data-first]') ?? box.current!).focus({ preventScroll: true });
    const keys = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); close.current(); return; } if (e.key !== 'Tab') return; const all = inside(), first = all[0], last = all.at(-1); if (!first || !last) return; if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); } };
    document.addEventListener('keydown', keys); return () => { document.removeEventListener('keydown', keys); before?.focus({ preventScroll: true }); };
  }, []);
  return box;
}
export function CoinPicker({ engine, coins, held, onPick, onClose }: { engine: Engine; coins: Coin[]; held: Balances | null; onPick: (coin: Coin) => void; onClose: () => void }) {
  const [text, setText] = useState(''), [found, setFound] = useState<{ text: string; coins?: Coin[]; error?: string }>({ text: '' }), [risky, setRisky] = useState<Coin | null>(null), box = useSheet(onClose);
  useEffect(() => {
    const query = text.trim(); if (!query) { setFound({ text: '' }); return; } let alive = true;
    const timer = setTimeout(() => engine.search(query).then(list => { if (alive) setFound({ text: query, coins: list }); }, error => { if (alive) setFound({ text: query, error: (error as Error).message }); }), 280);
    return () => { alive = false; clearTimeout(timer); };
  }, [text, engine]);
  const query = text.trim(), mine = held?.coins ?? [], list = query ? found.text === query ? found.coins : undefined : [...mine.map(m => m.coin), ...coins.filter(c => !mine.some(m => m.coin.id === c.id))];
  const row = (coin: Coin) => { const amount = held?.of(coin) ?? 0n; return <li key={coin.id}><button type="button" onClick={() => coin.verified ? onPick(coin) : setRisky(coin)}>
    <CoinIcon coin={coin} size={38}/><span><strong>{coin.symbol}{!coin.verified && <em>Not checked</em>}</strong><small>{coin.name}{!coin.verified && ` · ${brief(coin.id)}`}</small></span>
    <span className="m-right">{amount > 0n ? <><strong>{units(amount, coin.decimals)}</strong><small>{dollars(worth(coin, amount) || null)}</small></> : <small>{dollars(coin.price)}</small>}</span></button></li>; };
  return <div className="m-veil" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="m-sheet" ref={box} role="dialog" aria-modal="true" aria-label="Choose a coin" tabIndex={-1}>
    {risky ? <div className="m-risk"><CoinIcon coin={risky} size={54}/><h3>Do you know this coin?</h3><p>Anybody can make a coin and name it <b>{risky.symbol}</b>. This one is not on {engine.router.name}’s list of checked coins. It could be worthless or impossible to sell.</p>
      <p className="m-address">{risky.id}</p><p>{risky.liquidity !== null ? `${dollars(risky.liquidity)} can be traded against it. ` : ''}Compare the address with the project’s own website first.</p>
      <div className="m-two"><button className="g-secondary" data-first onClick={() => setRisky(null)}>Go back</button><button className="g-secondary m-danger" onClick={() => onPick(risky)}>Use it anyway</button></div></div>
    : <><header><h3>Choose a coin</h3><button className="m-close" aria-label="Close" onClick={onClose}>×</button></header>
      <input data-first type="search" value={text} placeholder="Name or address" aria-label="Search by name or address" autoComplete="off" spellCheck={false} onChange={e => setText(e.target.value)}/>
      <ul className="m-list" tabIndex={-1}>{list?.map(row)}{query && !list && <li className="m-empty">{found.text === query && found.error ? found.error : 'Searching…'}</li>}{query && list?.length === 0 && <li className="m-empty">Nothing found. Paste the coin’s address to be sure.</li>}</ul></>}
  </div></div>;
}
