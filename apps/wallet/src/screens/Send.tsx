// Sending: coin, receiver, amount, one honest page with everything on it, and then the owner's yes.
import { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { Coin } from '../../../../packages/markets/src/types';
import { worth } from '../../../../packages/wallet-check/src/live/engines';
import { money } from '../state/money';
import { facts, most, pay, prepare, type Ready } from '../state/pay';
import { useReceiver } from '../state/receiver';
import { short } from '../net/address';
import { readReceiver } from '../net/request';
import { dollars, nice, plain, readAmount } from '../net/amount';
import { INFO, type Net } from '../net/networks';
import { Block, Button, buzz, Chip, CoinIcon, Fact, Keys, Notice, Page, Sheet, Txt } from '../ui/kit';
import { NetIcon } from '../ui/icons';
import { PickMine } from './Coins';
import { Outcome, Paid } from './Outcome';
import { AddressText } from './Receive';
import { Careful, Compared, Remember, Who } from './Receiver';
import { Scan } from './Scan';

type Step = 'to' | 'amount' | 'review' | 'sending' | 'done' | 'failed';
export type Start = { net: Net; coin: Coin; /** From a scanned code. */ to?: string; amount?: bigint };
export function Send({ onClose, start }: { onClose: () => void; start?: Start }) {
  const [what, setWhat] = useState<Start | null>(start ?? null);
  return what ? <Pay key={what.net + what.coin.id} {...what} onClose={onClose} {...(start ? {} : { onOther: () => setWhat(null) })}/> : <PickMine title="Send which coin?" onClose={onClose} onPick={(net, coin) => setWhat({ net, coin })}/>;
}
function Pay({ net, coin, to: asked, amount: wish, onClose, onOther }: Start & { onClose: () => void; onOther?: () => void }) {
  const m = money.use(), [step, setStep] = useState<Step>(asked ? 'amount' : 'to'), [text, setText] = useState(asked ?? ''), [scan, setScan] = useState(false), [typed, setTyped] = useState(wish ? plain(wish, coin.decimals) : ''), [ready, setReady] = useState<Ready | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), [sure, setSure] = useState(false), [result, setResult] = useState<{ id?: string; text?: string; sent?: boolean }>({}), alive = useRef(true), going = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const info = INFO[net], r = useReceiver(text, net, coin), { to, fake, name, own, met } = r;
  const held = m[net].of(coin), amount = readAmount(typed, coin.decimals), value = amount && coin.price ? worth(coin, amount) : null, over = amount !== null && amount > held;
  /** A payment link can bring the amount along. */
  const put = (t: string) => { const clean = t.trim().slice(0, 700), more = readReceiver(clean, net, coin).amount; setText(clean); if (more) setTyped(plain(more, coin.decimals)); };
  if (scan) return <Scan title={`Pay with ${coin.symbol}`} hint={`An address or a payment code on ${info.name}`} onClose={() => setScan(false)} onText={t => { put(t); setScan(false); }}/>;
  const press = (k: string) => { setProblem(null); setTyped(t => k === 'erase' ? t.slice(0, -1) : k === '.' ? t.includes('.') ? t : `${t || '0'}.` : t === '0' ? k : (t.split('.')[1]?.length ?? 0) >= coin.decimals || t.length > 24 ? t : t + k); };
  const everything = async () => { if (!to) return; setProblem(null); setBusy(true); try { const all = coin.native ? await most(net, to, held) : held; if (!alive.current) return; setTyped(all > 0n ? plain(all, coin.decimals) : ''); if (all <= 0n) setProblem(`There is not enough ${coin.symbol} to pay the network fee.`); } catch (error) { setProblem((error as Error).message); } finally { if (alive.current) setBusy(false); } };
  const review = async () => { if (!to || !amount) return; setBusy(true); setProblem(null); try { const r = await prepare(net, coin, to, amount); if (!alive.current) return; setSure(false); setReady(r); setStep('review'); } catch (error) { setProblem((error as Error).message); } finally { if (alive.current) setBusy(false); } };
  const go = async () => {
    if (!ready || going.current) return; going.current = true; setProblem(null);
    try { const id = await pay(ready, name, () => { if (alive.current) setStep('sending'); }); buzz('good'); if (alive.current) { setResult({ id }); setStep('done'); } }
    catch (error) { const e = error as { message: string; kind?: string; sent?: boolean; id?: string }; if (!alive.current) return; if (e.kind === 'closed') { setStep('review'); return; } buzz('bad'); setResult({ text: e.message, sent: !!e.sent, ...(e.id ? { id: e.id } : {}) }); setStep('failed'); }
    finally { going.current = false; }
  };
  const big = amount ? `${nice(amount, coin.decimals)} ${coin.symbol}` : '';
  if (step === 'failed') {
    const { id } = result, open = !!result.sent;
    return <Outcome title={open ? 'Not confirmed yet' : 'Not sent'} big={big} text={result.text} onClose={onClose} {...(id ? { link: () => void Linking.openURL(info.tx(id)) } : {})} {...(!open ? { again: () => { setProblem(null); setStep('amount'); } } : {})}/>;
  }
  if ((step === 'review' || step === 'sending' || step === 'done') && ready) {
    // The page stays as it is while the money leaves: only the button moves on.
    const before = step === 'review', done = step === 'done';
    const p = ready.payment, f = facts(ready), risk = !met && f.warn !== null, coinOf = info.coin, feeText = `${f.most ? 'at most ' : ''}${nice(f.fee, coinOf.decimals, 4)} ${coinOf.symbol}`, own2 = m[net].list.find(h => h.coin.native)?.coin ?? (coin.native ? coin : null), feeUsd = own2?.price ? worth(own2, f.fee) : null;
    return <Sheet title={before ? 'Check before you send' : done ? 'Sent' : 'Sending'} {...(before ? { onBack: () => { setStep('amount'); setProblem(null); } } : {})} onClose={onClose} fixed={<>{before && (risk || fake) && <Compared on={sure} onPress={() => setSure(!sure)}/>}{step === 'sending' && <Notice>You can close this. It carries on.</Notice>}{done && <Animated.View entering={FadeIn.delay(500).duration(260)} style={{ gap: 11 }}><Remember r={r}/>{result.id && <Button title="See it on the network" icon="out" onPress={() => void Linking.openURL(info.tx(result.id!))}/>}</Animated.View>}
      <Button key="go" kind="main" title={before ? `Send ${nice(p.amount, coin.decimals)} ${coin.symbol}` : done ? 'Done' : 'Sending…'} busy={step === 'sending'} {...(done ? { done: 'Sent' } : {})} disabled={before && (risk || !!fake) && !sure} onPress={() => { if (before) void go(); else onClose(); }}/></>}>
      <Page><View style={{ alignItems: 'center', gap: 6, paddingVertical: 8 }}><CoinIcon coin={coin} net={net} size={54}/><Txt size={33} weight="wide" center adjustsFontSizeToFit lines={1} digits style={{ marginTop: 6 }}>{`${nice(p.amount, coin.decimals)} ${coin.symbol}`}</Txt>{value !== null && <Txt tone="muted" digits>{dollars(value)}</Txt>}{/* Its place is kept, so nothing moves when it comes. */}<View style={{ minHeight: 21 }}>{done && <Paid/>}</View></View>
        <Block style={{ padding: 16, gap: 10 }}><Txt size={14} tone="muted" center>{name ? `To ${name}` : own ? 'To yourself' : 'To this address'}</Txt><AddressText address={p.to} size={17}/></Block>
        {before && <Careful r={r} warn={f.warn}/>}
        {done && net === 'bitcoin' && <Notice>Bitcoin needs about ten minutes to confirm it.</Notice>}{f.arrives < p.amount && <Notice tone="warn">{`${coin.symbol} keeps a part of every payment. ${nice(f.arrives, coin.decimals)} ${coin.symbol} will arrive.`}</Notice>}
        <Block><Fact name="Network"><View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><NetIcon net={net}/><Txt size={14} weight="semi">{info.name}</Txt></View></Fact><Fact name="Network fee">{feeUsd !== null ? `${feeText} (${dollars(feeUsd)})` : feeText}</Fact>{f.opening && <Fact name="Included">{`Opens their ${coin.symbol} account`}</Fact>}<Fact name="Our fee" last tone="up">None</Fact></Block></Page></Sheet>;
  }
  if (step === 'amount' && to) return <Sheet title={`Send ${coin.symbol}`} onBack={() => { setProblem(null); setStep('to'); }} onClose={onClose} fixed={<Button kind="main" title={over ? `Not enough ${coin.symbol}` : 'Continue'} busy={busy} disabled={!amount || over} onPress={() => void review()}/>}>
    <View style={{ flex: 1, justifyContent: 'space-between', paddingHorizontal: 18 }}><View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 7 }}><Txt size={52} weight="wide" center lines={1} adjustsFontSizeToFit digits accessibilityLabel={`${typed || '0'} ${coin.symbol}`} tone={over ? 'down' : typed ? 'ink' : 'muted'}>{typed || '0'}</Txt><Txt size={16} tone="muted" digits>{value !== null ? dollars(value) : coin.symbol}</Txt>{asked && <Txt size={14} tone="quiet">{`To ${name ?? short(to)}`}</Txt>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}><Txt size={14} tone="quiet" digits>{`You have ${nice(held, coin.decimals)} ${coin.symbol}`}</Txt><Chip title="All of it" disabled={busy} onPress={() => void everything()}/></View>{problem && <View style={{ marginTop: 12, width: '100%' }}><Notice tone="down">{problem}</Notice></View>}</View><Keys dot onKey={press}/></View></Sheet>;
  return <Sheet title={`Send ${coin.symbol}`} onClose={onClose} {...(onOther ? { onBack: onOther } : {})} fixed={<Button kind="main" title="Continue" disabled={!to} onPress={() => setStep('amount')}/>}>
    <Page><Who r={r} text={text} put={put} onScan={() => setScan(true)} onPick={address => { setText(address); setStep('amount'); }}/></Page></Sheet>;
}
