// One coin: its price, how the price moved, and what is in the wallet.
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { heights, type Candle, type Source } from '../../../../packages/markets/src/charts';
import type { Coin } from '../../../../packages/markets/src/types';
import { worth } from '../../../../packages/wallet-check/src/live/engines';
import { short } from '../../../wallet/src/net/address';
import { dollars, nice, price } from '../../../wallet/src/net/amount';
import { smooth } from '../../../wallet/src/net/curve';
import { charted, load, SPANS, type Span } from '../../../wallet/src/net/history';
import { INFO, isEvm, type Net } from '../../../wallet/src/net/networks';
import { money } from '../../../wallet/src/state/money';
import { session } from '../wallet/session';
import { CoinIcon } from '../ui/icons';
import { Big, Chip, Fact, Note, Page } from '../ui/kit';
const W = 324, H = 172, TOP = 14, FOOT = 22;
function Curve({ candles, onPoint }: { candles: Candle[]; onPoint: (c: Candle | null) => void }) {
  const { look } = session.use(), id = useId(), [at, setAt] = useState<number | null>(null), box = useRef<SVGSVGElement>(null);
  const { points, line, last } = useMemo(() => { const [low, high] = heights(Math.min(...candles.map(k => k.close)), Math.max(...candles.map(k => k.close))), span = high - low || 1, points = candles.map((k, i) => ({ x: 4 + i / Math.max(1, candles.length - 1) * (W - 12), y: TOP + (1 - (k.close - low) / span) * (H - TOP - FOOT) })); return { points, line: smooth(points), last: points.at(-1)! }; }, [candles]);
  const point = (x: number) => { const r = box.current!.getBoundingClientRect(), i = Math.max(0, Math.min(candles.length - 1, Math.round(((x - r.left) / r.width * W - 4) / (W - 12) * (candles.length - 1)))); setAt(i); onPoint(candles[i]!); }, leave = () => { setAt(null); onPoint(null); };
  // The line runs from cold to hot, like the logo and the light behind the wallet.
  const glow = look === 'ember' ? ['#a8430f', '#ea7a2a', '#ffd9ae'] : look === 'dark' ? ['#3f86d4', '#8fc6f8', '#ffe2b4'] : ['#0a56c4', '#1f86f2', '#dc8a12'], spot = at === null ? last : points[at]!, dark = look !== 'light';
  return <svg ref={box} className="x-chart" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Price chart" onPointerMove={e => point(e.clientX)} onPointerDown={e => point(e.clientX)} onPointerLeave={leave}>
    <defs><linearGradient id={`${id}a`} x1="0" x2="1" y1="0" y2="0">{glow.map((c, i) => <stop key={c} offset={i / 2} stopColor={c}/>)}</linearGradient><linearGradient id={`${id}b`} x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={glow[1]} stopOpacity={dark ? .34 : .26}/><stop offset="1" stopColor={glow[0]} stopOpacity="0"/></linearGradient><filter id={`${id}c`} x="-10%" width="120%" y="-40%" height="180%"><feGaussianBlur stdDeviation="5"/></filter></defs>
    <path d={`${line}L${last.x} ${H}L4 ${H}Z`} fill={`url(#${id}b)`}/><path d={line} fill="none" stroke={`url(#${id}a)`} strokeWidth="5" opacity={dark ? .8 : .35} filter={`url(#${id}c)`}/><path d={line} fill="none" stroke={`url(#${id}a)`} strokeWidth="2.3" strokeLinejoin="round" strokeLinecap="round"/>
    {at !== null && <path d={`M${spot.x} 4V${H}`} stroke="currentColor" strokeOpacity=".3"/>}<circle cx={spot.x} cy={spot.y} r="8" fill={glow[2]} opacity=".45" filter={`url(#${id}c)`}/><circle cx={spot.x} cy={spot.y} r="4" fill={dark ? '#fff6e6' : '#dc8a12'}/></svg>;
}
const when = (time: number, span: Span) => new Date(time * 1000).toLocaleString('en-GB', span === '6M' ? { day: 'numeric', month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const rough = (v: number) => `$${v >= 1e9 ? `${(v / 1e9).toFixed(1)}B` : v >= 1e6 ? `${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(1)}K` : v.toFixed(0)}`;
export function CoinPage({ net, coin, amount, onBack, actions }: { net: Net; coin: Coin; amount: bigint; onBack: () => void; actions: ReactNode }) {
  const m = money.use(), { test, name } = INFO[net], from = charted(net, coin), [span, setSpan] = useState<Span>('1D'), key = `${from?.chain}|${from?.id}|${span}`, [state, setState] = useState<{ key: string; candles?: Candle[]; source?: Source | undefined; error?: string }>({ key: '' }), [spot, setSpot] = useState<Candle | null>(null), [again, setAgain] = useState(0);
  useEffect(() => {
    if (!from) return; let alive = true; const [period, most] = SPANS[span];
    const go = () => load(from.chain, from.id, period, () => alive).then(h => { if (alive) setState({ key, candles: h.candles.slice(-most), source: h.source }); }, e => { if (alive) setState(old => old.key === key && old.candles ? old : { key, error: (e as Error).message }); });
    const start = setTimeout(go, 120), timer = setInterval(go, 60_000); return () => { alive = false; clearTimeout(start); clearInterval(timer); };
  }, [key, again]);
  const now = state.key === key ? state : null, candles = now?.candles, close = candles?.at(-1)?.close ?? null, worthNow = coin.price ?? close, shown = spot?.close ?? worthNow, first = candles?.[0]?.open, move = first && shown ? (shown / first - 1) * 100 : span === '1D' ? coin.change : null;
  return <Page title={coin.name} onBack={onBack} foot={actions}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 13, padding: '0 3px' }}><CoinIcon coin={coin} net={net} size={46}/><div style={{ minWidth: 0 }}><Big size={28} room={270} text={shown === null ? test ? coin.symbol : '…' : price(shown)}/><p className="small medium num"><span className={move === null ? 'muted' : move >= 0 ? 'up' : 'down'}>{test ? 'Test coin' : move === null ? ' ' : `${move >= 0 ? '+' : '−'}${Math.abs(move).toFixed(2)}%`}</span><span className="muted">{spot ? `  ${when(spot.time, span)}` : ''}</span></p></div></div>
    {from && <div className="x-pane" style={{ padding: '8px 11px 12px', display: 'grid', gap: 9 }}>{candles ? <Curve key={key} candles={candles} onPoint={setSpot}/> : <div style={{ height: H, display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 11 }}>{now?.error ? <><p className="quiet mid">{now.error}</p><Chip title="Try again" icon="refresh" onClick={() => { setState({ key: '' }); setAgain(n => n + 1); }}/></> : <span className="x-spin accent"/>}</div>}<div className="x-chips mid">{(Object.keys(SPANS) as Span[]).map(s => <Chip key={s} title={s} on={s === span} onClick={() => { setSpot(null); setSpan(s); }}/>)}</div></div>}
    <div className="x-pane">{(amount > 0n || !from) && <Fact name="You have">{`${nice(amount, coin.decimals)} ${coin.symbol}${worthNow && !test ? `, ${dollars(worth({ ...coin, price: worthNow }, amount))}` : ''}`}</Fact>}{coin.volume ? <Fact name="Traded in 24 hours">{rough(coin.volume)}</Fact> : null}<Fact name="Network">{name}</Fact>{!coin.native && <Fact name="Address">{short(coin.id)}</Fact>}</div>
    {isEvm(net) && !coin.native && amount > 0n && m[net].of(INFO[net].coin) === 0n && <Note tone="warn">{`You need a little ${INFO[net].coin.symbol} to send this, because the network fee is paid in it.`}</Note>}{!coin.verified && <Note tone="warn">Nobody has checked this coin. It could be worthless.</Note>}{now?.source && <p className="small muted mid">Price history from {now.source}</p>}</Page>;
}
