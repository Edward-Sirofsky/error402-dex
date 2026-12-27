// Swapping. The price, the checks and the sending all come from the website's own engine, so both always behave the same.
import { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { feeFor, isFree } from '../../../../packages/markets/src/fees';
import { SwapError, type ChainId, type Coin, type Fee, type Quote } from '../../../../packages/markets/src/types';
import { ENGINES, worth, type Step } from '../../../../packages/wallet-check/src/live/engines';
import { addCoin, money } from '../state/money';
import { swap } from '../state/pay';
import { session } from '../state/session';
import { dollars, nice, plain, price, readAmount } from '../net/amount';
import { INFO, SWAPS } from '../net/networks';
import { loadLive, useAnswered, useLive } from '../net/switch';
import { Icon, Mark, NetIcon } from '../ui/icons';
import { Block, Button, buzz, Chip, CoinIcon, Fact, gloss, Keys, Notice, Page, Row, Sheet, TICK, Touch, Txt } from '../ui/kit';
import { Glass } from '../ui/light';
import { useColours } from '../ui/theme';
import { CoinPage } from './Coin';
import { PickSwap } from './Coins';
import { Outcome, Paid } from './Outcome';

/** A loss above `warn` is pointed out, and above `stop` it has to be confirmed. The same limits as on the website. */
export const IMPACT = { warn: .03, stop: .1 }, TOLD: Record<Step, string> = { checking: 'Checking it first', allowing: 'Allowing exactly this amount', signing: 'Signing', sending: 'Sending' };
export const lossOf = (q: Quote): number | null => q.inputUsd && q.outputUsd ? Math.max(0, 1 - q.outputUsd / q.inputUsd) : q.impact;
/** Our fee, the router's and the network's in one number, in dollars. Null when a part of it has no price. */
export function totalFee(q: Quote, native: Coin | undefined): number | null { const value = q.inputUsd ?? q.outputUsd; return value === null || q.networkFee !== null && !native?.price ? null : value * q.feeBps / 10_000 + (q.networkFee ?? 0) * (native?.price ?? 0); }
export function usePrice(chain: ChainId, ask: { from: Coin; to: Coin; input: bigint | null; wallet: string; slippageBps: number | null; fee: Fee | null }, paused: boolean) {
  const key = ask.input ? [chain, ask.from.id, ask.to.id, ask.input, ask.slippageBps ?? 'auto', ask.fee?.bps ?? 0].join('|') : '', [state, setState] = useState<{ key: string; quote?: Quote; error?: string }>({ key: '' }), latest = useRef(ask), stopped = useRef(paused); latest.current = ask; stopped.current = paused;
  useEffect(() => {
    if (!key) return; let alive = true, timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      if (!stopped.current) try { const quote = await ENGINES[chain].quote({ ...latest.current, input: latest.current.input! }); if (alive && !stopped.current) setState({ key, quote }); }
      // An old price is taken off the screen when it cannot be refreshed: nobody should agree to it.
      catch (error) { if (alive && !stopped.current) setState({ key, error: (error as Error).message }); }
      if (alive) timer = setTimeout(load, stopped.current ? 1000 : ENGINES[chain].every);
    }; timer = setTimeout(load, 350); return () => { alive = false; clearTimeout(timer); };
  }, [key]);
  return state.key === key ? state : { key, quote: undefined, error: undefined };
}
type Result = { state: 'busy' | 'done' | 'open' | 'failed'; quote: Quote; text?: string; id?: string; got?: bigint | null; free: boolean };
export function Swap({ start, onTyping }: { start?: { chain: ChainId; coin: Coin }; onTyping: (typing: boolean) => void }) {
  const c = useColours(), m = money.use(), live = useLive(), answered = useAnswered(), { me, covered } = session.use(), [chain, setChain] = useState<ChainId>(start?.chain ?? SWAPS[0]!), engine = ENGINES[chain];
  const [from, setFrom] = useState<Coin>(start?.coin ?? engine.start[0]), [to, setTo] = useState<Coin>(start?.coin.id === engine.start[1].id ? engine.start[0] : engine.start[1]), [typed, setTyped] = useState(''), [typing, setTyping] = useState(false), [picking, setPicking] = useState<'from' | 'to' | null>(null), [slip, setSlip] = useState<number | null>(null), [settings, setSettings] = useState(false), [detail, setDetail] = useState(false), [looking, setLooking] = useState<Coin | null>(null), [sure, setSure] = useState(false), [step, setStep] = useState<Step>('checking'), [result, setResult] = useState<Result | null>(null), [bill, setBill] = useState<{ got: string; paid: string; id: string; free: boolean; chain: ChainId } | null>(null);
  const alive = useRef(true), going = useRef(false), turned = useSharedValue(0), arrow = useAnimatedStyle(() => ({ transform: [{ rotate: `${turned.value * 180}deg` }] })); useEffect(() => { alive.current = true; return () => { alive.current = false; onTyping(false); }; }, []); useEffect(() => onTyping(typing), [typing]);
  const wallet = chain === 'avalanche' ? me?.evm ?? '' : me?.solana ?? '', open = live.swaps[chain], free = !!live.fees[chain] && isFree(from.id, to.id), fee = feeFor(from.id, to.id, live.fees[chain]);
  const held = m[chain].of(from), input = readAmount(typed, from.decimals), busy = result?.state === 'busy', done = result?.state === 'done', still = busy || done, short = !still && input !== null && input > held, { quote, error } = usePrice(chain, { from, to, input, wallet, slippageBps: slip, fee }, covered || !!result || !!picking);
  // After the tick the page is ready for the next swap.
  const over = () => { setResult(null); setTyped(''); }; useEffect(() => { if (!done) return; const t = setTimeout(over, TICK); return () => clearTimeout(t); }, [done]); useEffect(() => { if (typed && !still) setBill(null); }, [typed]);
  useEffect(() => { setSure(false); }, [from.id, to.id, typed]);
  const native = m[chain].list.find(h => h.coin.native)?.coin ?? m.coins[chain].find(x => x.native), lost = quote ? lossOf(quote) : null, steep = lost !== null && lost > IMPACT.stop, whole = quote ? totalFee(quote, native) : null;
  const noFee = chain === 'avalanche' && !!quote?.networkFee && m.avalanche.of(engine.start[0]) < BigInt(Math.ceil(quote.networkFee * 1e18)) + (from.native ? quote.input : 0n);
  const go = (n: ChainId) => { if (n === chain) return; setChain(n); setFrom(ENGINES[n].start[0]); setTo(ENGINES[n].start[1]); setTyped(''); setSlip(null); };
  const press = (k: string) => setTyped(t => k === 'erase' ? t.slice(0, -1) : k === '.' ? t.includes('.') ? t : `${t || '0'}.` : t === '0' ? k : (t.split('.')[1]?.length ?? 0) >= from.decimals || t.length > 20 ? t : t + k);
  const share = (half: boolean) => { const most = from.native ? held > engine.reserve ? held - engine.reserve : 0n : held, n = half && held / 2n < most ? held / 2n : most; setTyped(n > 0n ? plain(n, from.decimals) : ''); };
  const turn = () => { turned.value = withTiming(turned.value + 1, { duration: 420, easing: Easing.bezier(.2, .9, .2, 1) }); setFrom(to); setTo(from); setTyped(quote ? plain(quote.output, to.decimals) : ''); };
  const pick = (coin: Coin) => { if (picking === 'from') { if (coin.id === to.id) setTo(from); setFrom(coin); setTyped(''); } else { if (coin.id === from.id) setFrom(to); setTo(coin); } setPicking(null); };
  const stables = () => { const list = [...m[chain].list.map(h => h.coin), ...m.coins[chain], ...engine.first], a = list.find(x => x.symbol === 'USDC'), b = list.find(x => x.symbol === 'USDT'); if (a && b) { setFrom(a); setTo(b); setTyped(''); setTyping(true); } };
  async function run() {
    if (!quote || going.current) return; going.current = true; setTyping(false); const covers = free;
    try {
      // The switch is asked once more, so that swaps can be stopped at any moment, also in apps that are already open.
      if (!(await loadLive(true)).swaps[chain]) throw new SwapError('Swaps are switched off at the moment. Nothing was sent.');
      // A coin that is on no list would not show up in the wallet after the swap.
      if (!to.verified || chain === 'avalanche' && !m.avalanche.list.some(h => h.coin.id === to.id)) addCoin(chain, to);
      setStep('checking'); const r = await swap(quote, fee, s => { if (alive.current) { setStep(s); setResult(old => old ?? { state: 'busy', quote, free: covers }); } }); buzz('good'); if (alive.current) { setBill({ got: `${r.received ? '' : 'about '}${nice(r.received ?? quote.output, to.decimals)} ${to.symbol}`, paid: `${nice(quote.input, from.decimals)} ${from.symbol}`, id: r.id, free: covers, chain }); setResult({ state: 'done', quote, id: r.id, got: r.received, free: covers }); }
    } catch (error) { const e = error as { message: string; kind?: string; sent?: boolean; id?: string }; if (!alive.current) return; if (e.kind === 'closed') { setResult(null); return; } buzz('bad'); setResult({ state: e.sent ? 'open' : 'failed', quote, text: error instanceof SwapError || e.kind ? e.message : 'Something went wrong before anything was sent. Try again.', ...(e.id ? { id: e.id } : {}), free: covers }); }
    finally { going.current = false; }
  }
  const coins = m.coins[chain].filter(x => x.price !== null && !engine.quiet.includes(x.id)).slice(0, 10);
  const main = !open ? answered ? 'Swaps open soon' : 'Enter an amount' : !input ? 'Enter an amount' : short ? `Not enough ${from.symbol}` : error ? 'No price' : !quote ? 'Getting the best price' : quote.problem ? 'Cannot swap yet' : noFee ? 'Not enough AVAX for the fee' : steep && !sure ? 'Confirm the loss first' : null;
  const token = (coin: Coin, side: 'from' | 'to') => <Touch onPress={() => setPicking(side)} label={`${side === 'from' ? 'Pay with' : 'Receive'} ${coin.symbol}. Change coin`} hit={6}><View style={[{ height: 46, paddingLeft: 7, paddingRight: 12, borderRadius: 23, flexDirection: 'row', alignItems: 'center', gap: 8 }, gloss(c)]}><CoinIcon coin={coin.icon ? coin : m.coins[chain].find(x => x.id === coin.id) ?? coin} size={29}/><Txt size={16} weight="bold" lines={1} style={{ maxWidth: 92 }}>{coin.symbol}</Txt><Icon name="down" size={15} color={c.muted} weight={2.2}/></View></Touch>;
  const sum = (coin: Coin, amount: bigint | null | undefined, known: number | null | undefined) => known ? dollars(known) : amount && coin.price ? dollars(worth(coin, amount)) : ' ';
  return <View style={{ flex: 1 }}><Page bottom={typing ? 8 : 108}>
    <View pointerEvents={still ? 'none' : 'auto'} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>{SWAPS.map(n => <Chip key={n} title={INFO[n].name} on={n === chain} lead={<NetIcon net={n}/>} onPress={() => go(n)}/>)}<View style={{ flexGrow: 1 }}/><Chip icon="gear" title={slip === null ? chain === 'solana' ? 'Auto' : '0.5%' : `${slip / 100}%`} label="Slippage" onPress={() => setSettings(true)}/></View>
    <Glass kind="pane" round={30} style={{ padding: 11, gap: 11 }}><View pointerEvents={still ? 'none' : 'auto'} style={{ gap: 7 }}>
      <Glass kind="field" round={21} style={{ padding: 15, gap: 5 }}><View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 36 }}><Txt size={14} weight="medium" tone="quiet">You pay</Txt>{held > 0n && <View style={{ flexDirection: 'row', gap: 6 }}><Chip title="Half" onPress={() => share(true)}/><Chip title="Max" onPress={() => share(false)}/></View>}</View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><Touch onPress={() => setTyping(true)} label={`You pay ${typed || '0'} ${from.symbol}. Change the amount`} hit={14} style={{ flex: 1 }}><View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 46 }}><Txt size={35} weight="wide" lines={1} adjustsFontSizeToFit digits tone={short ? 'down' : typed ? 'ink' : 'muted'}>{typed || '0'}</Txt>{typing && <Caret/>}</View></Touch>{token(from, 'from')}</View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Txt size={13.5} tone="muted" digits>{sum(from, input, quote?.inputUsd)}</Txt><Txt size={13.5} tone="muted" digits>{`You have ${nice(held, from.decimals)}`}</Txt></View></Glass>
      <View style={{ position: 'absolute', zIndex: 2, left: 0, right: 0, top: '50%', marginTop: -23, alignItems: 'center' }} pointerEvents="box-none"><Touch onPress={turn} label="Swap the other way round" hit={8}><View style={[{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' }, gloss(c), { backgroundColor: c.ember ? '#21130c' : c.dark ? '#151b27' : '#f4f9ff' }]}><Animated.View style={arrow}><Icon name="swap" size={22} color={c.ink}/></Animated.View></View></Touch></View>
      <Glass kind="field" round={21} style={{ padding: 15, gap: 5 }}><View style={{ minHeight: 26, justifyContent: 'center' }}><Txt size={14} weight="medium" tone="quiet">You receive</Txt></View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ flex: 1 }}><Txt size={35} weight="wide" lines={1} adjustsFontSizeToFit digits tone={quote ? 'ink' : 'muted'}>{quote ? nice(done && result.got || quote.output, to.decimals) : input && !error ? '…' : '0'}</Txt></View>{token(to, 'to')}</View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}><Txt size={13.5} tone={lost !== null && lost > IMPACT.warn ? 'down' : 'muted'} digits>{quote ? `${sum(to, quote.output, quote.outputUsd)}${lost !== null && lost > .001 ? `  −${(lost * 100).toFixed(2)}%` : ''}` : ' '}</Txt><Txt size={13.5} tone="muted" digits>{`You have ${nice(m[chain].of(to), to.decimals)}`}</Txt></View></Glass>
    </View>
    {!still && <>{error && input && <Notice tone="down">{error}</Notice>}{quote?.problem && <Notice tone="warn">{quote.problem}</Notice>}
    {quote && lost !== null && lost > IMPACT.warn && <Notice tone={steep ? 'down' : 'warn'}><Txt size={14} weight="semi">{`You lose ${(lost * 100).toFixed(1)}% on this swap`}</Txt><Txt size={13.5} tone="quiet">{steep ? 'There is too little of this coin for sale at this size. Try a smaller amount.' : 'A smaller amount usually gets a better price.'}</Txt>{steep && <View style={{ marginTop: 9, alignSelf: 'flex-start' }}><Chip title={sure ? 'Understood' : 'Swap anyway'} icon={sure ? 'check' : 'warn'} on={sure} onPress={() => setSure(!sure)}/></View>}</Notice>}
    {quote && [from, to].filter(x => !x.verified).map(x => <Notice key={x.id} tone="warn">{`${x.symbol} is on no list of checked coins. Only swap it if you know it.`}</Notice>)}</>}
    {quote && !typing && <Animated.View entering={FadeIn.duration(200)}><Row title="Total fee" {...(still ? {} : { onPress: () => setDetail(true) })} last right={<View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><Txt weight="semi" tone={free ? 'up' : 'ink'} digits>{whole !== null ? dollars(whole) : quote.feeBps ? `${quote.feeBps / 100}% + network` : 'Network fee only'}</Txt>{!still && <Icon name="next" size={15} color={c.muted}/>}</View>}/></Animated.View>}
    {!typing && <Button kind="main" title={busy ? `${TOLD[step]}…` : done ? 'Swapped' : main ?? `Swap ${from.symbol} for ${to.symbol}`} busy={busy} {...(done ? { done: 'Swapped' } : {})} disabled={!still && main !== null && !(open && !input)} onPress={() => { if (done) over(); else if (input) void run(); else setTyping(true); }}/>}
    {busy && <Txt size={13.5} tone="quiet" center>You can go on. Activity shows how it ends.</Txt>}
    {bill && !typing && <Animated.View entering={FadeIn.duration(260)} style={{ gap: 9, paddingHorizontal: 6, paddingBottom: 5 }}>{bill.free && <Paid by="Paid by error402"/>}<View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}><View style={{ flex: 1 }}><Txt weight="semi" digits>{`You got ${bill.got}`}</Txt><Txt size={13} tone="muted" digits>{`For ${bill.paid}`}</Txt></View><Chip icon="out" title="See it" onPress={() => void Linking.openURL(INFO[bill.chain].tx(bill.id))}/></View></Animated.View>}
    {free && !still && !typing && main === null && <Txt size={13.5} weight="medium" tone="up" center>No fee. Sponsored by error402</Txt>}</Glass>
    {!typing && !typed && !bill && live.fees[chain] && !free && <Touch onPress={stables} label="No fee on stablecoin swaps. Try USDC to USDT"><Glass kind="pane" round={22} style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 13 }}><Mark size={38} dark={c.dark}/><View style={{ flex: 1 }}><Txt weight="semi">No fee on stablecoin swaps</Txt><Txt size={13} tone="muted">Sponsored by error402</Txt></View><Icon name="next" size={17} color={c.muted}/></Glass></Touch>}
    {!typing && coins.length > 0 && <Glass kind="pane" round={26}><Txt size={17} weight="bold" accessibilityRole="header" style={{ marginTop: 15, marginBottom: 3, marginLeft: 17 }}>Coins</Txt>{coins.map((x, i) => <Row key={x.id} lead={<CoinIcon coin={x} size={38}/>} title={x.symbol} sub={x.name} last={i === coins.length - 1} onPress={() => setLooking(x)} right={<View style={{ alignItems: 'flex-end' }}><Txt weight="semi" digits>{price(x.price!)}</Txt>{x.change !== null && <Txt size={13} tone={x.change >= 0 ? 'up' : 'down'} digits>{`${x.change >= 0 ? '+' : '−'}${Math.abs(x.change).toFixed(2)}%`}</Txt>}</View>}/>)}</Glass>}
  </Page>
    {typing && <Animated.View entering={FadeInDown.duration(220)} style={{ paddingHorizontal: 14, paddingTop: 8, paddingBottom: 12, gap: 8 }}><Keys low dot onKey={press}/><View style={{ paddingHorizontal: 4 }}><Button kind="main" title="Done" onPress={() => setTyping(false)}/></View></Animated.View>}
    {looking && <CoinPage net={chain} coin={looking} amount={m[chain].of(looking)} onClose={() => setLooking(null)} actions={<Button kind="main" title={`Swap to ${looking.symbol}`} onPress={() => { const x = looking; setLooking(null); if (x.id === from.id) setFrom(to); setTo(x); }}/>}/>}
    {picking && <PickSwap title={picking === 'from' ? 'Pay with' : 'Receive'} chain={chain} onPick={pick} onClose={() => setPicking(null)}/>}
    {settings && <Sheet title="Slippage" full={false} onClose={() => setSettings(false)} fixed={<Button kind="main" title="Done" onPress={() => setSettings(false)}/>}><View style={{ paddingHorizontal: 18, gap: 14 }}><Txt tone="quiet">How much worse the price may get while your swap is on its way. If it gets worse than that, nothing is swapped.</Txt><View style={{ flexDirection: 'row', gap: 8 }}>{([null, ...(chain === 'solana' ? [50, 100, 300] : [10, 100, 300])] as const).map(v => <Chip key={v ?? 'auto'} title={v === null ? chain === 'solana' ? 'Auto' : '0.5%' : `${v / 100}%`} on={slip === v} onPress={() => setSlip(v)}/>)}</View>{(slip ?? 0) > 200 && <Notice tone="warn">With this much room, others can profit from your swap.</Notice>}</View></Sheet>}
    {detail && quote && <Sheet title="Total fee" full={false} onClose={() => setDetail(false)} fixed={<Button kind="main" title="Close" onPress={() => setDetail(false)}/>}><View style={{ paddingHorizontal: 18 }}><Block><Fact name="Swap fee" tone={free ? 'up' : 'ink'}>{free ? 'No fee, sponsored by error402' : `${quote.feeBps / 100}%`}</Fact><Fact name="Network">{quote.networkFee === null ? 'Paid for you' : `About ${quote.networkFee.toLocaleString('en-US', { maximumSignificantDigits: 2 })} ${engine.start[0].symbol}`}</Fact><Fact name="You get at least">{`${nice(quote.minimum, to.decimals)} ${to.symbol}`}</Fact><Fact name="Best price from" last>{quote.via}</Fact></Block></View></Sheet>}
    {result && !still && <Outcome title={result.state === 'open' ? 'Not confirmed yet' : 'Not swapped'} big={`${nice(result.quote.output, result.quote.to.decimals)} ${result.quote.to.symbol}`} {...(result.text ? { text: result.text } : {})} onClose={() => setResult(null)} {...(result.id ? { link: () => void Linking.openURL(INFO[chain].tx(result.id!)) } : {})}/>}
  </View>;
}
function Caret() { const c = useColours(), v = useSharedValue(1); useEffect(() => { const t = setInterval(() => { v.value = withTiming(v.value > .5 ? 0 : 1, { duration: 160 }); }, 560); return () => clearInterval(t); }, [v]); const style = useAnimatedStyle(() => ({ opacity: v.value })); return <Animated.View style={[{ width: 2.5, height: 31, marginLeft: 3, borderRadius: 2, backgroundColor: c.accent }, style]}/>; }
