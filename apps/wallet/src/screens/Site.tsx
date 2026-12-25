// The Packs and Agents tabs: our own website in a frame that can show nothing else. It has no way to reach the wallet.
import * as Clipboard from 'expo-clipboard';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Linking, Share, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { dress, GO_BACK, readSaid, redress, route, turnTo } from '../net/skin';
import { SITE } from '../net/site';
import { session } from '../state/session';
import { useSpent } from '../state/spent';
import { feelPage } from '../ui/feel';
import { Mark } from '../ui/icons';
import { Button, Txt } from '../ui/kit';
import { useColours } from '../ui/theme';

export type Place = 'packs' | 'agents';
export type SiteProps = { show: boolean; place: Place; /** A gift or shared pull that was scanned. */ path: { path: string; n: number } | null; onFull: (full: boolean) => void; /** Our page wants to connect to this very wallet. */ onCode: (code: string) => void };
export function Site({ show, place, path, onFull, onCode }: SiteProps) {
  const c = useColours(), pad = useSafeAreaInsets(), { look, me } = session.use(), { open } = useSpent(), view = useRef<WebView<object>>(null), [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading'), [full, setFull] = useState(false), [key, setKey] = useState(0);
  const first = useMemo(() => dress({ site: SITE, look, bottom: pad.bottom + 104, top: pad.top, ember: open, wallets: me ? [me.evm, me.solana] : [], page: { bg: c.bg } }), [key, open, me?.evm, look]), url = SITE + (path?.path ?? '/');
  const fill = (on: boolean) => { setFull(on); onFull(on); };
  useEffect(() => { view.current?.injectJavaScript(redress(look, c.bg)); }, [look, c.bg]);
  // A gift opens the right page by itself.
  useEffect(() => { if (state === 'ready' && !path) view.current?.injectJavaScript(turnTo(place)); }, [place, state]); useEffect(() => { if (state === 'ready' && show && path) view.current?.injectJavaScript(turnTo(place)); }, [place]);
  useEffect(() => { if (!show || !full) return; const s = BackHandler.addEventListener('hardwareBackPress', () => { view.current?.injectJavaScript(GO_BACK); return true; }); return () => s.remove(); }, [show, full]);
  const again = () => { setState('loading'); fill(false); setKey(k => k + 1); };
  return <View style={{ flex: 1, display: show ? 'flex' : 'none', backgroundColor: c.bg }}>
    {state !== 'failed' && <WebView<object> key={`${key} ${path?.n ?? 0}`} ref={view} source={{ uri: url }} style={{ flex: 1, backgroundColor: c.bg }} injectedJavaScriptBeforeContentLoaded={first} injectedJavaScript={first}
      onMessage={e => { if (route(e.nativeEvent.url, SITE) !== 'here') return; const said = readSaid(e.nativeEvent.data); if (!said) return; if (said.do === 'ready') setState('ready'); else if (said.do === 'feel') { if (show) feelPage(said.kind); } else if (said.do === 'full') fill(said.on); else if (said.do === 'copy') void Clipboard.setStringAsync(said.text); else void Share.share({ message: said.text }).catch(() => {}); }}
      onShouldStartLoadWithRequest={r => { if (r.isTopFrame === false) return true; if (/^error402wallet:\/\/connect#/i.test(r.url)) { onCode(r.url); return false; } const to = route(r.url, SITE); if (to === 'browser') void Linking.openURL(r.url).catch(() => {}); return to === 'here'; }}
      onError={() => { fill(false); setState('failed'); }} onHttpError={e => { if (e.nativeEvent.statusCode >= 500 && e.nativeEvent.url.startsWith(url)) setState('failed'); }} onRenderProcessGone={again} onContentProcessDidTerminate={again}
      originWhitelist={['*']} domStorageEnabled javaScriptEnabled setSupportMultipleWindows={false} javaScriptCanOpenWindowsAutomatically={false} allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false} mixedContentMode="never" geolocationEnabled={false} thirdPartyCookiesEnabled={false} sharedCookiesEnabled={false} webviewDebuggingEnabled={false} mediaPlaybackRequiresUserAction={false} allowsInlineMediaPlayback allowsBackForwardNavigationGestures={false} allowsLinkPreview={false} overScrollMode="never" bounces={false} textZoom={100}/>}
    {state === 'loading' && <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 110, alignItems: 'center', justifyContent: 'center', gap: 14, backgroundColor: c.bg }}><Mark size={74} dark={c.dark}/><Txt tone="quiet">{place === 'packs' ? 'Getting the packs' : 'Getting your agents'}</Txt></View>}
    {state === 'failed' && <View style={{ flex: 1, justifyContent: 'center', padding: 28, paddingBottom: 140, gap: 14 }}><Txt size={22} weight="bold" center>No connection</Txt><Txt tone="quiet" center>Packs and agents need the internet. Your wallet works without this page.</Txt><Button title="Try again" icon="refresh" onPress={again}/></View>}</View>;
}
