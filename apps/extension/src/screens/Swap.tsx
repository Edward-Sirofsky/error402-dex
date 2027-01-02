// Swapping. The price, the checks and the sending all come from the website's own engine, so all three always behave the same.
import { useEffect, useRef, useState } from 'react';
import { feeFor, isFree } from '../../../../packages/markets/src/fees';
import { SwapError, type ChainId, type Coin, type Quote } from '../../../../packages/markets/src/types';
import { ENGINES, worth, type Step } from '../../../../packages/wallet-check/src/live/engines';
import { dollars, have, nice, plain, price, readAmount } from '../../../wallet/src/net/amount';
import { INFO, SWAPS } from '../../../wallet/src/net/networks';
import { loadLive, useAnswered, useLive } from '../../../wallet/src/net/switch';
import { addCoin, money } from '../../../wallet/src/state/money';
import { swap } from '../../../wallet/src/state/pay';
import { fresh, IMPACT, lossOf, TOLD, totalFee, usePrice } from '../../../wallet/src/state/price';
import { session } from '../wallet/session';
import { CoinIcon, Icon, Mark, NetIcon } from '../ui/icons';
import { asAmount, Chip, Fact, fit, Group, List, Main, Note, openLink, Outcome, Page, Paid, Row, useFonts } from '../ui/kit';
import { CoinPage } from './Coin';
import { PickSwap } from './Coins';
import { Stay } from './Send';

/** How long the tick stays before the page is ready for the next swap. */
const TICK = 1900;
type Result = { state: 'busy' | 'done' | 'open' | 'failed'; quote: Quote; text?: string; id?: string; got?: bigint | null };
export function Swap({ start, head }: { start?: { chain: ChainId; coin?: Coin | undefined } | undefined; head: React.ReactNode }) {
  const m = money.use(), live = useLive(), answered = useAnswered(), { me } = session.use(), [chain, setChain] = useState<ChainId>(start?.chain ?? SWAPS[0]!), engine = ENGINES[chain]; useFonts();
  const [paying, setFrom] = useState<Coin>(start?.coin ?? engine.start[0]), [getting, setTo] = useState<Coin>(start?.coin?.id === engine.start[1].id ? engine.start[0] : engine.start[1]), [typed, setTyped] = useState(''), [view, setView] = useState<'from' | 'to' | 'slip' | 'fee' | null>(null), [slip, setSlip] = useState<number | null>(null), [looking, setLooking] = useState<Coin | null>(null), [sure, setSure] = useState(false), [step, setStep] = useState<Step>('checking'), [result, setResult] = useState<Result | null>(null), [bill, setBill] = useState<{ got: string; paid: string; id: string; free: boolean; chain: ChainId } | null>(null), [turns, setTurns] = useState(0);
  const alive = useRef(true), going = useRef(false), box = useRef<HTMLInputElement>(null); useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const from = fresh(m, chain, paying), to = fresh(m, chain, getting), wallet = chain === 'avalanche' ? me?.evm ?? '' : me?.solana ?? '', open = live.swaps[chain], free = !!live.fees[chain] && isFree(from.id, to.id), fee = feeFor(from.id, to.id, live.fees[chain]);
  const held = m[chain].of(from), input = readAmount(typed, from.decimals), busy = result?.state === 'busy', done = result?.state === 'done', still = busy || done, short = !still && input !== null && input > held, { quote, error } = usePrice(chain, { from, to, input, wallet, slippageBps: slip, fee }, !!result || view === 'from' || view === 'to');
  const over = () => { setResult(null); setTyped(''); }; useEffect(() => { if (!done) return; const t = setTimeout(over, TICK); return () => clearTimeout(t); }, [done]); useEffect(() => { if (typed && !still) setBill(null); }, [typed]);
  useEffect(() => { setSure(false); }, [from.id, to.id, typed]);
  const native = m[chain].list.find(h => h.coin.native)?.coin ?? m.coins[chain].find(x => x.native), lost = quote ? lossOf(quote) : null, steep = lost !== null && lost > IMPACT.stop, whole = quote ? totalFee(quote, native) : null;
  const noFee = chain === 'avalanche' && !!quote?.networkFee && m.avalanche.of(engine.start[0]) < BigInt(Math.ceil(quote.networkFee * 1e18)) + (from.native ? quote.input : 0n);
  const go = (n: ChainId) => { if (n === chain) return; setChain(n); setFrom(ENGINES[n].start[0]); setTo(ENGINES[n].start[1]); setTyped(''); setSlip(null); };
  const share = (half: boolean) => { const most = from.native ? held > engine.reserve ? held - engine.reserve : 0n : held, n = half && held / 2n < most ? held / 2n : most; setTyped(n > 0n ? plain(n, from.decimals) : ''); };
  const turn = () => { setTurns(n => n + 1); setFrom(to); setTo(from); setTyped(quote ? plain(quote.output, to.decimals) : ''); };
  const pick = (coin: Coin) => { if (view === 'from') { if (coin.id === to.id) setTo(from); setFrom(coin); setTyped(''); } else { if (coin.id === from.id) setFrom(to); setTo(coin); } setView(null); };
  const stables = () => { const list = [...m[chain].list.map(h => h.coin), ...m.coins[chain], ...engine.first], a = list.find(x => x.symbol === 'USDC'), b = list.find(x => x.symbol === 'USDT'); if (a && b) { setFrom(a); setTo(b); setTyped(''); box.current?.focus(); } };
  async function run() {
    if (!quote || going.current) return; going.current = true; const covers = free;
    try {
      // The switch is asked once more, so that swaps can be stopped at any moment, also in wallets that are already open.
      if (!(await loadLive(true)).swaps[chain]) throw new SwapError('Swaps are switched off at the moment. Nothing was sent.');
      if (!to.verified || chain === 'avalanche' && !m.avalanche.list.some(h => h.coin.id === to.id)) addCoin(chain, to);
      setStep('checking'); const r = await swap(quote, fee, s => { if (alive.current) { setStep(s); setResult(old => old ?? { state: 'busy', quote }); } }); if (alive.current) { setBill({ got: `${r.received ? '' : 'about '}${nice(r.received ?? quote.output, to.decimals)} ${to.symbol}`, paid: `${nice(quote.input, from.decimals)} ${from.symbol}`, id: r.id, free: covers, chain }); setResult({ state: 'done', quote, id: r.id, got: r.received }); }
    } catch (error) { const e = error as { message: string; kind?: string; sent?: boolean; id?: string }; if (!alive.current) return; if (e.kind === 'closed') { setResult(null); return; } setResult({ state: e.sent ? 'open' : 'failed', quote, text: error instanceof SwapError || e.kind ? e.message : 'Something went wrong before anything was sent. Try again.', ...(e.id ? { id: e.id } : {}) }); }
    finally { going.current = false; }
  }
  if (looking) return <CoinPage net={chain} coin={looking} amount={m[chain].of(looking)} onBack={() => setLooking(null)} actions={<Main title={`Swap to ${looking.symbol}`} onClick={() => { const x = looking; setLooking(null); if (x.id === from.id) setFrom(to); setTo(x); }}/>}/>;
  if (view === 'from' || view === 'to') return <PickSwap title={view === 'from' ? 'Pay with' : 'Receive'} chain={chain} onPick={pick} onBack={() => setView(null)}/>;
  const auto = chain === 'solana' ? 'Auto' : '0.5%';
  if (view === 'slip') return <Page title="Slippage" onBack={() => setView(null)} foot={<Main title="Done" onClick={() => setView(null)}/>}><p className="quiet">How much worse the price may get while your swap is on its way. If it gets worse than that, nothing is swapped.</p><div className="x-chips">{([null, ...(chain === 'solana' ? [50, 100, 300] : [10, 100, 300])] as const).map(v => <Chip key={v ?? 'auto'} title={v === null ? auto : `${v / 100}%`} on={slip === v} onClick={() => setSlip(v)}/>)}</div>{(slip ?? 0) > 200 && <Note tone="warn">With this much room, others can profit from your swap.</Note>}</Page>;
  if (view === 'fee' && quote) return <Page title="Total fee" onBack={() => setView(null)} foot={<Main title="Done" onClick={() => setView(null)}/>}><div className="x-pane"><Fact name="Swap fee" tone={free ? 'up' : ''}>{free ? 'No fee, sponsored by error402' : `${quote.feeBps / 100}%`}</Fact><Fact name="Network">{quote.networkFee === null ? 'Paid for you' : `About ${quote.networkFee.toLocaleString('en-US', { maximumSignificantDigits: 2 })} ${engine.start[0].symbol}`}</Fact><Fact name="You get at least">{`${nice(quote.minimum, to.decimals)} ${to.symbol}`}</Fact><Fact name="Best price from">{quote.via}</Fact></div></Page>;
  if (result && !still) return <Outcome title={result.state === 'open' ? 'Not confirmed yet' : 'Not swapped'} big={`${nice(result.quote.output, result.quote.to.decimals)} ${result.quote.to.symbol}`} text={result.text} onClose={() => setResult(null)} link={result.id ? () => openLink(INFO[chain].tx(result.id!)) : undefined}/>;
  const coins = m.coins[chain].filter(x => x.price !== null && !engine.quiet.includes(x.id)).slice(0, 10);
  const main = !open ? answered ? 'Swaps open soon' : 'Enter an amount' : !input ? 'Enter an amount' : short ? `Not enough ${from.symbol}` : error ? 'No price' : !quote ? 'Getting the best price' : quote.problem ? 'Cannot swap yet' : noFee ? 'Not enough AVAX for the fee' : steep && !sure ? 'Confirm the loss first' : null;
  const token = (coin: Coin, side: 'from' | 'to') => <button type="button" className="x-pick" disabled={still} aria-label={`${side === 'from' ? 'Pay with' : 'Receive'} ${coin.symbol}. Change coin`} onClick={() => setView(side)}><CoinIcon coin={coin.icon ? coin : m.coins[chain].find(x => x.id === coin.id) ?? coin} size={28}/>{coin.symbol.slice(0, 9)}<span className="muted"><Icon name="down" size={14} weight={2.2}/></span></button>;
  const sum = (coin: Coin, amount: bigint | null | undefined, known: number | null | undefined) => known ? dollars(known) : amount && coin.price ? dollars(worth(coin, amount)) : ' ', out = quote ? nice(done && result.got || quote.output, to.decimals) : input && !error ? '…' : '0';
  return <Page nav head={head}>
    <div className="x-chips" style={{ justifyContent: 'space-between' }}><div className="x-chips">{SWAPS.map(n => <Chip key={n} title={INFO[n].name} on={n === chain} disabled={still} lead={<NetIcon net={n}/>} onClick={() => go(n)}/>)}</div><Chip icon="gear" title={slip === null ? auto : `${slip / 100}%`} disabled={still} onClick={() => setView('slip')}/></div>
    <div className="x-pane x-stack" style={{ padding: 9, gap: 9 }}><div className="x-stack" style={{ position: 'relative', gap: 6 }}>
      <div className="x-well x-side"><div style={{ minHeight: 26 }}><span className="small medium quiet">You pay</span>{held > 0n && !still && <span style={{ display: 'flex', gap: 5 }}><button type="button" className="x-mini" onClick={() => share(true)}>Half</button><button type="button" className="x-mini" onClick={() => share(false)}>Max</button></span>}</div>
        <div><input ref={box} className={`x-sum wide num ${short ? 'down' : ''}`} style={{ fontSize: fit(typed, 32, 176) }} inputMode="decimal" autoComplete="off" autoFocus readOnly={still} placeholder="0" aria-label={`Amount of ${from.symbol} to pay`} value={typed} onChange={e => setTyped(asAmount(e.target.value, from.decimals, typed))}/>{token(from, 'from')}</div><div className="small muted num"><span>{sum(from, input, quote?.inputUsd)}</span><span>{`You have ${have(held, from.decimals)}`}</span></div></div>
      <button type="button" className="x-turn" aria-label="Swap the other way round" disabled={still} onClick={turn}><span style={{ display: 'grid', transform: `rotate(${turns * 180}deg)`, transition: 'transform .42s cubic-bezier(.2,.9,.2,1)' }}><Icon name="swap" size={20}/></span></button>
      <div className="x-well x-side"><div style={{ minHeight: 26 }}><span className="small medium quiet">You receive</span></div><div><strong className={`x-sum wide num ${quote ? '' : 'muted'}`} style={{ fontSize: fit(out, 32, 176), lineHeight: '42px' }}>{out}</strong>{token(to, 'to')}</div><div className="small muted num"><span className={lost !== null && lost > IMPACT.warn ? 'down' : ''}>{quote ? `${sum(to, quote.output, quote.outputUsd)}${lost !== null && lost > .001 ? `  −${(lost * 100).toFixed(2)}%` : ''}` : ' '}</span><span>{`You have ${have(m[chain].of(to), to.decimals)}`}</span></div></div></div>
      {!still && <>{error && input && <Note tone="down">{error}</Note>}{quote?.problem && <Note tone="warn">{quote.problem}</Note>}
        {quote && lost !== null && lost > IMPACT.warn && <Note tone={steep ? 'down' : 'warn'}><strong>{`You lose ${(lost * 100).toFixed(1)}% on this swap`}</strong><span className="small quiet">{steep ? 'There is too little of this coin for sale at this size. Try a smaller amount.' : 'A smaller amount usually gets a better price.'}</span>{steep && <span><Chip title={sure ? 'Understood' : 'Swap anyway'} icon={sure ? 'check' : 'warn'} on={sure} onClick={() => setSure(!sure)}/></span>}</Note>}
        {quote && [from, to].filter(x => !x.verified).map(x => <Note key={x.id} tone="warn">{`${x.symbol} is on no list of checked coins. Only swap it if you know it.`}</Note>)}</>}
      {quote && <button type="button" className="x-fact x-rise" style={{ minHeight: 38, padding: '5px 8px' }} disabled={still} onClick={() => setView('fee')}><span>Total fee</span><span className={`num ${free ? 'up' : ''}`}>{whole !== null ? dollars(whole) : quote.feeBps ? `${quote.feeBps / 100}% + network` : 'Network fee only'}{!still && <span className="muted"><Icon name="next" size={14}/></span>}</span></button>}
      <Main title={busy ? `${TOLD[step]}…` : main ?? `Swap ${from.symbol} for ${to.symbol}`} busy={busy} {...(done ? { done: 'Swapped' } : {})} disabled={!still && main !== null} onClick={() => { if (done) over(); else void run(); }}/>
      {busy && (document.documentElement.dataset.in === 'popup' ? <Stay/> : <p className="small quiet mid">Activity shows how it ends.</p>)}
      {bill && <div className="x-rise" style={{ display: 'grid', gap: 8, padding: '0 6px 4px' }}>{bill.free && <Paid by="Paid by error402"/>}<div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10 }}><span style={{ flex: 1, minWidth: 0 }}><strong className="num">{`You got ${bill.got}`}</strong><br/><small className="muted num">{`For ${bill.paid}`}</small></span><Chip icon="out" title="See it" onClick={() => openLink(INFO[bill.chain].tx(bill.id))}/></div></div>}
      {free && !still && main === null && <p className="small medium up mid">No fee. Sponsored by error402</p>}</div>
    {!typed && !bill && live.fees[chain] && !free && <button type="button" className="x-pane x-row" onClick={stables}><Mark size={34}/><span className="t"><strong>No fee on stablecoin swaps</strong><small>Sponsored by error402</small></span><span className="muted"><Icon name="next" size={16}/></span></button>}
    {coins.length > 0 && <><Group>Coins</Group><List>{coins.map(x => <Row key={x.id} lead={<CoinIcon coin={x} size={38}/>} title={x.symbol} sub={x.name} end={price(x.price!)} endSub={x.change === null ? undefined : `${x.change >= 0 ? '+' : '−'}${Math.abs(x.change).toFixed(2)}%`} subTone={(x.change ?? 0) >= 0 ? 'up' : 'down'} onClick={() => setLooking(x)}/>)}</List></>}
  </Page>;
}
