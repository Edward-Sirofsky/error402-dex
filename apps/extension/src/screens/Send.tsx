// Sending: coin, receiver, amount, one honest page with everything on it, and then the owner's yes.
import { useEffect, useRef, useState } from 'react';
import type { Coin } from '../../../../packages/markets/src/types';
import { worth } from '../../../../packages/wallet-check/src/live/engines';
import { short } from '../../../wallet/src/net/address';
import { dollars, nice, plain, readAmount } from '../../../wallet/src/net/amount';
import { INFO, type Net } from '../../../wallet/src/net/networks';
import { readReceiver } from '../../../wallet/src/net/request';
import { money } from '../../../wallet/src/state/money';
import { facts, most, pay, prepare, type Ready } from '../../../wallet/src/state/pay';
import { CoinIcon } from '../ui/icons';
import { Address, asAmount, Big, Btn, Check, Chip, Fact, fit, Main, NetFact, Note, openLink, Outcome, Page, Paid, useFonts } from '../ui/kit';
import { PickMine } from './Coins';
import { useReceiver } from '../../../wallet/src/state/receiver';
import { Careful, Remember, To } from './Receiver';
export type Start = { net: Net; coin: Coin };
export const Stay = () => document.documentElement.dataset.in === 'popup' ? <p className="small quiet mid">Keep this open for a moment.</p> : null;
export function Send({ onClose, start }: { onClose: () => void; start?: Start | undefined }) {
  const [what, setWhat] = useState<Start | null>(start ?? null);
  return what ? <Pay key={what.net + what.coin.id} {...what} onClose={onClose} onOther={start ? onClose : () => setWhat(null)}/> : <PickMine onBack={onClose} onPick={(net, coin) => setWhat({ net, coin })}/>;
}
function Pay({ net, coin, onClose, onOther }: Start & { onClose: () => void; onOther: () => void }) {
  const m = money.use(), [step, setStep] = useState<'to' | 'amount' | 'review' | 'sending' | 'done' | 'failed'>('to'), [text, setText] = useState(''), [typed, setTyped] = useState(''), [ready, setReady] = useState<Ready | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), [sure, setSure] = useState(false), [result, setResult] = useState<{ id?: string; text?: string; sent?: boolean }>({}), alive = useRef(true), going = useRef(false); useFonts();
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const info = INFO[net], r = useReceiver(text, net, coin), { to, name, own, met, fake } = r;
  const held = m[net].of(coin), amount = readAmount(typed, coin.decimals), value = amount && coin.price ? worth(coin, amount) : null, over = amount !== null && amount > held;
  /** A payment link can bring the amount along. */
  const put = (t: string) => { const clean = t.trim().slice(0, 700), more = clean ? readReceiver(clean, net, coin).amount : null; setText(clean); if (more) setTyped(plain(more, coin.decimals)); };
  const everything = async () => { if (!to) return; setProblem(null); setBusy(true); try { const all = coin.native ? await most(net, to, held) : held; if (!alive.current) return; setTyped(all > 0n ? plain(all, coin.decimals) : ''); if (all <= 0n) setProblem(`There is not enough ${coin.symbol} to pay the network fee.`); } catch (error) { setProblem((error as Error).message); } finally { if (alive.current) setBusy(false); } };
  const review = async () => { if (!to || !amount || over || busy) return; setBusy(true); setProblem(null); try { const r = await prepare(net, coin, to, amount); if (!alive.current) return; setSure(false); setReady(r); setStep('review'); } catch (error) { setProblem((error as Error).message); } finally { if (alive.current) setBusy(false); } };
  const go = async () => {
    if (!ready || going.current) return; going.current = true; setProblem(null);
    try { const id = await pay(ready, name, () => { if (alive.current) setStep('sending'); }); if (alive.current) { setResult({ id }); setStep('done'); } }
    catch (error) { const e = error as { message: string; kind?: string; sent?: boolean; id?: string }; if (!alive.current) return; if (e.kind === 'closed') { setStep('review'); return; } setResult({ text: e.message, sent: !!e.sent, ...(e.id ? { id: e.id } : {}) }); setStep('failed'); } finally { going.current = false; }
  };
  const big = amount ? `${nice(amount, coin.decimals)} ${coin.symbol}` : '', see = (id: string) => openLink(info.tx(id));
  if (step === 'failed') { const { id } = result, open = !!result.sent; return <Outcome title={open ? 'Not confirmed yet' : 'Not sent'} big={big} text={result.text} onClose={onClose} link={id ? () => see(id) : undefined} again={open ? undefined : () => { setProblem(null); setStep('amount'); }}/>; }
  if ((step === 'review' || step === 'sending' || step === 'done') && ready) {
    const before = step === 'review', done = step === 'done';
    const p = ready.payment, f = facts(ready), risk = !met && f.warn !== null, coinOf = info.coin, feeText = `${f.most ? 'at most ' : ''}${nice(f.fee, coinOf.decimals, 4)} ${coinOf.symbol}`, native = m[net].list.find(h => h.coin.native)?.coin ?? (coin.native ? coin : null), feeUsd = native?.price ? worth(native, f.fee) : null, ask = before && (risk || !!fake);
    return <Page title={before ? 'Check before you send' : done ? 'Sent' : 'Sending'} onBack={before ? () => { setStep('amount'); setProblem(null); } : done ? onClose : undefined} foot={<>{ask && <Check on={sure} title="I compared the whole address" onClick={() => setSure(!sure)}/>}{step === 'sending' && <Stay/>}{done && <Remember r={r}/>}{done && result.id && <Btn title="See it on the network" icon="out" onClick={() => see(result.id!)}/>}
      <Main title={before ? `Send ${nice(p.amount, coin.decimals)} ${coin.symbol}` : 'Sending…'} busy={step === 'sending'} {...(done ? { done: 'Sent' } : {})} disabled={ask && !sure} onClick={() => { if (before) void go(); else onClose(); }}/></>}>
      <div className="x-hero"><CoinIcon coin={coin} net={net} size={48}/><Big text={`${nice(p.amount, coin.decimals)} ${coin.symbol}`}/>{done ? <Paid/> : value !== null && <p className="muted num">{dollars(value)}</p>}</div>
      <div className="x-pane" style={{ padding: 14, display: 'grid', gap: 7 }}><p className="small muted mid">{name ? `To ${name}` : own ? 'To yourself' : 'To this address'}</p><Address address={p.to}/></div>
      {before && <Careful r={r} warn={f.warn}/>}
      {done && net === 'bitcoin' && <Note>Bitcoin needs about ten minutes to confirm it.</Note>}{f.arrives < p.amount && <Note tone="warn">{`${coin.symbol} keeps a part of every payment. ${nice(f.arrives, coin.decimals)} ${coin.symbol} will arrive.`}</Note>}
      <div className="x-pane"><NetFact net={net}/><Fact name="Network fee">{feeUsd !== null ? `${feeText} (${dollars(feeUsd)})` : feeText}</Fact>{f.opening && <Fact name="Included">{`Opens their ${coin.symbol} account`}</Fact>}<Fact name="Our fee" tone="up">None</Fact></div></Page>;
  }
  if (step === 'amount' && to) return <form style={{ display: 'contents' }} onSubmit={e => { e.preventDefault(); void review(); }}><Page title={`Send ${coin.symbol}`} onBack={() => { setProblem(null); setStep('to'); }} center foot={<Main type="submit" title={over ? `Not enough ${coin.symbol}` : 'Continue'} busy={busy} disabled={!amount || over}/>}>
    <div className="x-hero" style={{ gap: 6, paddingBottom: 30 }}><p className="small quiet">To {name ?? short(to)}</p><input className={`x-big wide num ${over ? 'down' : ''}`} style={{ fontSize: fit(typed, 54, 330), height: 70 }} inputMode="decimal" autoFocus autoComplete="off" aria-label={`Amount in ${coin.symbol}`} placeholder="0" value={typed} onChange={e => { setProblem(null); setTyped(asAmount(e.target.value, coin.decimals, typed)); }}/><p className="muted num">{value !== null ? `${coin.symbol}, about ${dollars(value)}` : coin.symbol}</p><div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14 }}><span className="small quiet num">You have {nice(held, coin.decimals)} {coin.symbol}</span><Chip title="All of it" disabled={busy} onClick={() => void everything()}/></div></div>{problem && <Note tone="down">{problem}</Note>}</Page></form>;
  return <To title={`Send ${coin.symbol}`} r={r} text={text} put={put} onBack={onOther} onNext={() => setStep('amount')} onPick={address => { setText(address); setStep('amount'); }}/>;
}
