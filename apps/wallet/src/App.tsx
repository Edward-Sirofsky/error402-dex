// The frame around everything: the light behind it, the page, the sheets above, and the lock in front of all.
import { useFonts } from 'expo-font';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { AppState, BackHandler, Linking, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import type { ChainId, Coin } from '../../../packages/markets/src/types';
import { log, settleOpen } from './state/log';
import { loadLive } from './net/switch';
import { forgetMoney, refreshAll } from './state/money';
import { forgetNfts } from './state/nfts';
import { link } from './state/linked';
import { session, start } from './state/session';
import { useSpent } from './state/spent';
import type { Net } from './net/networks';
import type { Nft } from './net/nfts';
import { readCode } from './net/request';
import { SITES } from './net/site';
import { store } from './state/store';
import { Activity } from './screens/Activity';
import { Approve } from './screens/Approve';
import { Asked } from './screens/Asked';
import { Backup } from './screens/Backup';
import { Create, Lock, Restore, Welcome } from './screens/Enter';
import { Home } from './screens/Home';
import { Looks } from './screens/Looks';
import { GiveNft } from './screens/Nfts';
import { Receive } from './screens/Receive';
import { Linked, Scanned } from './screens/Scanned';
import { Send, type Start } from './screens/Send';
import { Settings } from './screens/Settings';
import { Site, type Place } from './screens/Site';
import { Swap } from './screens/Swap';
import { Ball, Icon, Mark, Name, type IconName } from './ui/icons';
import { gloss, Round, Sheets, Touch, Txt, useSheetOpen } from './ui/kit';
import { Behind, Glass, LightProvider } from './ui/light';
import { useColours } from './ui/theme';

void SplashScreen.preventAutoHideAsync().catch(() => {});
type Tab = 'home' | 'swap' | Place;
const TABS: { id: Tab; title: string; icon: IconName }[] = [{ id: 'home', title: 'Wallet', icon: 'wallet' }, { id: 'swap', title: 'Swap', icon: 'swap' }, { id: 'packs', title: 'Packs', icon: 'packs' }, { id: 'agents', title: 'Agents', icon: 'agents' }];
type Over = { name: 'send'; start?: Start } | { name: 'give'; nft: Nft } | { name: 'receive'; net?: Net } | { name: 'scan'; code?: string } | { name: 'settings' } | { name: 'activity' } | { name: 'looks' } | { name: 'link' } | { name: 'words'; first?: boolean } | null;

function Nav({ tab, onTab }: { tab: Tab; onTab: (tab: Tab) => void }) {
  const c = useColours(), pad = useSafeAreaInsets(), at = useSharedValue(TABS.findIndex(t => t.id === tab)), [width, setWidth] = useState(0); useEffect(() => { at.value = withTiming(TABS.findIndex(t => t.id === tab), { duration: 260 }); }, [tab, at]);
  const pill = useAnimatedStyle(() => ({ transform: [{ translateX: at.value * width / TABS.length }] }));
  return <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(140)} style={{ position: 'absolute', left: 22, right: 22, bottom: pad.bottom + 12 }}><View><Glass kind="bar" round={34} style={{ height: 68, padding: 6 }}><View style={{ flex: 1, flexDirection: 'row' }} onLayout={e => setWidth(e.nativeEvent.layout.width)}>
    {width > 0 && <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, width: width / TABS.length, borderRadius: 28 }, gloss(c, true), pill]}/>}
    {TABS.map(t => <Touch key={t.id} role="tab" selected={t.id === tab} label={t.title} onPress={() => onTab(t.id)} style={{ flex: 1 }}><View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 }}><Icon name={t.icon} size={21} color={t.id === tab ? c.ink : c.muted}/><Txt size={12} weight="semi" tone={t.id === tab ? 'ink' : 'muted'} maxFontSizeMultiplier={1.1}>{t.title}</Txt></View></Touch>)}</View></Glass></View></Animated.View>;
}
/** A link that opened the app. It waits here until the wallet is open, also when it arrives while the app is locked. */
const arrived = store<{ url: string | null }>({ url: null });
/** The link the app was started with counts once. */
let used: string | null = null;
const Dot = ({ color }: { color: string }) => <View style={{ position: 'absolute', right: 9, top: 9, width: 8, height: 8, borderRadius: 4, backgroundColor: color }}/>;
function Open({ onPose }: { onPose: (pose: Tab) => void }) {
  const c = useColours(), pad = useSafeAreaInsets(), { look, fresh } = session.use(), { list } = log.use(), waiting = list.some(e => e.state === 'waiting'), { at } = link.state.use(), { fresh: earned } = useSpent(), [place, setPlace] = useState<Place | null>(null), [path, setPath] = useState<{ path: string; n: number } | null>(null), [full, setFull] = useState(false), [tab, setTab] = useState<Tab>('home'), [over, setOver] = useState<Over>(() => fresh ? { name: 'words', first: true } : null), [seed, setSeed] = useState<{ chain: ChainId; coin: Coin; n: number } | null>(null), [typing, setTyping] = useState(false);
  const go = (t: Tab) => { if (t !== 'swap') setSeed(null); if (t === 'packs' || t === 'agents') setPlace(t); else setFull(false); setTab(t); }, site = tab === 'packs' || tab === 'agents';
  useEffect(() => { onPose(tab); }, [tab]);
  // A gift, or a connection code when the website is open in this phone's own browser. A new owner still sees their words first.
  const { url } = arrived.use();
  useEffect(() => {
    if (!url) return; arrived.set({ url: null }); if (/^error402wallet:\/\/connect/i.test(url)) { setOver({ name: 'scan', code: url }); return; }
    const code = readCode(url.split(/[?#]/)[0]!, SITES); if (code.kind !== 'site') return; setPath({ path: code.path, n: Date.now() }); go('packs'); setOver(o => o?.name === 'words' ? o : null);
  }, [url]);
  useEffect(() => { void loadLive(); void refreshAll(); void settleOpen(); const t = setInterval(() => { if (AppState.currentState === 'active') void refreshAll(); }, 45_000), s = AppState.addEventListener('change', x => { if (x === 'active') void refreshAll(); }); return () => { clearInterval(t); s.remove(); }; }, []);
  useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { if (tab === 'home' || full) return false; go('home'); return true; }); return () => s.remove(); }, [tab, full]);
  const close = () => { setOver(null); session.set({ fresh: false }); };
  return <Animated.View entering={FadeIn.duration(260)} style={{ flex: 1 }}>
    {!full && <View style={{ paddingTop: pad.top + 8, paddingBottom: 10, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 8 }}><View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}><Name height={23} ink={c.ink} dark={c.dark}/></View>
      {at === 'on' && <Round label="Connected to our website" onPress={() => setOver({ name: 'link' })}><Icon name="link" size={20} color={c.ink}/><Dot color={c.up}/></Round>}<Round label={waiting ? 'Activity, something is on its way' : 'Activity'} onPress={() => setOver({ name: 'activity' })}><Icon name="clock" size={20} color={c.ink}/>{waiting && <Dot color="#f3b14e"/>}</Round>
      <Round label="Change the look" onPress={() => setOver({ name: 'looks' })}><Ball look={look} size={24}/>{earned && <Dot color="#f0913f"/>}</Round><Round icon="gear" label="Settings" onPress={() => setOver({ name: 'settings' })}/></View>}
    <View style={{ flex: 1 }}>{tab === 'home' ? <Home onGive={nft => setOver({ name: 'give', nft })} onScan={() => setOver({ name: 'scan' })} onSend={h => setOver({ name: 'send', ...(h ? { start: { net: h.chain, coin: h.coin } } : {}) })} onReceive={net => setOver({ name: 'receive', ...(net ? { net } : {}) })} onSwap={(chain, coin) => { setSeed(chain && coin ? { chain, coin, n: Date.now() } : null); setTab('swap'); }} onWords={() => setOver({ name: 'words' })}/>
      : tab === 'swap' ? <Swap key={seed?.n ?? 0} onTyping={setTyping} {...(seed ? { start: seed } : {})}/> : null}
      {place && <Site show={site} place={place} path={path} onFull={setFull} onCode={code => setOver({ name: 'scan', code })}/>}</View>
    {!typing && !full && <Nav tab={tab} onTab={go}/>}
    {over?.name === 'send' && <Send onClose={close} {...(over.start ? { start: over.start } : {})}/>}{over?.name === 'give' && <GiveNft nft={over.nft} onClose={close}/>}{over?.name === 'scan' && <Scanned key={over.code ?? 'camera'} onClose={close} {...(over.code ? { first: over.code } : {})} onSend={start => setOver({ name: 'send', start })} onSite={p => { close(); setPath({ path: p, n: Date.now() }); go('packs'); }}/>}
    {over?.name === 'activity' && <Activity onClose={close}/>}{over?.name === 'looks' && <Looks onClose={close}/>}{over?.name === 'link' && <Linked onClose={close} onScan={() => setOver({ name: 'scan' })}/>}{over?.name === 'receive' && <Receive onClose={close} {...(over.net ? { start: over.net } : {})}/>}
    {over?.name === 'settings' && <Settings onClose={close} onWords={() => setOver({ name: 'words' })} onLook={() => setOver({ name: 'looks' })} onLink={() => setOver({ name: 'link' })}/>}{over?.name === 'words' && <Backup onClose={close} {...(over.first ? { first: true } : {})}/>}
    <Asked/>
  </Animated.View>;
}
function Shell() {
  const c = useColours(), sheet = useSheetOpen(), s = session.use(), [way, setWay] = useState<'welcome' | 'new' | 'old'>('welcome'), [tab, setTab] = useState<Tab>('home');
  useEffect(() => { void start(); }, []);
  useEffect(() => { void Linking.getInitialURL().then(url => { if (url && url !== used) { used = url; arrived.set({ url }); } }, () => {}); const s = Linking.addEventListener('url', e => arrived.set({ url: e.url })); return () => s.remove(); }, []);
  useEffect(() => { void SystemUI.setBackgroundColorAsync(c.bg).catch(() => {}); }, [c.bg]);
  useEffect(() => { if (s.phase !== 'loading' || s.broken) void SplashScreen.hideAsync().catch(() => {}); if (s.phase === 'locked') { forgetMoney(); forgetNfts(); } if (s.phase === 'welcome') forgetNfts(true); if (s.phase !== 'welcome') setWay('welcome'); }, [s.phase, s.broken]);
  const pose = s.phase === 'open' ? tab : s.phase === 'locked' ? 'lock' : 'welcome';
  return <View style={{ flex: 1, backgroundColor: c.bg }}><StatusBar style={c.dark ? 'light' : 'dark'}/><LightProvider pose={pose === 'packs' || pose === 'agents' ? 'site' : pose} still={s.covered}>
    {/* Somebody who has the screen read out loud should not end up on the page behind an open sheet. */}
    <Behind aria-hidden={sheet} importantForAccessibility={sheet ? 'no-hide-descendants' : 'auto'}>{s.broken ? <View style={{ flex: 1, justifyContent: 'center', padding: 28, gap: 12 }}><Txt size={26} weight="wide">Your wallet did not open</Txt><Txt tone="quiet">{s.broken}</Txt><Txt tone="quiet">Close the app and open it again. Your coins are safe as long as you have your recovery words.</Txt></View>
      : s.phase === 'welcome' ? way === 'new' ? <Create onBack={() => setWay('welcome')}/> : way === 'old' ? <Restore onBack={() => setWay('welcome')}/> : <Welcome onNew={() => setWay('new')} onOld={() => setWay('old')}/> : s.phase === 'locked' ? <Lock/> : s.phase === 'open' ? <Open onPose={setTab}/> : null}</Behind>
    {s.ask && <Approve key={s.ask.why} ask={s.ask}/>}<Sheets/>
    {s.covered && s.phase !== 'welcome' && !s.ask && <Animated.View exiting={FadeOut.duration(160)} style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center' }]}><Mark size={96} dark={c.dark}/></Animated.View>}
  </LightProvider></View>;
}
export default function App() {
  const [ready, failed] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold, 'Anybody-Wide': require('../assets/fonts/Anybody-Wide.ttf'), 'Anybody-ExtraWide': require('../assets/fonts/Anybody-ExtraWide.ttf') });
  return ready || failed ? <SafeAreaProvider><Shell/></SafeAreaProvider> : null;
}
