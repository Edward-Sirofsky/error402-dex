// Sending: coin, receiver, amount, one honest page with everything on it, and then the owner's yes.
import * as Clipboard from 'expo-clipboard';
import { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { Coin } from '../../../../packages/markets/src/types';
import { worth } from '../../../../packages/wallet-check/src/live/engines';
import { partners } from '../state/log';
import { money, owner } from '../state/money';
import { most, pay, prepare, type Ready } from '../state/pay';
import { save, session } from '../state/session';
import { lookalike, short } from '../net/address';
import { readReceiver } from '../net/request';
import { dollars, nice, plain, readAmount } from '../net/amount';
import { addressOn, INFO, isEvm, type Net } from '../net/networks';
import { Block, Button, buzz, Chip, CoinIcon, Fact, Field, Flat, Keys, Notice, Page, Row, Sheet, Txt } from '../ui/kit';
import { Icon, NetIcon } from '../ui/icons';
import { useColours } from '../ui/theme';
import { PickMine } from './Coins';
import { Outcome, Paid } from './Outcome';
import { AddressText } from './Receive';
import { Scan } from './Scan';

type Step = 'to' | 'amount' | 'review' | 'sending' | 'done' | 'failed';
/** Everything about a prepared payment that the owner should know, in one shape for all networks. */
export function facts(r: Ready): { fee: bigint; most: boolean; opening: boolean; arrives: bigint; warn: 'program' | 'new' | null } {
  if (r.chain === 'solana') return { fee: r.fee + r.opening, most: false, opening: r.opening > 0n, arrives: r.arrives, warn: r.fresh ? 'new' : null };
  if (r.chain === 'bitcoin') return { fee: r.fee, most: false, opening: false, arrives: r.payment.amount, warn: r.fresh ? 'new' : null };
  return { fee: r.fee, most: true, opening: false, arrives: r.payment.amount, warn: r.contract ? 'program' : r.fresh ? 'new' : null };
}
export type Start = { net: Net; coin: Coin; /** From a scanned code. */ to?: string; amount?: bigint };
export function Send({ onClose, start }: { onClose: () => void; start?: Start }) {
  const [what, setWhat] = useState<Start | null>(start ?? null);
  return what ? <Pay key={what.net + what.coin.id} {...what} onClose={onClose} {...(start ? {} : { onOther: () => setWhat(null) })}/> : <PickMine title="Send which coin?" onClose={onClose} onPick={(net, coin) => setWhat({ net, coin })}/>;
}
function Pay({ net, coin, to: asked, amount: wish, onClose, onOther }: Start & { onClose: () => void; onOther?: () => void }) {
  const c = useColours(), m = money.use(), { saved } = session.use(), [step, setStep] = useState<Step>(asked ? 'amount' : 'to'), [text, setText] = useState(asked ?? ''), [scan, setScan] = useState(false), [typed, setTyped] = useState(wish ? plain(wish, coin.decimals) : ''), [ready, setReady] = useState<Ready | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), [sure, setSure] = useState(false), [result, setResult] = useState<{ id?: string; text?: string; sent?: boolean }>({}), [keep, setKeep] = useState<string | null>(null), alive = useRef(true), going = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const info = INFO[net], read = text.trim() ? readReceiver(text, net, coin) : null, to = read?.address ?? null, me = addressOn(owner(), net);
  // The three Ethereum-style networks share addresses, so a name saved on one of them is right on the others too.
  const list = saved.filter(s => s.chain === net || isEvm(s.chain) && isEvm(net)), known = [...list.map(s => s.address), ...partners(), me], fake = to ? lookalike(to, known) : null, name = to ? list.find(s => s.address === to)?.name ?? null : null, own = to === me, met = to !== null && known.includes(to);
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
    const before = step === 'review', done = step === 'done', store = () => { if (to && keep?.trim()) { save({ chain: net, address: to, name: keep.trim() }); setKeep('saved'); } };
    const p = ready.payment, f = facts(ready), risk = !met && f.warn !== null, coinOf = info.coin, feeText = `${f.most ? 'at most ' : ''}${nice(f.fee, coinOf.decimals, 4)} ${coinOf.symbol}`, own2 = m[net].list.find(h => h.coin.native)?.coin ?? (coin.native ? coin : null), feeUsd = own2?.price ? worth(own2, f.fee) : null;
    return <Sheet title={before ? 'Check before you send' : done ? 'Sent' : 'Sending'} {...(before ? { onBack: () => { setStep('amount'); setProblem(null); } } : {})} onClose={onClose} fixed={<>{before && (risk || fake) && <Row last lead={<View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: sure ? c.accent : c.muted, backgroundColor: sure ? c.on : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{sure && <Icon name="check" size={17} color="#fff" weight={2.6}/>}</View>} title="I compared the whole address" right={<View/>} onPress={() => setSure(!sure)}/>}{step === 'sending' && <Notice>You can close this. It carries on.</Notice>}{done && <Animated.View entering={FadeIn.delay(500).duration(260)} style={{ gap: 11 }}>{to && !name && !own ? keep === null ? <Button title="Save this address" icon="people" onPress={() => setKeep('')}/> : keep === 'saved' ? null : <Field autoFocus value={keep} onChange={setKeep} placeholder="Name, for example Savings" maxLength={24} autoCapitalize="sentences" onSubmitEditing={store} right={<Chip title="Save" disabled={!keep.trim()} onPress={store}/>}/> : null}{result.id && <Button title="See it on the network" icon="out" onPress={() => void Linking.openURL(info.tx(result.id!))}/>}</Animated.View>}
      <Button key="go" kind="main" title={before ? `Send ${nice(p.amount, coin.decimals)} ${coin.symbol}` : done ? 'Done' : 'Sending…'} busy={step === 'sending'} {...(done ? { done: 'Sent' } : {})} disabled={before && (risk || !!fake) && !sure} onPress={() => { if (before) void go(); else onClose(); }}/></>}>
      <Page><View style={{ alignItems: 'center', gap: 6, paddingVertical: 8 }}><CoinIcon coin={coin} net={net} size={54}/><Txt size={33} weight="wide" center adjustsFontSizeToFit lines={1} digits style={{ marginTop: 6 }}>{`${nice(p.amount, coin.decimals)} ${coin.symbol}`}</Txt>{value !== null && <Txt tone="muted" digits>{dollars(value)}</Txt>}{/* Its place is kept, so nothing moves when it comes. */}<View style={{ minHeight: 21 }}>{done && <Paid/>}</View></View>
        <Block style={{ padding: 16, gap: 10 }}><Txt size={14} tone="muted" center>{name ? `To ${name}` : own ? 'To yourself' : 'To this address'}</Txt><AddressText address={p.to} size={17}/></Block>
        {!before ? null : fake ? <Notice tone="down">{`Careful: this address looks like ${list.find(s => s.address === fake)?.name ?? short(fake)}, but it is a different one. Thieves do this on purpose. Get the address again from the person you want to pay.`}</Notice>
          : !met && f.warn === 'program' ? <Notice tone="warn">This address is a program, not an ordinary wallet. Only go on if you know it.</Notice> : !met && f.warn === 'new' ? <Notice tone="warn">This address has never been used on this network. That is normal for a new wallet, but check every part of it.</Notice> : null}
        {done && net === 'bitcoin' && <Notice>Bitcoin needs about ten minutes to confirm it.</Notice>}{f.arrives < p.amount && <Notice tone="warn">{`${coin.symbol} keeps a part of every payment. ${nice(f.arrives, coin.decimals)} ${coin.symbol} will arrive.`}</Notice>}
        <Block><Fact name="Network"><View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><NetIcon net={net}/><Txt size={14} weight="semi">{info.name}</Txt></View></Fact><Fact name="Network fee">{feeUsd !== null ? `${feeText} (${dollars(feeUsd)})` : feeText}</Fact>{f.opening && <Fact name="Included">{`Opens their ${coin.symbol} account`}</Fact>}<Fact name="Our fee" last tone="up">None</Fact></Block></Page></Sheet>;
  }
  if (step === 'amount' && to) return <Sheet title={`Send ${coin.symbol}`} onBack={() => { setProblem(null); setStep('to'); }} onClose={onClose} fixed={<Button kind="main" title={over ? `Not enough ${coin.symbol}` : 'Continue'} busy={busy} disabled={!amount || over} onPress={() => void review()}/>}>
    <View style={{ flex: 1, justifyContent: 'space-between', paddingHorizontal: 18 }}><View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 7 }}><Txt size={52} weight="wide" center lines={1} adjustsFontSizeToFit digits accessibilityLabel={`${typed || '0'} ${coin.symbol}`} tone={over ? 'down' : typed ? 'ink' : 'muted'}>{typed || '0'}</Txt><Txt size={16} tone="muted" digits>{value !== null ? dollars(value) : coin.symbol}</Txt>{asked && <Txt size={14} tone="quiet">{`To ${name ?? short(to)}`}</Txt>}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 }}><Txt size={14} tone="quiet" digits>{`You have ${nice(held, coin.decimals)} ${coin.symbol}`}</Txt><Chip title="All of it" disabled={busy} onPress={() => void everything()}/></View>{problem && <View style={{ marginTop: 12, width: '100%' }}><Notice tone="down">{problem}</Notice></View>}</View><Keys dot onKey={press}/></View></Sheet>;
  return <Sheet title={`Send ${coin.symbol}`} onClose={onClose} {...(onOther ? { onBack: onOther } : {})} fixed={<Button kind="main" title="Continue" disabled={!to} onPress={() => setStep('amount')}/>}>
    <Page><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><NetIcon net={net} size={20}/><Txt size={15} tone="quiet" style={{ flex: 1 }}>{`Who gets it? They need an address on ${info.name}.`}</Txt></View><Field value={text} onChange={put} placeholder={net === 'bitcoin' ? 'Bitcoin address, often starts with bc1' : net === 'solana' ? 'Solana address' : 'Address, starts with 0x'} multiline maxLength={700} right={<View style={{ flexDirection: 'row', gap: 6 }}>{text ? <Flat icon="close" label="Clear" onPress={() => setText('')}/> : <><Chip title="Paste" onPress={() => { void Clipboard.getStringAsync().then(put); }}/><Flat icon="scan" label="Scan a QR code" onPress={() => setScan(true)}/></>}</View>}/>
      {read?.problem && <Notice tone="down">{read.problem}</Notice>}{to && <Block style={{ padding: 16, gap: 9 }}><Txt size={14} tone="muted" center>{name ?? (own ? 'This is your own address' : 'Compare it with the person you pay')}</Txt><AddressText address={to}/></Block>}
      {!text && list.length > 0 && <><Txt size={14} weight="semi" tone="muted">Saved</Txt><Block>{list.map((s, i) => <Row key={s.chain + s.address} icon="people" title={s.name} sub={short(s.address)} last={i === list.length - 1} onPress={() => { setText(s.address); setStep('amount'); }}/>)}</Block></>}</Page></Sheet>;
}
