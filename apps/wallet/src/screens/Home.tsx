// The wallet itself: what it is worth, what is in it, and the three things people do with it.
import { useEffect, useState } from 'react';
import { RefreshControl, View } from 'react-native';
import Animated, { Easing, FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SWAPS, INFO, NETS, type Net } from '../net/networks';
import type { ChainId, Coin } from '../../../../packages/markets/src/types';
import { holdings, money, refresh, refreshAll, total, type Holding } from '../state/money';
import { session } from '../state/session';
import { kept } from '../state/store';
import { lookForUpdate, openDownload, update } from '../state/update';
import { dollars } from '../net/amount';
import { Icon, NetIcon, type IconName } from '../ui/icons';
import { Button, gloss, Notice, Page, Row, Touch, Txt } from '../ui/kit';
import { Glass } from '../ui/light';
import { useColours } from '../ui/theme';
import type { Nft } from '../net/nfts';
import { lookNfts, nfts, shelves } from '../state/nfts';
import { CoinPage } from './Coin';
import { CoinLine } from './Coins';
import { HiddenNfts, NftPage, NftShelf } from './Nfts';

function Action({ icon, title, onPress }: { icon: IconName; title: string; onPress: () => void }) { const c = useColours(); return <Touch onPress={onPress} label={title} style={{ flex: 1 }}><Glass kind="button" round={22} style={{ height: 82, alignItems: 'center', justifyContent: 'center', gap: 7 }}><Icon name={icon} size={24} color={c.ink}/><Txt maxFontSizeMultiplier={1.1} size={14} weight="semi">{title}</Txt></Glass></Touch>; }
type Shelf = 'coins' | 'nfts';
/** Coins or NFTs. The app opens where its owner left it. */
function Switch({ on, onChange }: { on: Shelf; onChange: (on: Shelf) => void }) {
  const c = useColours(), at = useSharedValue(on === 'nfts' ? 1 : 0), [width, setWidth] = useState(0), pill = useAnimatedStyle(() => ({ transform: [{ translateX: at.value * width / 2 }] })); useEffect(() => { at.value = withTiming(on === 'nfts' ? 1 : 0, { duration: 240, easing: Easing.out(Easing.cubic) }); }, [on, at]);
  return <Glass kind="field" round={25} style={{ height: 50, padding: 5 }}><View style={{ flex: 1, flexDirection: 'row' }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>{width > 0 && <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, width: width / 2, borderRadius: 20 }, gloss(c, true), pill]}/>}
    {([['coins', 'Coins'], ['nfts', 'NFTs']] as const).map(([id, name]) => <Touch key={id} role="tab" selected={on === id} label={name} onPress={() => onChange(id)} style={{ flex: 1 }}><View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Txt size={15} weight="semi" tone={on === id ? 'ink' : 'muted'} maxFontSizeMultiplier={1.15}>{name}</Txt></View></Touch>)}</View></Glass>;
}
export function Home({ onSend, onGive, onReceive, onScan, onSwap, onWords }: { onGive: (n: Nft) => void; onScan: () => void; onSend: (h?: Holding) => void; onReceive: (net?: Net) => void; onSwap: (chain?: ChainId, coin?: Coin) => void; onWords: () => void }) {
  const c = useColours(), m = money.use(), { written } = session.use(), [hide, setHide] = useState(() => kept.read('hide', false)), [pulled, setPulled] = useState(false), [open, setOpen] = useState<Holding | null>(null), [shelf, setShelf] = useState<Shelf>(() => kept.read<Shelf>('shelf', 'coins', v => v === 'coins' || v === 'nfts')), [piece, setPiece] = useState<Nft | null>(null), [junk, setJunk] = useState(false), all = shelves(nfts.use());
  const list = holdings(m), sum = total(m), loaded = NETS.some(n => m[n].at), failed = NETS.filter(n => m[n].error), hidden = m.solana.hidden, [whole, part] = dollars(sum).split('.');
  const { newer } = update.use(); useEffect(() => { void lookForUpdate(); }, []);
  const turn = () => { kept.write('hide', !hide); setHide(!hide); };
  // The coin on the sheet follows the wallet, so it never shows an old amount.
  const now = open && (list.find(h => h.chain === open.chain && h.coin.id === open.coin.id) ?? open);
  return <><Page bottom={108} refresh={<RefreshControl refreshing={pulled} tintColor={c.ink} colors={[c.on]} onRefresh={() => { setPulled(true); void Promise.all([refreshAll(), ...(shelf === 'nfts' ? [lookNfts(0)] : [])]).finally(() => setPulled(false)); }}/> as never}>
    <Touch onPress={turn} label={hide ? 'Show your balance' : `Your balance is ${dollars(sum)}. Press to hide it`} scale={.99}><View style={{ paddingTop: 16, paddingBottom: 8, gap: 5 }}><Txt size={14.5} weight="medium" tone="quiet">Your balance</Txt>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}><Txt size={50} weight="extra" lines={1} adjustsFontSizeToFit digits style={{ letterSpacing: -1.2 }}>{!loaded ? '$…' : hide ? '$••••' : whole!}</Txt>{loaded && !hide && part && <Txt size={26} weight="wide" tone="quiet" digits style={{ paddingBottom: 5 }}>{`.${part}`}</Txt>}</View></View></Touch>
    <View style={{ flexDirection: 'row', gap: 9 }}><Action icon="send" title="Send" onPress={() => onSend()}/><Action icon="receive" title="Receive" onPress={() => onReceive()}/><Action icon="scan" title="Scan" onPress={onScan}/><Action icon="swap" title="Swap" onPress={() => onSwap()}/></View>
    {newer && <Touch onPress={openDownload} label={`Get version ${newer.version}`}><Glass kind="chosen" round={22} style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 13 }}><Icon name="receive" size={25} color={c.ink}/><View style={{ flex: 1 }}><Txt weight="semi">{`Version ${newer.version} is ready`}</Txt><Txt size={13.5} tone="quiet">Get it from our website. Your wallet stays as it is.</Txt></View><Icon name="next" size={17} color={c.ink}/></Glass></Touch>}
    {!written && <Touch onPress={onWords} label="Write down your recovery words"><Glass kind="chosen" round={22} style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 13 }}><Icon name="words" size={25} color={c.warn}/><View style={{ flex: 1 }}><Txt weight="semi">Write down your recovery words</Txt><Txt size={13.5} tone="quiet">Without them, a lost phone means lost coins.</Txt></View><Icon name="next" size={17} color={c.ink}/></Glass></Touch>}
    <Switch on={shelf} onChange={s => { kept.write('shelf', s); setShelf(s); }}/>
    {shelf === 'nfts' ? <NftShelf onOpen={setPiece} onHidden={() => setJunk(true)} onReceive={onReceive}/> : <>
    {failed.length > 0 && loaded && <Notice tone="warn">{`${failed.map(n => INFO[n].name).join(' and ')} did not answer. Those balances may be missing or old.`}</Notice>}
    {list.length ? <Animated.View entering={FadeInDown.duration(350)}><Glass kind="pane" round={26} style={{ paddingVertical: 5 }}>{list.map((h, i) => <CoinLine key={h.chain + h.coin.id} holding={h} hide={hide} last={i === list.length - 1} onPress={() => setOpen(h)}/>)}</Glass></Animated.View>
      : failed.length === NETS.length ? <Glass kind="pane" round={26} style={{ padding: 20, gap: 13 }}><Txt weight="semi">No connection</Txt><Txt tone="quiet">Your coins are safe. They are on the networks, not on this phone.</Txt><Button small title="Try again" icon="refresh" onPress={() => void refreshAll()}/></Glass>
      : loaded && NETS.every(n => m[n].at || m[n].error) ? <Animated.View entering={FadeInDown.duration(350)}><Glass kind="pane" round={26} style={{ paddingVertical: 5 }}>{NETS.map((n, i) => <Row key={n} lead={<NetIcon net={n} size={40}/>} title={INFO[n].name} sub={INFO[n].coin.symbol} last={i === NETS.length - 1} onPress={() => onReceive(n)} right={<Txt weight="semi" tone="muted" digits>{hide ? '••••' : '0'}</Txt>}/>)}</Glass></Animated.View> : <Glass kind="pane" round={26} style={{ height: 150, alignItems: 'center', justifyContent: 'center' }}><Txt tone="quiet">Looking for your coins</Txt></Glass>}
    {hidden > 0 && <Txt size={13} tone="quiet" center>{`${hidden} unknown ${hidden === 1 ? 'coin is' : 'coins are'} hidden, because strangers send fake coins to many wallets.`}</Txt>}</>}
  </Page>
  {junk && <HiddenNfts onClose={() => setJunk(false)} onOpen={setPiece}/>}{piece && <NftPage key={piece.key} nft={[...all.shown, ...all.hidden].find(n => n.key === piece.key) ?? piece} onClose={() => setPiece(null)} onSend={() => { setPiece(null); setJunk(false); onGive(piece); }}/>}
  {now && <CoinPage net={now.chain} coin={now.coin} amount={now.amount} onClose={() => setOpen(null)} actions={<View style={{ flexDirection: 'row', gap: 9 }}><View style={{ flex: 1 }}><Button title="Send" onPress={() => { setOpen(null); onSend(now); }}/></View><View style={{ flex: 1 }}><Button title="Receive" onPress={() => { setOpen(null); onReceive(now.chain); }}/></View>{(SWAPS as Net[]).includes(now.chain) && <View style={{ flex: 1 }}><Button kind="main" title="Swap" onPress={() => { setOpen(null); onSwap(now.chain as ChainId, now.coin); }}/></View>}</View>}/>}</>;
}
export { refresh };
