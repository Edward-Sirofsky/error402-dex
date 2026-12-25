// One coin: its price, how the price moved, and what is in the wallet. The history comes from the same place as on the website.
import { Canvas, Circle, Group, Line as Stroke, LinearGradient, BlurMask, Path, Skia, vec } from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { AVALANCHE_COINS } from '../../../../packages/markets/src/kyber';
import { CHARTS_API, history, type Candle, type History, type Period } from '../../../../packages/markets/src/charts';
import type { ChainId, Coin } from '../../../../packages/markets/src/types';
import { worth } from '../../../../packages/wallet-check/src/live/engines';
import { short } from '../net/address';
import { smooth } from '../net/curve';
import { dollars, nice, price } from '../net/amount';
import { INFO, isEvm, type Net } from '../net/networks';
import { SITE } from '../net/site';
import { money } from '../state/money';
import { Block, Chip, CoinIcon, Fact, Notice, Page, Sheet, Txt } from '../ui/kit';
import { Glass } from '../ui/light';
import { useColours } from '../ui/theme';

/** How far back to look, with the candles that fit: enough points for a fine line, and no more. */
const SPANS = { '1D': ['15m', 96], '1W': ['1h', 168], '1M': ['4h', 180], '6M': ['1D', 180] } as const satisfies Record<string, readonly [Period, number]>;
type Span = keyof typeof SPANS;
/** Bitcoin and Ether trade everywhere, so their history is read from the busy pools on Avalanche. */
export function charted(net: Net, coin: Coin): { chain: ChainId; id: string } | null {
  const same = (symbol: string) => { const c = AVALANCHE_COINS.find(x => x.symbol === symbol); return c ? { chain: 'avalanche' as const, id: c.id } : null; };
  if (net === 'avalanche') return coin.native ? same('WAVAX') : { chain: net, id: coin.id }; if (net === 'solana') return { chain: net, id: coin.id };
  return !coin.native ? null : net === 'bitcoin' ? same('BTC.b') : net === 'ethereum' ? same('WETH.e') : null;
}
const saved = new Map<string, { at: number; value: History }>();
async function load(chain: ChainId, coin: string, period: Period): Promise<History> {
  const key = `${chain}|${coin}|${period}`, had = saved.get(key); if (had && Date.now() - had.at < 45_000) return had.value; let value: History | null = null;
  // Our own server keeps every chart for a while, so many phones do not each have to ask for it.
  try { const r = await fetch(`${SITE}${CHARTS_API}?${new URLSearchParams({ chain, coin, period })}`, { signal: AbortSignal.timeout(9000) }); if (r.ok && /json/.test(r.headers.get('content-type') ?? '')) { const body = await r.json() as History; if (Array.isArray(body.candles) && body.candles.length) value = body; } } catch { /* asked directly below */ }
  value ??= await history(chain, coin, period); saved.set(key, { at: Date.now(), value }); return value;
}
const HIGH = 196, TOP = 18, FOOT = 26;
function Curve({ candles, onPoint }: { candles: Candle[]; onPoint: (c: Candle | null) => void }) {
  const c = useColours(), [wide, setWide] = useState(0), [at, setAt] = useState<number | null>(null);
  const drawn = useMemo(() => {
    if (!wide) return null; const low = Math.min(...candles.map(k => k.close)), high = Math.max(...candles.map(k => k.close)), span = high - low || high || 1, points = candles.map((k, i) => ({ x: 4 + i / Math.max(1, candles.length - 1) * (wide - 14), y: TOP + (1 - (k.close - low) / span) * (HIGH - TOP - FOOT) })), d = smooth(points), last = points.at(-1)!;
    const line = Skia.Path.MakeFromSVGString(d), area = Skia.Path.MakeFromSVGString(`${d}L${last.x} ${HIGH}L4 ${HIGH}Z`); return line && area ? { points, line, area, last } : null;
  }, [candles, wide]);
  const point = (x: number) => { if (!drawn) return; const i = Math.max(0, Math.min(candles.length - 1, Math.round((x - 4) / (wide - 14) * (candles.length - 1)))); if (i === at) return; setAt(i); onPoint(candles[i]!); }, leave = () => { setAt(null); onPoint(null); };
  // The line runs from cold to hot, like the logo and the light behind the app.
  const glow = c.ember ? ['#7c2a0a', '#ea7a2a', '#ffd9ae'] : c.dark ? ['#1c5aa6', '#5ea6ea', '#ffd08a'] : ['#0a56c4', '#1f86f2', '#dc8a12'], spot = at === null ? drawn?.last : drawn?.points[at];
  return <View style={{ height: HIGH }} onLayout={e => setWide(e.nativeEvent.layout.width)} accessible accessibilityLabel="Price chart" onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true} onResponderTerminationRequest={() => false} onResponderGrant={e => { point(e.nativeEvent.locationX); }} onResponderMove={e => point(e.nativeEvent.locationX)} onResponderRelease={leave} onResponderTerminate={leave}>
    {drawn && <View pointerEvents="none"><Canvas style={{ width: wide, height: HIGH }}>
      <Path path={drawn.area} opacity={c.dark ? .34 : .26}><LinearGradient start={vec(0, TOP)} end={vec(0, HIGH)} colors={[glow[1]!, `${glow[0]!}00`]}/></Path>
      <Group opacity={c.dark ? .85 : .4}><Path path={drawn.line} style="stroke" strokeWidth={c.dark ? 6 : 5} strokeJoin="round" strokeCap="round"><LinearGradient start={vec(0, 0)} end={vec(wide, 0)} colors={glow}/><BlurMask blur={c.dark ? 9 : 7} style="normal"/></Path></Group>
      <Path path={drawn.line} style="stroke" strokeWidth={2.4} strokeJoin="round" strokeCap="round"><LinearGradient start={vec(0, 0)} end={vec(wide, 0)} colors={c.dark ? [glow[0]!, '#8fc6f8', '#ffe2b4'].map((v, i) => c.ember ? glow[i]! : v) : glow}/></Path>
      {at !== null && spot && <Stroke p1={vec(spot.x, 4)} p2={vec(spot.x, HIGH)} color={c.dark ? 'rgba(226,238,255,.34)' : 'rgba(20,70,130,.34)'} strokeWidth={1}/>}
      {spot && <><Circle cx={spot.x} cy={spot.y} r={9} color={glow[2]!} opacity={.5}><BlurMask blur={6} style="normal"/></Circle><Circle cx={spot.x} cy={spot.y} r={4.2} color={c.dark ? '#fff6e6' : '#dc8a12'}/></>}
    </Canvas></View>}</View>;
}
const when = (time: number, span: Span) => new Date(time * 1000).toLocaleString('en-GB', span === '6M' ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export function CoinPage({ net, coin, amount, onClose, actions }: { net: Net; coin: Coin; /** What is in the wallet. */ amount: bigint; onClose: () => void; actions: React.ReactNode }) {
  const c = useColours(), m = money.use(), { test, name } = INFO[net], from = charted(net, coin), [span, setSpan] = useState<Span>('1D'), key = `${from?.chain}|${from?.id}|${span}`, [state, setState] = useState<{ key: string; candles?: Candle[]; error?: string }>({ key: '' }), [spot, setSpot] = useState<Candle | null>(null), [again, setAgain] = useState(0);
  useEffect(() => {
    if (!from) return; let alive = true; const [period, most] = SPANS[span];
    const go = () => load(from.chain, from.id, period).then(h => { if (alive) setState({ key, candles: h.candles.slice(-most) }); }, e => { if (alive) setState(old => old.key === key && old.candles ? old : { key, error: (e as Error).message }); });
    const start = setTimeout(go, 160), timer = setInterval(go, 60_000); return () => { alive = false; clearTimeout(start); clearInterval(timer); };
  }, [key, again]);
  const now = state.key === key ? state : null, candles = now?.candles, close = candles?.at(-1)?.close ?? null, worthNow = coin.price ?? close, shown = spot?.close ?? worthNow, first = candles?.[0]?.open, move = first && shown ? (shown / first - 1) * 100 : span === '1D' ? coin.change : null;
  return <Sheet title={coin.name} onClose={onClose} fixed={actions}><Page>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 13 }}><CoinIcon coin={coin} net={net} size={50}/><View style={{ flex: 1 }}><Txt size={30} weight="wide" lines={1} adjustsFontSizeToFit digits>{shown === null ? test ? coin.symbol : '…' : price(shown)}</Txt>
      <Txt size={14} weight="medium" tone={move === null ? 'muted' : move >= 0 ? 'up' : 'down'} digits>{test ? 'Test coin' : move === null ? ' ' : `${move >= 0 ? '+' : '−'}${Math.abs(move).toFixed(2)}%`}<Txt size={14} tone="muted">{spot ? `  ${when(spot.time, span)}` : ''}</Txt></Txt></View></View>
    {from && <Glass kind="pane" round={26} style={{ paddingTop: 10, paddingBottom: 14, paddingHorizontal: 12, gap: 12 }}>
      {candles ? <Curve key={key} candles={candles} onPoint={setSpot}/> : <View style={{ height: HIGH, alignItems: 'center', justifyContent: 'center', gap: 12 }}>{now?.error ? <><Txt tone="quiet" center>{now.error}</Txt><Chip title="Try again" icon="refresh" onPress={() => { setState({ key: '' }); setAgain(n => n + 1); }}/></> : <ActivityIndicator color={c.accent}/>}</View>}
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}>{(Object.keys(SPANS) as Span[]).map(s => <Chip key={s} title={s} on={s === span} onPress={() => { setSpot(null); setSpan(s); }}/>)}</View></Glass>}
    <Block>{amount > 0n || !from ? <Fact name="You have">{`${nice(amount, coin.decimals)} ${coin.symbol}${worthNow && !test ? `, ${dollars(worth({ ...coin, price: worthNow }, amount))}` : ''}`}</Fact> : null}{coin.volume ? <Fact name="Traded in 24 hours">{short$(coin.volume)}</Fact> : null}<Fact name="Network" last={coin.native}>{name}</Fact>{!coin.native && <Fact name="Address" last>{short(coin.id)}</Fact>}</Block>
    {isEvm(net) && !coin.native && amount > 0n && m[net].of(INFO[net].coin) === 0n && <Notice tone="warn">{`You need a little ${INFO[net].coin.symbol} to send this, because the network fee is paid in it.`}</Notice>}{!coin.verified && <Notice tone="warn">Nobody has checked this coin. It could be worthless.</Notice>}
    {from && <Txt size={12.5} tone="muted" center>Price history from GeckoTerminal</Txt>}</Page></Sheet>;
}
const short$ = (v: number) => `$${v >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : v.toFixed(0)}`;
