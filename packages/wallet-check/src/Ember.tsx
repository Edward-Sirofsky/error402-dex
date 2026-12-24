// The third look is earned (see spending/src/rules.ts). Its ball in the header shows a lock, and this window says how far it is.
import { useEffect, useState } from 'react';
import { GOAL } from '../../spending/src/rules';
import { brief, useSheet } from './live/CoinPicker';
import { spent, useSpent } from './spent';
import './ember.css';

const dollars = (n: number) => `$${Math.floor(n).toLocaleString('en-US')}`;
export const Lock = ({ open = false }: { open?: boolean }) => <svg viewBox="0 0 16 16" aria-hidden="true" data-open={open}><path className="u-bow" d="M5 7.4V5.2a3 3 0 0 1 6 0v2.2"/><rect x="3.4" y="7.2" width="9.2" height="6.6" rx="1.9"/></svg>;
export function EmberSheet({ using, onUse, onClose }: { using: boolean; onUse: () => void; onClose: () => void }) {
  const s = useSpent(), box = useSheet(onClose), goal = s.totals?.goal ?? GOAL, share = s.open ? 1 : Math.min(1, s.total / goal), used = Object.entries(s.totals?.wallets ?? {}), [news] = useState(s.fresh);
  useEffect(() => { spent.looked(); void spent.check(); }, []);
  return <div className="m-veil" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="m-sheet m-small u-sheet" ref={box} role="dialog" aria-modal="true" aria-label="The Ember look" tabIndex={-1}>
    <header><h3>{s.open ? 'Ember is yours' : 'Unlock Ember'}</h3><button className="m-close" aria-label="Close" onClick={onClose}>×</button></header>
    <div className="u-card" data-open={s.open} data-news={news}><span className="u-lock"><Lock open={s.open}/></span>
      <p><strong>{s.totals ? dollars(s.total) : s.open ? 'Unlocked' : '…'}</strong>{s.totals && <span>of {dollars(goal)}</span>}</p>
      <div className="u-bar" role="progressbar" aria-label="Spent so far" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(goal, Math.floor(s.total))}><i style={{ width: `${share * 100}%` }}/></div></div>
    <p className="u-text">{s.open ? 'You earned the third look of error402. It works on every device where you connect the same wallet.' : `Spend ${dollars(goal)} on swaps, card packs or both, and the third look of error402 opens for you.`}</p>
    {!s.open && <p className="m-note">{s.failed && !s.totals ? 'Your total did not load. Close this window and open it again in a moment.' : !used.length ? 'Connect a wallet to start counting. ' : `Counted from ${used.map(([w, usd]) => used.length > 1 ? `${brief(w)} (${dollars(usd)})` : brief(w)).join(', ')}. `}{!(s.failed && !s.totals) && 'Only real money counts. Free stablecoin swaps, practice money, demo packs and test networks do not.'}</p>}
    {s.checking > 0 && <p className="m-note" role="status">{s.checking === 1 ? 'One payment is' : `${s.checking} payments are`} still being checked.</p>}
    {s.open && !using && <button className="g-action" onClick={() => { onUse(); onClose(); }}>Use Ember</button>}
  </div></div>;
}
