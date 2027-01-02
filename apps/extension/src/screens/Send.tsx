// Sending: coin, receiver, amount, one honest page with everything on it, and then the owner's yes.
import { useEffect, useRef, useState } from 'react';
import type { Coin } from '../../../../packages/markets/src/types';
import { worth } from '../../../../packages/wallet-check/src/live/engines';
import { lookalike, short } from '../../../wallet/src/net/address';
import { dollars, nice, plain, readAmount } from '../../../wallet/src/net/amount';
import { addressOn, INFO, isEvm, type Net } from '../../../wallet/src/net/networks';
import { readReceiver } from '../../../wallet/src/net/request';
import { partners } from '../../../wallet/src/state/log';
import { money, owner } from '../../../wallet/src/state/money';
import { facts, most, pay, prepare, type Ready } from '../../../wallet/src/state/pay';
import { save, session } from '../wallet/session';
import { CoinIcon, NetIcon } from '../ui/icons';
import { Address, asAmount, Big, Btn, Check, Chip, Fact, Field, fit, Group, List, Main, NetFact, Note, openLink, Outcome, Page, Paid, Row, useFonts } from '../ui/kit';
import { PickMine } from './Coins';
export type Start = { net: Net; coin: Coin };
export const Stay = () => document.documentElement.dataset.in === 'popup' ? <p className="small quiet mid">Keep this open for a moment.</p> : null;
export function Send({ onClose, start }: { onClose: () => void; start?: Start | undefined }) {
  const [what, setWhat] = useState<Start | null>(start ?? null);
  return what ? <Pay key={what.net + what.coin.id} {...what} onClose={onClose} onOther={start ? onClose : () => setWhat(null)}/> : <PickMine onBack={onClose} onPick={(net, coin) => setWhat({ net, coin })}/>;
}
function Pay({ net, coin, onClose, onOther }: Start & { onClose: () => void; onOther: () => void }) {
  const m = money.use(), { saved } = session.use(), [step, setStep] = useState<'to' | 'amount' | 'review' | 'sending' | 'done' | 'failed'>('to'), [text, setText] = useState(''), [typed, setTyped] = useState(''), [ready, setReady] = useState<Ready | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), [sure, setSure] = useState(false), [result, setResult] = useState<{ id?: string; text?: string; sent?: boolean }>({}), [keep, setKeep] = useState<string | null>(null), alive = useRef(true), going = useRef(false); useFonts();
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const info = INFO[net], read = text.trim() ? readReceiver(text, net, coin) : null, to = read?.address ?? null, me = addressOn(owner(), net);
  // The three Ethereum-style networks share addresses, so a name saved on one of them is right on the others too.
  const list = saved.filter(s => s.chain === net || isEvm(s.chain) && isEvm(net)), known = [...list.map(s => s.address), ...partners(), me], fake = to ? lookalike(to, known) : null, name = to ? list.find(s => s.address === to)?.name ?? null : null, own = to === me, met = to !== null && known.includes(to);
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
    const before = step === 'review', done = step === 'done', store = () => { if (to && keep?.trim()) { save({ chain: net, address: to, name: keep.trim() }); setKeep('saved'); } };
    const p = ready.payment, f = facts(ready), risk = !met && f.warn !== null, coinOf = info.coin, feeText = `${f.most ? 'at most ' : ''}${nice(f.fee, coinOf.decimals, 4)} ${coinOf.symbol}`, native = m[net].list.find(h => h.coin.native)?.coin ?? (coin.native ? coin : null), feeUsd = native?.price ? worth(native, f.fee) : null, ask = before && (risk || !!fake);
    return <Page title={before ? 'Check before you send' : done ? 'Sent' : 'Sending'} onBack={before ? () => { setStep('amount'); setProblem(null); } : done ? onClose : undefined} foot={<>{ask && <Check on={sure} title="I compared the whole address" onClick={() => setSure(!sure)}/>}{step === 'sending' && <Stay/>}{done && to && !name && !own && keep !== 'saved' && (keep === null ? <Btn title="Save this address" icon="people" onClick={() => setKeep('')}/> : <form onSubmit={e => { e.preventDefault(); store(); }}><Field autoFocus label="Name" value={keep} onChange={setKeep} placeholder="Name, for example Savings" maxLength={24} right={<Chip title="Save" disabled={!keep.trim()} onClick={store}/>}/></form>)}{done && result.id && <Btn title="See it on the network" icon="out" onClick={() => see(result.id!)}/>}
      <Main title={before ? `Send ${nice(p.amount, coin.decimals)} ${coin.symbol}` : 'Sending…'} busy={step === 'sending'} {...(done ? { done: 'Sent' } : {})} disabled={ask && !sure} onClick={() => { if (before) void go(); else onClose(); }}/></>}>
      <div className="x-hero"><CoinIcon coin={coin} net={net} size={48}/><Big text={`${nice(p.amount, coin.decimals)} ${coin.symbol}`}/>{done ? <Paid/> : value !== null && <p className="muted num">{dollars(value)}</p>}</div>
      <div className="x-pane" style={{ padding: 14, display: 'grid', gap: 7 }}><p className="small muted mid">{name ? `To ${name}` : own ? 'To yourself' : 'To this address'}</p><Address address={p.to}/></div>
      {!before ? null : fake ? <Note tone="down">{`Careful: this address looks like ${list.find(s => s.address === fake)?.name ?? short(fake)}, but it is a different one. Thieves do this on purpose. Get the address again from the person you want to pay.`}</Note> : !met && f.warn === 'program' ? <Note tone="warn">This address is a program, not an ordinary wallet. Only go on if you know it.</Note> : !met && f.warn === 'new' ? <Note tone="warn">This address has never been used on this network. That is normal for a new wallet, but check every part of it.</Note> : null}
      {done && net === 'bitcoin' && <Note>Bitcoin needs about ten minutes to confirm it.</Note>}{f.arrives < p.amount && <Note tone="warn">{`${coin.symbol} keeps a part of every payment. ${nice(f.arrives, coin.decimals)} ${coin.symbol} will arrive.`}</Note>}
      <div className="x-pane"><NetFact net={net}/><Fact name="Network fee">{feeUsd !== null ? `${feeText} (${dollars(feeUsd)})` : feeText}</Fact>{f.opening && <Fact name="Included">{`Opens their ${coin.symbol} account`}</Fact>}<Fact name="Our fee" tone="up">None</Fact></div></Page>;
  }
  if (step === 'amount' && to) return <form style={{ display: 'contents' }} onSubmit={e => { e.preventDefault(); void review(); }}><Page title={`Send ${coin.symbol}`} onBack={() => { setProblem(null); setStep('to'); }} center foot={<Main type="submit" title={over ? `Not enough ${coin.symbol}` : 'Continue'} busy={busy} disabled={!amount || over}/>}>
    <div className="x-hero" style={{ gap: 6, paddingBottom: 30 }}><p className="small quiet">To {name ?? short(to)}</p><input className={`x-big wide num ${over ? 'down' : ''}`} style={{ fontSize: fit(typed, 54, 330), height: 70 }} inputMode="decimal" autoFocus autoComplete="off" aria-label={`Amount in ${coin.symbol}`} placeholder="0" value={typed} onChange={e => { setProblem(null); setTyped(asAmount(e.target.value, coin.decimals, typed)); }}/><p className="muted num">{value !== null ? `${coin.symbol}, about ${dollars(value)}` : coin.symbol}</p><div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14 }}><span className="small quiet num">You have {nice(held, coin.decimals)} {coin.symbol}</span><Chip title="All of it" disabled={busy} onClick={() => void everything()}/></div></div>{problem && <Note tone="down">{problem}</Note>}</Page></form>;
  return <Page title={`Send ${coin.symbol}`} onBack={onOther} foot={<Main title="Continue" disabled={!to} onClick={() => setStep('amount')}/>}>
    <p className="quiet" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 3px' }}><NetIcon net={net} size={20}/>{`They need an address on ${info.name}.`}</p><Field long autoFocus label="Address" value={text} onChange={put} placeholder={net === 'bitcoin' ? 'Bitcoin address, often starts with bc1' : net === 'solana' ? 'Solana address' : 'Address, starts with 0x'} maxLength={700} right={text ? <Chip title="Clear" onClick={() => setText('')}/> : undefined}/>
    {read?.problem && <Note tone="down">{read.problem}</Note>}{to && <div className="x-pane" style={{ padding: 14, display: 'grid', gap: 7 }}><p className="small muted mid">{name ?? (own ? 'This is your own address' : 'Compare it with the person you pay')}</p><Address address={to}/></div>}
    {!text && list.length > 0 && <><Group>Saved</Group><List>{list.map(s => <Row key={s.chain + s.address} icon="people" title={s.name} sub={short(s.address)} onClick={() => { setText(s.address); setStep('amount'); }}/>)}</List></>}</Page>;
}
