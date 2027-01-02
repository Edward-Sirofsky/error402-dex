// NFTs, such as the cards from packs: a wall of pictures, one of them up close, and giving one away. Everything written on an
// NFT comes from a stranger, so it is only ever shown as plain text.
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Linking, StyleSheet, useWindowDimensions, View, type DimensionValue, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { worth } from '../../../../packages/wallet-check/src/live/engines';
import { short } from '../net/address';
import { dollars, nice } from '../net/amount';
import { INFO, type Net } from '../net/networks';
import { many, NFT_NETS, nftPage, pictures, type Nft } from '../net/nfts';
import { give, prepareGive, type GiveReady } from '../state/give';
import { money } from '../state/money';
import { choose, isHidden, lookNfts, nfts, refreshNfts, shelves } from '../state/nfts';
import { useReceiver } from '../state/receiver';
import { Icon, NetIcon } from '../ui/icons';
import { Block, Button, buzz, Chip, Fact, gloss, Notice, Page, Row, Sheet, Touch, Txt } from '../ui/kit';
import { Glass } from '../ui/light';
import { useColours, type Colours } from '../ui/theme';
import { Outcome } from './Outcome';
import { AddressText } from './Receive';
import { Careful, Compared, Remember, Who } from './Receiver';
import { Scan } from './Scan';

/** Glass that is dark or white enough for small text to stay readable over the light behind the app. */
const card = (c: Colours): ViewStyle => ({ ...gloss(c), backgroundColor: c.ember ? 'rgba(18,10,6,.86)' : c.dark ? 'rgba(10,14,23,.86)' : 'rgba(255,255,255,.88)' });
/** Its picture, or its first letter where there is none. `quiet`: nothing is loaded for it. */
/** The size on the shelf. Up close it stands in until the large picture is there, because it is already on the phone. */
const SMALL = 420;
export function Art({ nft, size, big, quiet, round = 17 }: { nft: Nft; size: number; big?: boolean; quiet?: boolean; round?: number }) { const list = useMemo(() => quiet ? [] : pictures(nft.art, size, false), [nft, size, quiet]), soon = useMemo(() => big && !quiet ? pictures(nft.art, SMALL, false)[0] : undefined, [nft, big, quiet]); return <Shown key={list.join(' ')} list={list} soon={soon} name={nft.name} big={!!big} quiet={!!quiet} round={round}/>; }
// A new list starts over. The same one never does, so a picture that is there stays when the wallet looks again.
function Shown({ list, soon, name, big, quiet, round }: { list: string[]; soon: string | undefined; name: string; big: boolean; quiet: boolean; round: number }) {
  const c = useColours(), [at, setAt] = useState(0), [shape, setShape] = useState(0), shown = useSharedValue(0), src = list[at];
  const come = useAnimatedStyle(() => ({ opacity: shown.value })), go = useAnimatedStyle(() => ({ opacity: 1 - shown.value })), form = (w: number, h: number) => { if (w && h) setShape(Math.max(.4, Math.min(2.2, w / h))); }, free = big && shape > 0, letter = [...name][0]?.toUpperCase() ?? '?', glow = { boxShadow: `inset 0 -38px 46px -30px ${c.dark ? c.on : 'rgba(70,150,238,.6)'}` };
  return <View style={[{ borderRadius: round, overflow: 'hidden', backgroundColor: c.dark ? 'rgba(3,6,13,.62)' : 'rgba(214,230,248,.75)', alignItems: 'center', justifyContent: 'center' }, !src && glow, free ? { alignSelf: 'center', height: 340, aspectRatio: shape, maxWidth: '100%', backgroundColor: 'transparent' } : big ? { alignSelf: 'center', height: src ? 340 : 200, aspectRatio: 1, maxWidth: '100%' } : { width: '100%', aspectRatio: 1 }]}>
    {src ? <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: round, alignItems: 'center', justifyContent: 'center' }, glow, go]}><Icon name="packs" size={big ? 46 : 28} color={c.muted} weight={1.4}/></Animated.View> : null}
    {src && soon && soon !== src ? <Animated.View style={[StyleSheet.absoluteFill, go]}><Image source={{ uri: soon }} style={StyleSheet.absoluteFill} resizeMode="contain" fadeDuration={0} onLoad={() => { if (!shape) Image.getSize(soon, form, () => {}); }}/></Animated.View> : null}
    {src ? <Animated.View style={[StyleSheet.absoluteFill, come]}>{!big && <Image source={{ uri: src }} style={[StyleSheet.absoluteFill, { opacity: .6, transform: [{ scale: 1.25 }] }]} resizeMode="cover" blurRadius={22} fadeDuration={0}/>}<Image source={{ uri: src }} accessibilityLabel={name} style={StyleSheet.absoluteFill} resizeMode="contain" fadeDuration={0} onLoad={e => { const s = e.nativeEvent.source as { width?: number; height?: number } | undefined; if (s?.width && s.height) form(s.width, s.height); else if (big) Image.getSize(src, form, () => {}); shown.value = withTiming(1, { duration: 260 }); }} onError={() => { shown.value = 0; setAt(n => n + 1); }}/></Animated.View>
      : quiet ? <Icon name="warn" size={big ? 54 : 30} color={c.muted} weight={1.4}/> : <Txt size={big ? 72 : 44} weight="wide" tone="quiet">{letter}</Txt>}</View>;
}
/** The number of columns follows the width, so an unfolded phone shows more of them. */
function useTile(): { wide: DimensionValue; gap: number } { const { width } = useWindowDimensions(), gap = 10, room = width - 36, n = Math.max(2, Math.floor((room + gap) / 196)); return { wide: Math.floor((room - gap * (n - 1)) / n), gap }; }
function Piece({ nft, onPress, quiet, wide }: { nft: Nft; onPress: () => void; quiet: boolean; wide: DimensionValue }) {
  const c = useColours();
  return <Touch onPress={onPress} label={`${nft.name}, on ${INFO[nft.net].name}`} style={{ width: wide }}><View style={[{ borderRadius: 22, padding: 5 }, card(c)]}><View><Art nft={nft} size={SMALL} quiet={quiet}/><View style={{ position: 'absolute', right: 7, bottom: 7 }}><NetIcon net={nft.net} size={22} ring={c.sheet}/></View>{nft.amount !== '1' && <View style={{ position: 'absolute', left: 7, top: 7, borderRadius: 11, paddingHorizontal: 8, paddingVertical: 2, backgroundColor: 'rgba(4,8,16,.78)' }}><Txt size={12.5} weight="semi" tone="onMain" digits>{`×${many(nft.amount)}`}</Txt></View>}</View>
    <View style={{ paddingHorizontal: 7, paddingTop: 7, paddingBottom: 6 }}><Txt size={14} weight="semi" lines={1}>{nft.name}</Txt><Txt size={12.5} tone="muted" lines={1}>{nft.group ?? INFO[nft.net].name}</Txt></View></View></Touch>;
}
const PART = 24;
function Wall({ list, onOpen, quiet = false }: { list: Nft[]; onOpen: (n: Nft) => void; quiet?: boolean }) { const { wide, gap } = useTile(), [most, setMost] = useState(PART); return <><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>{list.slice(0, most).map(n => <Piece key={n.key} nft={n} quiet={quiet} wide={wide} onPress={() => onOpen(n)}/>)}</View>{list.length > most && <Button small title={`Show more (${list.length - most})`} onPress={() => setMost(most + PART * 2)}/>}</>; }
/** Empty places that breathe while the first list is on its way. */
function Waiting() { const c = useColours(), { wide, gap } = useTile(), at = useSharedValue(.45), breathe = useAnimatedStyle(() => ({ opacity: at.value })); useEffect(() => { at.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true); }, [at]); return <Animated.View accessible accessibilityLabel="Looking for your NFTs" style={[{ flexDirection: 'row', flexWrap: 'wrap', gap }, breathe]}>{[0, 1, 2, 3].map(i => <View key={i} style={[{ width: wide, borderRadius: 22, padding: 5, paddingBottom: 52 }, card(c)]}><View style={{ borderRadius: 17, aspectRatio: 1, backgroundColor: c.press }}/></View>)}</Animated.View>; }

/** What the wallet's first page shows when NFTs are chosen. */
export function NftShelf({ onOpen, onHidden, onReceive }: { onOpen: (n: Nft) => void; onHidden: () => void; onReceive: (net: Net) => void }) {
  const c = useColours(), s = nfts.use(), { shown, hidden } = shelves(s), failed = NFT_NETS.filter(n => s[n].error), cut = NFT_NETS.filter(n => s[n].cut), waiting = NFT_NETS.some(n => !s[n].at && !s[n].error); useEffect(() => { void lookNfts(); }, []);
  return <>{shown.length > 0 ? <Wall list={shown} onOpen={onOpen}/> : waiting ? <Waiting/> : failed.length < NFT_NETS.length && <Glass kind="pane" round={26} style={{ padding: 22, gap: 11, alignItems: 'center' }}><Icon name="packs" size={42} color={c.accent} weight={1.3}/><Txt size={17} weight="semi">No NFTs yet</Txt><Txt tone="quiet" center>Cards and NFTs somebody sends to this wallet show up here.</Txt><View style={{ alignSelf: 'stretch', marginTop: 4 }}><Button small title="Receive" icon="receive" onPress={() => onReceive('solana')}/></View></Glass>}
    {failed.length > 0 && <Notice tone="warn"><View style={{ gap: 10 }}><Txt size={14}>{`Your NFTs on ${failed.map(n => INFO[n].name).join(' and ')} did not load.`}</Txt><View style={{ flexDirection: 'row' }}><Chip title="Try again" icon="refresh" onPress={() => { for (const n of failed) void refreshNfts(n); }}/></View></View></Notice>}
    {cut.length > 0 && <Txt size={13} tone="quiet" center>{`You have more on ${cut.map(n => INFO[n].name).join(' and ')} than fits here.`}</Txt>}
    {hidden.length > 0 && <Block><Row last icon="warn" title="Hidden" sub="Sent by people you don’t know" onPress={onHidden} right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Txt tone="muted" digits>{String(hidden.length)}</Txt><Icon name="next" size={17} color={c.muted}/></View>}/></Block>}</>;
}
export function HiddenNfts({ onOpen, onClose }: { onOpen: (n: Nft) => void; onClose: () => void }) {
  const { hidden } = shelves(nfts.use());
  return <Sheet title="Hidden" onClose={onClose}><Page><Notice tone="warn">Strangers send junk to thousands of wallets. Never open a website or scan a code that comes with it. Were you expecting something? Open it here and press Show it.</Notice>{hidden.length ? <Wall quiet list={hidden} onOpen={onOpen}/> : <View style={{ paddingVertical: 50 }}><Txt tone="muted" center>Nothing is hidden.</Txt></View>}</Page></Sheet>;
}
const FEW = 6;
/** One NFT up close. */
export function NftPage({ nft, onClose, onSend }: { nft: Nft; onClose: () => void; onSend: () => void }) {
  const c = useColours(), { choice } = nfts.use(), hidden = isHidden(nft, choice), [copied, setCopied] = useState(false), [all, setAll] = useState(false), { test } = INFO[nft.net], stuck = nft.kind === 'compressed', half = { flex: 1 } as const; useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1600); return () => clearTimeout(t); }, [copied]);
  return <Sheet title={nft.group ?? 'NFT'} onClose={onClose} fixed={<View style={{ flexDirection: 'row', gap: 9 }}><View style={half}><Button title={hidden ? 'Show it' : 'Hide'} onPress={() => { choose(nft, hidden); if (!hidden) onClose(); }}/></View>{!stuck && !hidden && <View style={half}><Button kind="main" icon="send" title="Send" onPress={onSend}/></View>}</View>}><Page>
    <Art nft={nft} size={900} big quiet={hidden} round={14}/><Block style={{ padding: 16, gap: 7 }}><Txt size={20} weight="wide">{nft.name}</Txt>{nft.amount !== '1' && <Txt tone="quiet" digits>{`You have ${many(nft.amount)}`}</Txt>}{!hidden && nft.about && <Txt size={14} tone="quiet">{nft.about}</Txt>}</Block>
    {hidden ? <Notice tone="warn">{nft.bait ? 'This looks like junk from a stranger, so its picture and text are not shown. Never open a website or scan a code that came with it.' : nft.stranger ? 'Somebody you don’t know sent this. Were you expecting it? Then show it. If not, leave it here.' : 'You hid this one.'}</Notice> : <>{nft.traits.length > 0 && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 9 }}>{nft.traits.slice(0, all ? 99 : FEW).map((t, i) => <View key={i} style={[{ flexBasis: '47%', flexGrow: 1, borderRadius: 16, paddingHorizontal: 13, paddingVertical: 10 }, card(c)]}><Txt size={12.5} tone="muted">{t.name}</Txt><Txt size={14} weight="semi">{t.value}</Txt></View>)}</View>}{!all && nft.traits.length > FEW && <Button small title={`All ${nft.traits.length} details`} onPress={() => setAll(true)}/>}</>}
    {stuck && !hidden && <Notice>This is a compressed NFT. The wallet can show it, but not send it yet.</Notice>}
    <Block><NetFact net={nft.net}/>{nft.id ? <Fact name="Number">{nft.id.length > 16 ? short(nft.id) : nft.id}</Fact> : null}<Touch scale={.985} label="Copy its address" onPress={() => { void Clipboard.setStringAsync(nft.contract).then(ok => setCopied(ok)); }}><Fact name={nft.id ? 'Contract' : 'Address'}><View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><Txt size={14} weight="semi" digits>{copied ? 'Copied' : short(nft.contract)}</Txt><Icon name={copied ? 'check' : 'copy'} size={16} color={copied ? c.up : c.muted}/></View></Fact></Touch><Touch scale={.985} role="link" label="See it on the network" onPress={() => void Linking.openURL(nftPage(nft))}><Fact last name={`See it on ${test ? 'the network' : INFO[nft.net].explorer}`}><Icon name="out" size={16} color={c.muted}/></Fact></Touch></Block></Page></Sheet>;
}
const NetFact = ({ net }: { net: Net }) => <Fact name="Network"><View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><NetIcon net={net}/><Txt size={14} weight="semi">{INFO[net].name}</Txt></View></Fact>;

/** Giving it away: who gets it, one honest page, and the owner's yes. */
export function GiveNft({ nft, onClose }: { nft: Nft; onClose: () => void }) {
  const { net } = nft, info = INFO[net], m = money.use(), [step, setStep] = useState<'to' | 'review' | 'sending' | 'done' | 'failed'>('to'), [text, setText] = useState(''), [scan, setScan] = useState(false), [ready, setReady] = useState<GiveReady | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), [sure, setSure] = useState(false), [result, setResult] = useState<{ id?: string; text?: string; sent?: boolean }>({}), alive = useRef(true), going = useRef(false), r = useReceiver(text, net, info.coin), { to, name, own, met, fake } = r;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const put = (t: string) => { setProblem(null); setText(t.trim().slice(0, 700)); };
  const review = async (address = to) => { if (!address || busy) return; setBusy(true); setProblem(null); try { const x = await prepareGive(nft, address); if (!alive.current) return; setSure(false); setReady(x); setStep('review'); } catch (error) { if (alive.current) setProblem((error as Error).message); } finally { if (alive.current) setBusy(false); } };
  const go = async () => {
    if (!ready || going.current) return; going.current = true;
    try { const id = await give(ready, name, () => { if (alive.current) setStep('sending'); }); buzz('good'); if (alive.current) { setResult({ id }); setStep('done'); } }
    catch (error) { const e = error as { message: string; kind?: string; sent?: boolean; id?: string }; if (!alive.current) return; if (e.kind === 'closed') { setStep('review'); return; } buzz('bad'); setResult({ text: e.message, sent: !!e.sent, ...(e.id ? { id: e.id } : {}) }); setStep('failed'); } finally { going.current = false; }
  };
  const see = (id: string) => void Linking.openURL(info.tx(id));
  if (scan) return <Scan title="Who gets it?" hint={`An address on ${info.name}`} onClose={() => setScan(false)} onText={t => { put(t); setScan(false); }}/>;
  if (step === 'failed') { const { id } = result, open = !!result.sent; return <Outcome title={open ? 'Not confirmed yet' : 'Not sent'} big={nft.name.length < 24 ? nft.name : 'Your NFT'} {...(result.text ? { text: result.text } : {})} onClose={onClose} {...(id ? { link: () => see(id) } : {})} {...(open ? {} : { again: () => { setProblem(null); setReady(null); setStep('to'); } })}/>; }
  if (step !== 'to' && ready) {
    const before = step === 'review', done = step === 'done', risk = !met && ready.warn !== null, ask = before && (risk || !!fake), native = m[net].list.find(h => h.coin.native)?.coin ?? null, usd = native?.price ? worth(native, ready.fee) : null, fee = `${ready.most ? 'at most ' : ''}${nice(ready.fee, info.coin.decimals, 4)} ${info.coin.symbol}`;
    return <Sheet title={before ? 'Check before you send' : done ? 'Sent' : 'Sending'} {...(before ? { onBack: () => { setStep('to'); setReady(null); } } : {})} onClose={onClose} fixed={<>{ask && <Compared on={sure} onPress={() => setSure(!sure)}/>}{step === 'sending' && <Notice>You can close this. It carries on.</Notice>}{done && <Animated.View entering={FadeIn.delay(500).duration(260)} style={{ gap: 11 }}><Remember r={r}/>{result.id && <Button title="See it on the network" icon="out" onPress={() => see(result.id!)}/>}</Animated.View>}
      <Button key="go" kind="main" title={before ? 'Send it' : done ? 'Done' : 'Sending…'} busy={step === 'sending'} {...(done ? { done: 'Sent' } : {})} disabled={ask && !sure} onPress={() => { if (before) void go(); else onClose(); }}/></>}>
      <Page><View style={{ alignItems: 'center', gap: 10, paddingVertical: 4 }}><View style={{ width: 138 }}><Art nft={nft} size={SMALL}/></View><Txt size={18} weight="wide" center lines={3}>{nft.name}</Txt>{nft.group && <Txt size={14} tone="muted" center lines={1}>{nft.group}</Txt>}</View>
        <Block style={{ padding: 16, gap: 10 }}><Txt size={14} tone="muted" center>{name ? `To ${name}` : own ? 'To yourself' : 'To this address'}</Txt><AddressText address={ready.to} size={17}/></Block>{before && <Careful r={r} warn={ready.warn}/>}
        <Block><NetFact net={net}/><Fact name="Network fee">{usd !== null ? `${fee} (${dollars(usd)})` : fee}</Fact>{ready.opening > 0n && <Fact name="Included">Makes room for it in their wallet</Fact>}<Fact name="Our fee" last tone="up">None</Fact></Block></Page></Sheet>;
  }
  return <Sheet title="Send it to" onClose={onClose} fixed={<Button kind="main" title="Continue" busy={busy} disabled={!to} onPress={() => void review()}/>}><Page><Who verb="send to" r={r} text={text} put={put} onScan={() => setScan(true)} onPick={address => { put(address); void review(address); }}/>{problem && <Notice tone="down">{problem}</Notice>}</Page></Sheet>;
}
