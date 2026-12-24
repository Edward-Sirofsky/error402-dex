// The last page before money moves: what it costs, what is likely to come back, and what the buyer confirms.
import { useEffect, useState } from 'react';
import type { Step } from '../../../markets/src/rip';
import { averageReturn } from '../../../packs/src/demo';
import type { Pack } from '../../../packs/src/types';
import { useSheet } from '../live/CoinPicker';
import { money, Odds } from './Results';
export const STEP_TEXT: Record<Step, string> = { ordering: 'Preparing your order…', signing: 'Confirm in your wallet…', paying: 'Paying…', opening: 'Paid. Drawing your card…' };
const AGREED = 'error402-packs-18';
const usdc = (v: number) => `${v.toLocaleString('en-US', { maximumFractionDigits: 2 })} USDC`;
export function Checkout({ pack, count, turbo, test, balance, step, problem, onPay, onTrade, onClose }: { pack: Pack; count: number; turbo: boolean; test: boolean; balance: number | null; step: Step | null; problem: string; onPay: () => void; onTrade?: () => void; onClose: () => void }) {
  const [sure, setSure] = useState(() => { try { return localStorage.getItem(AGREED) === 'yes'; } catch { return false; } }), busy = step !== null, box = useSheet(() => { if (!busy) onClose(); });
  useEffect(() => { try { if (sure) localStorage.setItem(AGREED, 'yes'); else localStorage.removeItem(AGREED); } catch {} }, [sure]);
  const total = pack.price * count, back = averageReturn(pack.average, pack.price, pack.buyback), missing = balance !== null && balance < total ? total - balance : 0, name = pack.edition.startsWith('$') ? pack.category : `${pack.category} ${pack.edition}`;
  return <div className="m-veil" onPointerDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}><div className="m-sheet m-pay" ref={box} role="dialog" aria-modal="true" aria-label="Buy packs" tabIndex={-1}>
    <header><h3>{count === 1 ? 'Buy this pack' : `Buy ${count} packs`}</h3><button className="m-close" aria-label="Close" disabled={busy} onClick={onClose}>×</button></header>
    <p className="m-total-line"><strong>{usdc(total)}</strong><span>{count} × {name}, {money(pack.price)}{test ? ', test money' : ''}</span></p>
    <Odds pack={pack}/>
    <div className="g-details">{back !== null && !test && <div className="g-detail"><span>If you sell every card straight back</span><span>{back < 100 ? `you lose ${(100 - back).toFixed(1)}% on average` : `${back.toFixed(1)}% on average`}</span></div>}
      <div className="g-detail"><span>Sell-back offer</span><span>{pack.buyback}% of the card’s value, for 72 hours</span></div>{turbo && <div className="g-detail"><span>Commons</span><span>Sold for USDC as they are opened</span></div>}
      <div className="g-detail"><span>Network fee</span><span>Paid by the card shop</span></div>{balance !== null && <div className="g-detail"><span>In your wallet</span><span>{usdc(balance)}</span></div>}</div>
    {!test && <label className="m-agree"><input type="checkbox" checked={sure} disabled={busy} onChange={e => setSure(e.target.checked)}/><span>I am 18 or older and may buy packs where I live. I know the card is random and can be worth less than I pay.</span></label>}
    {missing > 0 && !busy && <p className="m-warn">You need {usdc(missing)} more in this wallet.{onTrade && <button type="button" className="m-link" onClick={onTrade}>Swap for USDC</button>}</p>}
    {problem && !busy && <p className="m-error" role="alert">{problem}</p>}
    <button className="g-action" data-first data-busy={busy} disabled={busy || missing > 0 || (!test && !sure)} onClick={onPay}>{busy ? STEP_TEXT[step!] : `Pay ${usdc(total)}`}</button>
    <p className="g-fine">{step === 'paying' || step === 'opening' ? 'You can close this page if you have to. A paid pack waits for you here and can be opened for two hours. After that the card shop sends your money back.' : 'The cards, the draw and the money are handled by Collector Crypt. This page checks the payment before your wallet opens: exactly this amount, only to the card shop.'}</p>
  </div></div>;
}
