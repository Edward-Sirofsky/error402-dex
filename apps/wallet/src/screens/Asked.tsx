// What our website asks for, once this phone is connected to it. The website only names the coins and the amount. The price,
// the fee and all checks are this app's own, and nothing happens without the owner's yes.
import { useEffect, useRef, useState } from 'react';
import { Linking, View } from 'react-native';
import { toFunctionSelector } from 'viem';
import { feeFor, isFree } from '../../../../packages/markets/src/fees';
import { SwapError, type ChainId, type Coin } from '../../../../packages/markets/src/types';
import { ENGINES, worth, type Step } from '../../../../packages/wallet-check/src/live/engines';
import { link } from '../state/linked';
import type { Question } from '../state/link';
import { addCoin, lookUp, money, owner } from '../state/money';
import { practice, swap } from '../state/pay';
import { session } from '../state/session';
import { short } from '../net/address';
import { dollars, nice } from '../net/amount';
import { INFO, SWAPS, type Net } from '../net/networks';
import { loadLive, useLive } from '../net/switch';
import { NetIcon } from '../ui/icons';
import { Block, Button, buzz, Chip, CoinIcon, Fact, Notice, Page, Sheet, Txt } from '../ui/kit';
import { Outcome, Paid } from './Outcome';
import { IMPACT, lossOf, TOLD, totalFee, usePrice } from './Swap';

type Ended = { state: 'busy' | 'done' | 'open' | 'failed'; big?: string; text?: string; id?: string; free?: boolean };
const NO = 'You said no on your phone.', LATE = 'The website took this back, so nothing was sent.';
/** Shows one question after the other, and stays until the owner has seen how it ended. */
export function Asked() {
  const { asks } = link.state.use(), [now, setNow] = useState<Question | null>(null); useEffect(() => { if (!now && asks[0]) { buzz('good'); setNow(asks[0]); } }, [now, asks]);
  if (!now) return null; const there = asks.some(a => a.n === now.n), close = () => { if (link.state.get().asks.some(a => a.n === now.n)) link.answer({ do: 'no', n: now.n, say: NO, closed: true }); setNow(null); };
  return now.do === 'swap' ? <SwapAsk key={now.n} ask={now} there={there} onClose={close}/> : <TestAsk key={now.n} ask={now} there={there} onClose={close}/>;
}
const Gone = ({ onClose }: { onClose: () => void }) => <Sheet title="No longer needed" full={false} onClose={onClose} fixed={<Button kind="main" title="Close" onPress={onClose}/>}><View style={{ paddingHorizontal: 18, paddingBottom: 6 }}><Txt size={16} tone="quiet">{LATE}</Txt></View></Sheet>;
/** Runs what was approved and tells the website how it went. `run` gets the last check before anything is signed. */
function useRun(n: number) {
  const [ended, setEnded] = useState<Ended | null>(null), going = useRef(false), alive = useRef(true); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const show = (e: Ended | null) => { if (alive.current) setEnded(e); };
  const start = async (run: (take: () => void) => Promise<Ended & { id: string; paid?: bigint; received?: bigint | null }>) => {
    if (going.current) return; going.current = true; let taken = false;
    try { const r = await run(() => { if (!taken && !link.take(n)) throw new SwapError(LATE); taken = true; }); buzz('good'); link.answer({ do: 'done', n, id: r.id, ...(r.paid === undefined ? {} : { paid: String(r.paid) }), ...(r.received === undefined ? {} : { received: r.received === null ? null : String(r.received) }) }); show(r); }
    catch (error) {
      const e = error as { message: string; kind?: string; sent?: boolean; id?: string }; if (e.kind === 'closed' && !taken) { show(null); return; } buzz('bad'); const text = error instanceof SwapError || e.kind ? e.message : 'Something went wrong before anything was sent. Try again.';
      link.answer({ do: 'no', n, say: text.slice(0, 400), ...(e.sent ? { sent: true as const } : {}), ...(e.id ? { id: e.id } : {}) }); show({ state: e.sent ? 'open' : 'failed', text, ...(e.id ? { id: e.id } : {}) });
    } finally { going.current = false; }
  }; return { ended, show, start };
}
const Lost = ({ end, title, chain, onClose }: { end: Ended; title: string; chain: Net; onClose: () => void }) => <Outcome title={title} {...(end.big ? { big: end.big } : {})} {...(end.text ? { text: end.text } : {})} onClose={onClose} {...(end.id ? { link: () => void Linking.openURL(INFO[chain].tx(end.id!)) } : {})}/>;
/** The button below the main one. It keeps its place, so nothing jumps while the swap runs. */
const Second = ({ end, chain, onClose }: { end: Ended | null; chain: Net; onClose: () => void }) => end?.state === 'done' && end.id ? <Button title="See it on the network" icon="out" onPress={() => void Linking.openURL(INFO[chain].tx(end.id!))}/> : <Button title={end ? 'Close, it carries on' : 'Say no'} onPress={onClose}/>;
const known = (chain: ChainId, id: string): Coin | undefined => { const same = (c: Coin) => c.id.toLowerCase() === id.toLowerCase(), m = money.get(); return m[chain].list.map(h => h.coin).find(same) ?? m.coins[chain].find(same) ?? ENGINES[chain].first.find(same); };
function SwapAsk({ ask, there, onClose }: { ask: Question & { do: 'swap' }; there: boolean; onClose: () => void }) {
  const { chain } = ask, live = useLive(), m = money.use(), { covered, me } = session.use(), input = BigInt(ask.input), [coins, setCoins] = useState<[Coin, Coin] | null>(() => { const a = known(chain, ask.from), b = known(chain, ask.to); return a && b ? [a, b] : null; }), [problem, setProblem] = useState<string | null>(null), [sure, setSure] = useState(false), run = useRun(ask.n);
  useEffect(() => { if (coins) return; let alive = true; void Promise.all([ask.from, ask.to].map(async id => known(chain, id) ?? await lookUp(chain, id))).then(([a, b]) => { if (alive) setCoins([a!, b!]); }, error => { if (alive) setProblem((error as Error).message); }); return () => { alive = false; }; }, []);
  const [from, to] = coins ?? ENGINES[chain].start, fee = chain === 'avalanche' ? feeFor(from.id, to.id, live.fees.avalanche) : live.fees.solana, free = chain === 'avalanche' && isFree(from.id, to.id), held = m[chain].of(from), { quote, error } = usePrice(chain, { from, to, input: coins ? input : null, wallet: chain === 'avalanche' ? me?.evm ?? '' : me?.solana ?? '', slippageBps: ask.slippageBps, fee }, covered || !!run.ended);
  const native = m[chain].list.find(h => h.coin.native)?.coin ?? m.coins[chain].find(x => x.native), lost = quote ? lossOf(quote) : null, steep = lost !== null && lost > IMPACT.stop, whole = quote ? totalFee(quote, native) : null, strange = !!coins && !to.verified, open = (SWAPS as readonly string[]).includes(chain) && live.swaps[chain];
  const end = run.ended, busy = end?.state === 'busy', done = end?.state === 'done'; if (end && !busy && !done) return <Lost end={end} title={end.state === 'open' ? 'Not confirmed yet' : 'Not swapped'} chain={chain} onClose={onClose}/>;
  if (!there && !end) return <Gone onClose={onClose}/>;
  const go = () => run.start(async take => {
    if (!quote) throw new SwapError('There is no price right now. Try again.'); if (!(await loadLive(true)).swaps[chain]) throw new SwapError('Swaps are switched off at the moment. Nothing was sent.'); if (!to.verified || chain === 'avalanche' && !known(chain, to.id)) addCoin(chain, to);
    const big = `${nice(quote.output, to.decimals)} ${to.symbol}`, r = await swap(quote, fee, (s: Step) => { take(); if (s === 'sending') link.answer({ do: 'sent', n: ask.n }); run.show({ state: 'busy', big, text: `${TOLD[s]}…` }); });
    return { state: 'done', big: r.received ? `${nice(r.received, to.decimals)} ${to.symbol}` : big, text: `For ${nice(quote.input, from.decimals)} ${from.symbol}. Your browser shows it too.`, id: r.id, paid: r.paid ?? quote.input, received: r.received ?? null, free };
  });
  const why = !open ? 'Swaps open soon' : problem || error ? 'No price' : !quote ? 'Getting the best price' : held < input ? `Not enough ${from.symbol}` : quote.problem ? 'Cannot swap yet' : (steep || strange) && !sure ? 'Confirm it first' : null;
  return <Sheet title={busy ? 'Swapping' : done ? 'Swapped' : 'Your website asks'} onClose={onClose} fixed={<><Button key="go" kind="main" title={busy ? end?.text ?? 'Swapping…' : done ? 'Done' : why ?? 'Swap'} busy={busy} {...(done ? { done: 'Swapped' } : {})} disabled={!end && why !== null} onPress={() => { if (done) onClose(); else void go(); }}/><Second end={end} chain={chain} onClose={onClose}/></>}><Page>
    <View style={{ alignItems: 'center', gap: 5, paddingTop: 6 }}><View style={{ flexDirection: 'row', gap: 10, marginBottom: 6 }}><CoinIcon coin={from} size={50}/><CoinIcon coin={to} size={50}/></View><Txt size={17} tone="quiet" center digits>{coins ? `Swap ${nice(input, from.decimals)} ${from.symbol} for about` : 'Looking up the coins'}</Txt><Txt size={33} weight="wide" center lines={1} adjustsFontSizeToFit digits>{done && end?.big ? end.big : quote && coins ? `${nice(quote.output, to.decimals)} ${to.symbol}` : '…'}</Txt><Txt tone="muted" digits>{quote?.outputUsd ? dollars(quote.outputUsd) : quote && to.price ? dollars(worth(to, quote.output)) : ' '}</Txt></View>
    {done && <Paid {...(end?.free ? { by: 'Paid by error402' } : {})}/>}{done && <Txt tone="quiet" center>Your browser shows it too.</Txt>}{(problem ?? error) && <Notice tone="down">{problem ?? error}</Notice>}{quote?.problem && <Notice tone="warn">{quote.problem}</Notice>}
    {quote && lost !== null && lost > IMPACT.warn && <Notice tone={steep ? 'down' : 'warn'}><Txt size={14} weight="semi">{`You lose ${(lost * 100).toFixed(1)}% on this swap`}</Txt></Notice>}
    {coins?.filter(x => !x.verified).map(x => <Notice key={x.id} tone="warn">{`${x.symbol} is on no list of checked coins. Only swap it if you know it.`}</Notice>)}
    {quote && (steep || strange) && <View style={{ alignSelf: 'center' }}><Chip title={sure ? 'Understood' : 'I want this anyway'} icon={sure ? 'check' : 'warn'} on={sure} onPress={() => setSure(!sure)}/></View>}
    {quote && coins && <Block><Fact name="You pay">{`${nice(input, from.decimals)} ${from.symbol}`}</Fact><Fact name="You get at least">{`${nice(quote.minimum, to.decimals)} ${to.symbol}`}</Fact><Fact name="Total fee" tone={free ? 'up' : 'ink'}>{whole !== null ? dollars(whole) : quote.feeBps ? `${quote.feeBps / 100}% + network` : 'Network fee only'}</Fact><Fact name="Network" last><View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}><NetIcon net={chain}/><Txt size={14} weight="semi">{INFO[chain].name}</Txt></View></Fact></Block>}</Page></Sheet>;
}
const SAYS: [string, string][] = [['approve(address,uint256)', 'Let the swap contract use your test coins'], ['swapExactETHForTokens(uint256,address[],address,uint256)', 'Swap test coins'], ['swapExactTokensForETH(uint256,uint256,address[],address,uint256)', 'Swap test coins'], ['swapExactTokensForTokens(uint256,uint256,address[],address,uint256)', 'Swap test coins'], ['addLiquidityETH(address,uint256,uint256,uint256,address,uint256)', 'Add test coins to a pool'], ['addLiquidity(address,address,uint256,uint256,uint256,uint256,address,uint256)', 'Add test coins to a pool'], ['removeLiquidityETH(address,uint256,uint256,uint256,address,uint256)', 'Take test coins out of a pool'], ['removeLiquidity(address,address,uint256,uint256,uint256,address,uint256)', 'Take test coins out of a pool'], ['transfer(address,uint256)', 'Send test coins']];
const NAMES = new Map(SAYS.map(([f, text]) => [toFunctionSelector(f), text]));
function TestAsk({ ask, there, onClose }: { ask: Question & { do: 'test' }; there: boolean; onClose: () => void }) {
  const run = useRun(ask.n), title = NAMES.get(ask.data.slice(0, 10) as `0x${string}`) ?? 'Use a contract', coin = INFO.zksys.coin, value = BigInt(ask.value);
  const end = run.ended, busy = end?.state === 'busy', done = end?.state === 'done'; if (end && !busy && !done) return <Lost end={{ ...end, big: title }} title={end.state === 'open' ? 'Not confirmed yet' : 'Not sent'} chain="zksys" onClose={onClose}/>;
  if (!there && !end) return <Gone onClose={onClose}/>;
  const go = () => run.start(async take => { const id = await practice(ask, title, () => { take(); run.show({ state: 'busy', text: 'On the test network' }); }, i => link.answer({ do: 'sent', n: ask.n, id: i })); return { state: 'done', text: 'On the zkSYS test network', id }; });
  return <Sheet title={busy ? 'Sending' : done ? 'Done' : 'Your website asks'} onClose={onClose} fixed={<><Button key="go" kind="main" title={busy ? 'Sending…' : done ? 'Done' : 'Approve'} busy={busy} {...(done ? { done: 'Approved' } : {})} onPress={() => { if (done) onClose(); else void go(); }}/><Second end={end} chain="zksys" onClose={onClose}/></>}><Page><View style={{ alignItems: 'center', gap: 10, paddingVertical: 14 }}><NetIcon net="zksys" size={54}/><Txt size={25} weight="wide" center>{title}</Txt><Txt tone="warn" center>Test network. These coins are worth nothing.</Txt></View><Block>{value > 0n && <Fact name="You pay">{`${nice(value, coin.decimals)} ${coin.symbol}`}</Fact>}<Fact name="Contract">{short(ask.to)}</Fact><Fact name="From" last>{short(owner().evm)}</Fact></Block></Page></Sheet>;
}
