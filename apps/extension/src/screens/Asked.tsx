// What our website asks for, in a window of its own. The website only names the coins and the amount. The price, the fee and all
// checks are this wallet's own, and nothing happens without the owner's yes.
import { useEffect, useRef, useState } from 'react';
import { feeFor, isFree } from '../../../../packages/markets/src/fees';
import { SwapError, type ChainId, type Coin } from '../../../../packages/markets/src/types';
import { ENGINES, worth, type Step } from '../../../../packages/wallet-check/src/live/engines';
import { short } from '../../../wallet/src/net/address';
import { dollars, nice } from '../../../wallet/src/net/amount';
import { INFO, SWAPS, type Net } from '../../../wallet/src/net/networks';
import { NAMES } from '../../../wallet/src/net/says';
import { loadLive, useLive } from '../../../wallet/src/net/switch';
import { addCoin, lookUp, money, owner, refresh } from '../../../wallet/src/state/money';
import { practice, swap } from '../../../wallet/src/state/pay';
import { fresh, IMPACT, lossOf, TOLD, totalFee, usePrice } from '../../../wallet/src/state/price';
import { allow, answer, asks, LATE, refuse, take, there as stillThere, type Asked as Entry } from '../wallet/asks';
import { numberOf, type Question } from '../wallet/asked';
import { session } from '../wallet/session';
import { CoinIcon, Mark, NetIcon } from '../ui/icons';
import { Big, Btn, Chip, Fact, Main, NetFact, Note, openLink, Outcome, Page, Paid } from '../ui/kit';

type Ended = { state: 'busy' | 'done' | 'open' | 'failed'; big?: string; text?: string; id?: string; free?: boolean };
type Of<D extends Question['do']> = Entry & { what: Question & { do: D } };
/** Shows one question after the other, and stays until the owner has seen how it ended. Then the window closes itself. */
export function Asked() {
  const { list, ready } = asks.use(), [now, setNow] = useState<Entry | null>(null); useEffect(() => { if (!now && list[0]) setNow(list[0]); else if (!now && ready && !list.length) { const t = setTimeout(() => window.close(), 120); return () => clearTimeout(t); } return undefined; }, [now, list, ready]);
  // The page that asked may be closed or loaded again by now. Then nobody waits for an answer, and nothing is swapped any more.
  const [lost, setLost] = useState(''); useEffect(() => { if (!now) return; const look = () => void stillThere(now).then(ok => { if (!ok) setLost(now.key); }); look(); const t = setInterval(look, 1500); return () => clearInterval(t); }, [now]);
  if (!now) return null; const there = lost !== now.key && list.some(a => a.key === now.key && !a.dropped), close = () => { refuse(now); setNow(null); };
  return now.what.do === 'connect' ? <ConnectAsk key={now.key} ask={now} there={there} onClose={close}/> : now.what.do === 'swap' ? <SwapAsk key={now.key} ask={now as Of<'swap'>} there={there} onClose={close}/> : <TestAsk key={now.key} ask={now as Of<'test'>} there={there} onClose={close}/>;
}
const Gone = ({ onClose }: { onClose: () => void }) => <Page title="No longer needed" center foot={<Main title="Close" onClick={onClose}/>}><p className="quiet mid">{LATE}</p></Page>;
/**
 * This window opens by itself, so it can appear right under somebody who is clicking away on the website. A yes only counts
 * after a short calm: the button was there for a moment, and nobody was clicking just before.
 */
const CALM = 650;
function useCalm(ready: boolean): (run: () => void) => () => void {
  const last = useRef(Infinity); useEffect(() => { last.current = ready ? performance.now() : Infinity; }, [ready]);
  useEffect(() => { const again = () => { last.current = Math.max(last.current, performance.now()); }; window.addEventListener('focus', again); return () => window.removeEventListener('focus', again); }, []);
  return run => () => { const now = performance.now(), calm = now - last.current >= CALM; if (last.current !== Infinity) last.current = now; if (calm) run(); };
}
const host = (origin: string) => origin.replace(/^https?:\/\//, '');
function ConnectAsk({ ask, there, onClose }: { ask: Entry; there: boolean; onClose: () => void }) {
  const [done, setDone] = useState(false), [problem, setProblem] = useState<string | null>(null); useEffect(() => { if (!done) return; const t = setTimeout(onClose, 900); return () => clearTimeout(t); }, [done]);
  const calm = useCalm(!done); if (!there && !done) return <Gone onClose={onClose}/>;
  return <Page title="Connect" center foot={<><Main title="Connect" {...(done ? { done: 'Connected' } : {})} onClick={calm(() => void allow(ask).then(() => setDone(true), e => setProblem((e as Error).message)))}/><Btn title="Say no" disabled={done} onClick={onClose}/></>}><div className="x-hero" style={{ gap: 12 }}><Mark size={92} open={done}/><Big text={host(ask.origin)} size={27} room={330}/><p className="quiet">wants to use this wallet</p></div>
    <div className="x-pane"><Fact name="It can see">Your public addresses</Fact><Fact name="It can ask for">Swaps</Fact><Fact name="Without your yes" tone="up">Nothing</Fact></div>{problem && <Note tone="down">{problem}</Note>}</Page>;
}
/** Runs what was approved and tells the website how it went. `run` gets the last check before anything is signed. */
function useRun(ask: Entry) {
  const [ended, setEnded] = useState<Ended | null>(null), going = useRef(false), alive = useRef(true), n = numberOf(ask); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const show = (e: Ended | null) => { if (alive.current) setEnded(e); };
  const start = async (run: (yes: () => void) => Promise<Ended & { id: string; paid?: bigint; received?: bigint | null }>) => {
    if (going.current) return; going.current = true; let taken = false;
    try { const r = await run(() => { if (!taken && !take(ask.key)) throw new SwapError(LATE); taken = true; }); answer(ask, { do: 'done', n, id: r.id, ...(r.paid === undefined ? {} : { paid: String(r.paid) }), ...(r.received === undefined ? {} : { received: r.received === null ? null : String(r.received) }) }); show(r); }
    catch (error) {
      const e = error as { message: string; kind?: string; sent?: boolean; id?: string }; if (e.kind === 'closed' && !taken) { show(null); return; } const text = error instanceof SwapError || e.kind ? e.message : 'Something went wrong before anything was sent. Try again.';
      answer(ask, { do: 'no', n, say: text.slice(0, 400), ...(e.sent ? { sent: true as const } : {}), ...(e.id ? { id: e.id } : {}) }); show({ state: e.sent ? 'open' : 'failed', text, ...(e.id ? { id: e.id } : {}) });
    } finally { going.current = false; }
  }; return { ended, show, start };
}
const Lost = ({ end, title, chain, onClose }: { end: Ended; title: string; chain: Net; onClose: () => void }) => <Outcome title={title} {...(end.big ? { big: end.big } : {})} text={end.text} onClose={onClose} link={end.id ? () => openLink(INFO[chain].tx(end.id!)) : undefined}/>;
/** The button below the main one. It keeps its place, so nothing jumps while the swap runs. */
const Second = ({ end, chain, onClose }: { end: Ended | null; chain: Net; onClose: () => void }) => end?.state === 'done' && end.id ? <Btn title="See it on the network" icon="out" onClick={() => openLink(INFO[chain].tx(end.id!))}/> : <Btn title={end ? 'Keep this window open' : 'Say no'} disabled={!!end} onClick={onClose}/>;
const known = (chain: ChainId, id: string): Coin | undefined => { const same = (c: Coin) => c.id.toLowerCase() === id.toLowerCase(), m = money.get(); return m[chain].list.map(h => h.coin).find(same) ?? m.coins[chain].find(same) ?? ENGINES[chain].first.find(same); };
function SwapAsk({ ask, there, onClose }: { ask: Of<'swap'>; there: boolean; onClose: () => void }) {
  const w = ask.what, { chain } = w, live = useLive(), m = money.use(), { me } = session.use(), input = BigInt(w.input), [coins, setCoins] = useState<[Coin, Coin] | null>(() => { const a = known(chain, w.from), b = known(chain, w.to); return a && b ? [a, b] : null; }), [problem, setProblem] = useState<string | null>(null), [sure, setSure] = useState(false), run = useRun(ask);
  useEffect(() => { if (coins) return; let alive = true; void Promise.all([w.from, w.to].map(async id => known(chain, id) ?? await lookUp(chain, id))).then(([a, b]) => { if (alive) setCoins([a!, b!]); }, error => { if (alive) setProblem((error as Error).message); }); return () => { alive = false; }; }, []);
  // Whoever presses Swap on the website should not have to wait for the next regular look at the balance.
  const blind = !m[chain].at; useEffect(() => { if (!blind) return; const t = setInterval(() => void refresh(chain), 4000); return () => clearInterval(t); }, [blind, chain]);
  const [from, to] = (coins ?? ENGINES[chain].start).map(x => fresh(m, chain, x)) as [Coin, Coin], fee = feeFor(from.id, to.id, live.fees[chain]), free = !!live.fees[chain] && isFree(from.id, to.id), held = m[chain].of(from), { quote, error } = usePrice(chain, { from, to, input: coins ? input : null, wallet: chain === 'avalanche' ? me?.evm ?? '' : me?.solana ?? '', slippageBps: w.slippageBps, fee }, !!run.ended);
  const native = m[chain].list.find(h => h.coin.native)?.coin ?? m.coins[chain].find(x => x.native), lost = quote ? lossOf(quote) : null, steep = lost !== null && lost > IMPACT.stop, whole = quote ? totalFee(quote, native) : null, strange = !!coins && !to.verified, open = (SWAPS as readonly string[]).includes(chain) && live.swaps[chain];
  const why = !open ? 'Swaps open soon' : problem || error ? 'No price' : !quote ? 'Getting the best price' : !m[chain].at ? 'Looking at your balance' : held < input ? `Not enough ${from.symbol}` : quote.problem ? 'Cannot swap yet' : (steep || strange) && !sure ? 'Confirm it first' : null, calm = useCalm(why === null);
  const end = run.ended, busy = end?.state === 'busy', done = end?.state === 'done'; if (end && !busy && !done) return <Lost end={end} title={end.state === 'open' ? 'Not confirmed yet' : 'Not swapped'} chain={chain} onClose={onClose}/>;
  if (!there && !end) return <Gone onClose={onClose}/>;
  const go = () => run.start(async yes => {
    if (!quote) throw new SwapError('There is no price right now. Try again.'); if (!(await loadLive(true)).swaps[chain]) throw new SwapError('Swaps are switched off at the moment. Nothing was sent.'); if (!to.verified || chain === 'avalanche' && !known(chain, to.id)) addCoin(chain, to);
    const big = `${nice(quote.output, to.decimals)} ${to.symbol}`, r = await swap(quote, fee, (s: Step) => { yes(); if (s === 'sending') answer(ask, { do: 'sent', n: w.n }); run.show({ state: 'busy', big, text: `${TOLD[s]}…` }); });
    return { state: 'done', big: r.received ? `${nice(r.received, to.decimals)} ${to.symbol}` : big, text: '', id: r.id, paid: r.paid ?? quote.input, received: r.received ?? null, free };
  });
  return <Page title={busy ? 'Swapping' : done ? 'Swapped' : 'Your website asks'} foot={<><Main title={busy ? end?.text ?? 'Swapping…' : why ?? 'Swap'} busy={busy} {...(done ? { done: 'Swapped' } : {})} disabled={!end && why !== null} onClick={done ? onClose : calm(() => void go())}/><Second end={end} chain={chain} onClose={onClose}/></>}>
    <div className="x-hero" style={{ paddingTop: 20 }}><div style={{ display: 'flex', gap: 10, marginBottom: 6 }}><CoinIcon coin={from} size={50}/><CoinIcon coin={to} size={50}/></div><p className="quiet num">{coins ? `Swap ${nice(input, from.decimals)} ${from.symbol} for about` : 'Looking up the coins'}</p><Big size={32} text={done && end?.big ? end.big : quote && coins ? `${nice(quote.output, to.decimals)} ${to.symbol}` : '…'}/><p className="muted num">{quote?.outputUsd ? dollars(quote.outputUsd) : quote && to.price ? dollars(worth(to, quote.output)) : ' '}</p></div>
    {done && <Paid {...(end?.free ? { by: 'Paid by error402' } : {})}/>}{(problem ?? error) && <Note tone="down">{problem ?? error}</Note>}{quote?.problem && <Note tone="warn">{quote.problem}</Note>}
    {quote && lost !== null && lost > IMPACT.warn && <Note tone={steep ? 'down' : 'warn'}><strong>{`You lose ${(lost * 100).toFixed(1)}% on this swap`}</strong></Note>}{coins?.filter(x => !x.verified).map(x => <Note key={x.id} tone="warn">{`${x.symbol} is on no list of checked coins. Only swap it if you know it.`}</Note>)}
    {quote && (steep || strange) && <div className="x-chips mid"><Chip title={sure ? 'Understood' : 'I want this anyway'} icon={sure ? 'check' : 'warn'} on={sure} onClick={() => setSure(!sure)}/></div>}
    {quote && coins && <div className="x-pane"><Fact name="You pay">{`${nice(input, from.decimals)} ${from.symbol}`}</Fact><Fact name="You get at least">{`${nice(quote.minimum, to.decimals)} ${to.symbol}`}</Fact><Fact name="Total fee" tone={free ? 'up' : ''}>{whole !== null ? dollars(whole) : quote.feeBps ? `${quote.feeBps / 100}% + network` : 'Network fee only'}</Fact><NetFact net={chain}/><Fact name="Website">{host(ask.origin)}</Fact></div>}</Page>;
}
function TestAsk({ ask, there, onClose }: { ask: Of<'test'>; there: boolean; onClose: () => void }) {
  const w = ask.what, run = useRun(ask), title = NAMES.get(w.data.slice(0, 10) as `0x${string}`) ?? 'Use a contract', coin = INFO.zksys.coin, value = BigInt(w.value), calm = useCalm(true);
  const end = run.ended, busy = end?.state === 'busy', done = end?.state === 'done'; if (end && !busy && !done) return <Lost end={{ ...end, big: title }} title={end.state === 'open' ? 'Not confirmed yet' : 'Not sent'} chain="zksys" onClose={onClose}/>;
  if (!there && !end) return <Gone onClose={onClose}/>;
  const go = () => run.start(async yes => { const id = await practice(w, title, () => { yes(); run.show({ state: 'busy' }); }, i => answer(ask, { do: 'sent', n: w.n, id: i })); return { state: 'done', id }; });
  return <Page title={busy ? 'Sending' : done ? 'Done' : 'Your website asks'} center foot={<><Main title={busy ? 'Sending…' : 'Approve'} busy={busy} {...(done ? { done: 'Approved' } : {})} onClick={done ? onClose : calm(() => void go())}/><Second end={end} chain="zksys" onClose={onClose}/></>}><div className="x-hero" style={{ gap: 11, padding: '12px 0' }}><NetIcon net="zksys" size={54}/><strong className="wide" style={{ fontSize: 24, lineHeight: 1.15 }}>{title}</strong><p className="warn">Test network. These coins are worth nothing.</p></div><div className="x-pane">{value > 0n && <Fact name="You pay">{`${nice(value, coin.decimals)} ${coin.symbol}`}</Fact>}<Fact name="Contract">{short(w.to)}</Fact><Fact name="From">{short(owner().evm)}</Fact><Fact name="Website">{host(ask.origin)}</Fact></div></Page>;
}
