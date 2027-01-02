// The swap page of the main networks: coins on the left, the chart in the middle, the swap on the right.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadHistory, PERIODS, SOURCES, type History, type Period } from '../../../markets/src/charts';
import { bpsFor, feeFor, isFree } from '../../../markets/src/fees';
import type { Live } from '../../../markets/src/live';
import { readSwapLink } from '../../../markets/src/swap-link';
import { SwapError, type Coin, type Fee, type Quote } from '../../../markets/src/types';
import { DOLLAR, most, measured, sponsorFor, type Sponsor } from '../../../sponsors/src/rules';
import { CandleChart, priceDigits } from '../MarketChart';
import { passFields } from '../pass';
import { amount } from '../wallet';
import { spent } from '../spent';
import { brief, CoinIcon, CoinPicker, dollars } from './CoinPicker';
import { counted, units, worth, type Balances, type Engine, type Moved, type Result, type Step, type Wallet } from './engines';
import { swaps, type OpenSwap } from './open-swap';
import { HOUSE, PaidButton, TotalFee } from './Sponsored';
import { calm, PLAYED, SwapBox, type Moment, type Slide, type Trip } from './SwapBox';
import { sponsorLink } from './sponsor-link';
import { holdFee, keepRequest, releaseFee, reportSwap, useOffer } from './sponsors';
import { SponsorSheet } from './SponsorSheet';
import { loadLive, useAnswered } from './switch';

const STABLE = new Set(['USDC', 'USDT', 'USDt', 'PYUSD', 'USDS', 'USD1', 'EURC', 'DAI']);
/** A coin was pressed on the left. Coins that people pay with go on the paying side and all others on the receiving side, so the ticket always follows the press. */
export function pairFor(coin: Coin, from: Coin, to: Coin, start: [Coin, Coin]): [Coin, Coin] {
  if (coin.id === from.id) return [from, to]; if (!coin.native && !STABLE.has(coin.symbol)) return [from, coin]; if (coin.id === to.id) return [coin, from];
  // One stablecoin for another is rarely what somebody wants, so the other side keeps the coin that is not one.
  return [coin, STABLE.has(coin.symbol) ? [to, from].find(c => !STABLE.has(c.symbol)) ?? start[0] : to];
}
/** The exact decimal text of an amount, for the input field. */
export function plain(n: bigint, decimals: number): string { const t = n.toString().padStart(decimals + 1, '0'), whole = t.slice(0, t.length - decimals), rest = decimals ? t.slice(-decimals).replace(/0+$/, '') : ''; return rest ? `${whole}.${rest}` : whole; }
export const IMPACT = { warn: 0.03, stop: 0.1 };
/** Loss compared with the market price, or what the router says when a price is missing. */
export const loss = (q: Quote): number | null => q.inputUsd && q.outputUsd ? Math.max(0, 1 - q.outputUsd / q.inputUsd) : q.impact;
const percent = (v: number) => v < 0.0001 ? 'Under 0.01%' : `${(v * 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
const STEPS: Record<Step, string> = { checking: 'Checking this swap…', allowing: 'Allow this amount in your wallet…', signing: 'Confirm in your wallet…', sending: 'Sending…' };

// A page that nobody touches for a while stops asking for prices. A swap always gets a fresh one before it is sent.
const IDLE = 180_000; let touched = Date.now(); if (typeof window !== 'undefined') for (const sign of ['pointermove', 'pointerdown', 'keydown', 'scroll', 'focus']) window.addEventListener(sign, () => { touched = Date.now(); }, { passive: true, capture: true });
function usePrice(engine: Engine, ask: { from: Coin; to: Coin; input: bigint | null; wallet?: string; slippageBps: number | null; fee: Fee | null }, paused: boolean) {
  const { from, to, input, wallet, slippageBps, fee } = ask, key = input ? [from.id, to.id, input, wallet ?? '', slippageBps ?? 'auto', fee?.bps ?? 0].join('|') : '', [state, setState] = useState<{ key: string; quote?: Quote; error?: string }>({ key: '' }), [loading, setLoading] = useState(false), [again, setAgain] = useState(0);
  const latest = useRef(ask); latest.current = ask; const stopped = useRef(paused); stopped.current = paused;
  useEffect(() => {
    if (!key) { setState({ key: '' }); setLoading(false); return; }
    let alive = true, timer: ReturnType<typeof setTimeout>;
    const rests = () => stopped.current || document.hidden || Date.now() - touched > IDLE;
    const load = async () => {
      if (!alive) return;
      if (!rests()) {
        setLoading(true);
        let final = false; const onRough = (quote: Quote) => { if (alive && !final && !stopped.current) setState(old => old.key === key && old.quote ? old : { key, quote }); };
        try { const quote = await engine.quote({ ...latest.current, input: latest.current.input!, onRough }); final = true; if (alive && !stopped.current) setState({ key, quote }); }
        // An old price is taken off the screen when it cannot be refreshed: nobody should agree to it.
        catch (error) { final = true; if (alive && !stopped.current) setState({ key, error: (error as Error).message }); }
        finally { if (alive) setLoading(false); }
      }
      timer = setTimeout(load, rests() ? 1000 : engine.every);
    };
    timer = setTimeout(load, 320); return () => { alive = false; clearTimeout(timer); };
  }, [key, engine, again, fee?.bps]);
  const mine = state.key === key ? state : { key }; return { quote: mine.quote, error: mine.error, loading: loading || (!!key && !mine.quote && !mine.error), retry: useCallback(() => setAgain(n => n + 1), []) };
}
/** Follows swaps whose outcome is not known yet, also after the page was closed and opened again. */
function useOpen(engine: Engine, wallet: string | undefined, busy: boolean, onSettled: (text: string) => void) {
  const [list, setList] = useState<OpenSwap[]>([]), [unclear, setUnclear] = useState(false), told = useRef(onSettled); told.current = onSettled;
  const look = useCallback(() => setList(wallet ? swaps.of(engine.chain, wallet) : []), [engine, wallet]);
  useEffect(look, [look, busy]);
  const first = busy ? undefined : list[0];
  useEffect(() => {
    if (!first) { setUnclear(false); return; } let alive = true, timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      const state = await engine.settle(first).catch(() => 'waiting' as const); if (!alive) return;
      if (state === 'unclear') { setUnclear(true); timer = setTimeout(check, 15_000); return; }
      if (state === 'waiting') { timer = setTimeout(check, 4000); return; }
      if (first.hold) { if (state === 'done' && first.id) void reportSwap(first.hold, first.id); else releaseFee(first.hold); }
      if (state === 'done' && first.id) spent.add({ kind: engine.chain, id: first.id, wallet: first.wallet });
      swaps.drop(first.key); look(); told.current(state === 'done' ? `Your swap of ${first.label} went through.` : state === 'failed' ? `Your swap of ${first.label} failed. You still have your coins.` : `Your swap of ${first.label} never reached the network. You still have your coins.`);
    };
    timer = setTimeout(check, 600); return () => { alive = false; clearTimeout(timer); };
  }, [first?.key, first?.id, engine, look]);
  return { first, unclear, look, forget: () => { if (first) swaps.drop(first.key); setUnclear(false); look(); } };
}

/** `away` is true while the wallet window is open over this page. */
export function SwapDesk({ engine, live, wallet, look, onConnect, away = false }: { engine: Engine; live: Live; wallet: Wallet | null; look: string; onConnect: () => void; away?: boolean }) {
  const [coins, setCoins] = useState<Coin[]>(engine.first), [listError, setListError] = useState(''), [from, setFrom] = useState(engine.start[0]), [to, setTo] = useState(engine.start[1]), [text, setText] = useState('');
  const [slip, setSlip] = useState<number | null>(null), [custom, setCustom] = useState(''), [settings, setSettings] = useState(false), [picking, setPicking] = useState<'from' | 'to' | null>(null), [pane, setPane] = useState<'swap' | 'chart'>('swap'), [sure, setSure] = useState(false);
  const [step, setStep] = useState<Step | null>(null), [problem, setProblem] = useState(''), [news, setNews] = useState(''), [done, setDone] = useState<Moment | null>(null), [trip, setTrip] = useState<Trip | null>(null), [fresh, setFresh] = useState(false), [seen, setSeen] = useState(''), details = useRef<HTMLDivElement>(null), folding = useRef<{ timer?: ReturnType<typeof setTimeout>; fold?: Animation }>({});
  const [told, setHeld] = useState<Balances | null>(null), [moved, setMoved] = useState<Moved | null>(null), held = told && counted(told, moved), [heldError, setHeldError] = useState(''), [tick, setTick] = useState(0), busy = step !== null, answered = useAnswered(), open = live.swaps[engine.chain], barred = !open && live.barred && engine.chain === 'avalanche', address = wallet?.address;
  const [linked, setLinked] = useState(''), [sponsoring, setSponsoring] = useState(false), mounted = useRef(true); useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const { offer, load: loadOffer } = useOffer(engine.chain === 'avalanche', address), extra = useRef<Coin[]>([]); extra.current = offer.sponsors.map(s => s.coin); const sponsored = extra.current.map(c => c.id).join();
  const chosenNow = useRef<Coin[]>([]); chosenNow.current = [from, to];
  // Fresh prices replace the ones on screen, for the chosen coins as well.
  useEffect(() => {
    let alive = true; const load = () => engine.popular(extra.current).then(async list => {
      if (!alive || !list.length) return; setCoins(list); setListError(''); const renew = (from: Coin[]) => { const fresh = (c: Coin) => from.find(l => l.id === c.id) ?? c; setFrom(fresh); setTo(fresh); }; renew(list);
      // A coin that was found by searching is not in the list, so its price is asked for on its own.
      const others = chosenNow.current.filter(c => !list.some(l => l.id === c.id)); if (!others.length) return; const found = (await Promise.all(others.map(c => engine.search(c.id).catch(() => [])))).flat(); if (alive) renew(found);
    }, error => { if (alive) setListError((error as Error).message); });
    void load(); const timer = setInterval(() => { if (!document.hidden) void load(); }, 60_000); return () => { alive = false; clearInterval(timer); };
  }, [engine, sponsored]);
  const also = useRef<Coin[]>([]); also.current = [...new Map([...coins, from, to].map(c => [c.id, c])).values()];
  useEffect(() => {
    setHeldError(''); if (!address) { setHeld(null); return; } let alive = true;
    const load = () => engine.balances(address, also.current).then(b => { if (alive) { setHeld(b); setHeldError(''); } }, error => { if (alive) setHeldError((error as Error).message); });
    void load(); const timer = setInterval(() => { if (!document.hidden) void load(); }, 30_000); return () => { alive = false; clearInterval(timer); };
  }, [address, engine, tick, from.id, to.id]);

  const entered = useMemo((): { input: bigint | null; error: string } => { if (!text.trim()) return { input: null, error: '' }; try { return { input: amount(text, from.decimals), error: '' }; } catch (error) { return { input: null, error: (error as Error).message }; } }, [text, from.decimals]);
  // The 402 app makes the whole swap itself, so a sponsor cannot pay for it from here.
  // A sponsor pays the fee as long as the whole swap fits into what is left for this wallet today. A swap is covered in full or not at all.
  const match = wallet?.phone ? null : sponsorFor(offer.sponsors, from.id, to.id), asked = `${from.id}|${to.id}|${entered.input}`, [worthOf, setWorthOf] = useState<{ asked: string; usd: number } | null>(null);
  const rates = live.fees[engine.chain], normal = feeFor(from.id, to.id, rates), house = !!rates && isFree(from.id, to.id) ? HOUSE : null, bps = bpsFor(from.id, to.id, offer);
  const over = !!match && worthOf?.asked === asked && worthOf.usd * DOLLAR > most(match, bps), sponsor = over ? null : match, payer = sponsor ?? house, fee = sponsor ? null : normal;
  const { quote, error: noPrice, loading, retry } = usePrice(engine, { from, to, input: barred ? null : entered.input, wallet: address, slippageBps: slip, fee }, busy || fresh || picking !== null);
  useEffect(() => { if (!quote || !match) return; const usd = measured(from.id, to.id) === 'from' ? quote.inputUsd : quote.outputUsd && quote.outputUsd * 10_000 / (10_000 - quote.ourFeeBps); if (usd) setWorthOf({ asked, usd }); }, [quote]);
  const settled = useCallback((message: string) => { setNews(message); setTick(n => n + 1); }, []), earlier = useOpen(engine, address, busy, settled);
  const balance = held?.of(from), short = balance !== undefined && entered.input !== null && entered.input > balance, lost = quote ? loss(quote) : null, steep = lost !== null && lost > IMPACT.stop;
  const native = held && coins.find(c => c.native), noFee = !!held && !!native && !!quote?.networkFee && engine.chain === 'avalanche' && held.of(native) < BigInt(Math.ceil(quote.networkFee * 1e18)) + (from.native ? quote.input : 0n);
  useEffect(() => { setSure(false); }, [from.id, to.id, entered.input]);
  // A private link opens its own request. The key leaves the address at once, so it is not shared by accident.
  useEffect(() => { const arrive = () => { const key = engine.chain === 'avalanche' ? sponsorLink() : null; if (!key) return; keepRequest({ key }); history.replaceState(null, '', location.pathname); setSponsoring(true); }; arrive(); window.addEventListener('hashchange', arrive); return () => window.removeEventListener('hashchange', arrive); }, [engine]);
  const stay = () => { clearTimeout(folding.current.timer); folding.current.fold?.cancel(); folding.current = {}; setFresh(false); };
  /** After a swap: the numbers stay for a moment, then the details fold away and the ticket is empty again. */
  const clear = () => {
    const over = () => { folding.current = {}; if (mounted.current) { setFresh(false); setText(''); } }; if (calm()) { over(); return; } setFresh(true);
    folding.current.timer = setTimeout(() => {
      const el = details.current; if (!mounted.current || !el || typeof el.animate !== 'function') { over(); return; } const { height, marginTop, marginBottom, paddingTop, paddingBottom } = getComputedStyle(el);
      const fold = el.animate([{ height, marginTop, marginBottom, paddingTop, paddingBottom, opacity: 1, overflow: 'hidden' }, { height: '0px', marginTop: '0px', marginBottom: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0, overflow: 'hidden' }], { duration: 420, easing: 'cubic-bezier(.5,0,.1,1)', fill: 'forwards' }); folding.current.fold = fold; fold.onfinish = over;
    }, PLAYED);
  };
  const reset = () => { stay(); setProblem(''); setNews(''); setDone(null); setLinked(''); };
  // A swap that an agent put into a link: two coins and an amount. It only fills in the form, and never while a swap is running.
  useEffect(() => {
    if (engine.chain !== 'avalanche' || busy) return; let turn = 0;
    const find = async (id: string) => { const same = (c: Coin) => c.id.toLowerCase() === id.toLowerCase(); return also.current.find(same) ?? (await engine.search(id)).find(same); };
    const arrive = async () => {
      const link = readSwapLink(location.hash); if (!link) return; history.replaceState(null, '', location.pathname); const mine = ++turn; reset(); setPicking(null); setPane('swap');
      if (!link.ask) { setProblem('This swap link is broken, so nothing was filled in.'); return; }
      setLinked('Filling in the swap from your link…'); const [a, b] = await Promise.all([find(link.ask.from), find(link.ask.to)]).catch(() => []); if (mine !== turn) return;
      if (!a || !b) { setLinked(''); setProblem('The coins in this link did not load, so nothing was filled in. Open the link again.'); return; }
      setSeen(''); setFrom(a); setTo(b); setText(link.ask.amount); setLinked('Filled in from a link. Check the coins and the amount before you approve.');
    };
    const run = () => void arrive(); run(); window.addEventListener('hashchange', run); return () => { turn = -1; window.removeEventListener('hashchange', run); };
  }, [engine, busy]);
  const pick = (coin: Coin) => { reset(); setSeen(''); if (picking === 'from') { if (coin.id === to.id) setTo(from); setFrom(coin); setText(''); } else { if (coin.id === from.id) setFrom(to); setTo(coin); } setPicking(null); };
  const turn = (fields: Element | null) => { reset(); setFrom(to); setTo(from); setText(quote ? plain(quote.output, to.decimals) : ''); requestAnimationFrame(() => passFields(fields)); };
  const part = (share: 2n | 1n) => { if (balance === undefined) return; const most = from.native ? balance > engine.reserve ? balance - engine.reserve : 0n : balance; reset(); setText(plain(share === 2n ? (balance / 2n < most ? balance / 2n : most) : most, from.decimals)); };
  const chosen = (coin: Coin) => { reset(); setSeen(coin.id); const [a, b] = pairFor(coin, from, to, engine.start); if (a.id !== from.id) setText(''); setFrom(a); setTo(b); };
  async function swap() {
    if (!quote || !wallet || busy) return; let hold: string | undefined; reset(); setStep('checking'); const pair = { from: quote.from, to: quote.to, paid: units(quote.input, quote.from.decimals), got: units(quote.output, quote.to.decimals) }; setTrip(pair);
    try {
      // The switch is asked once more, so that swaps can be stopped at any moment, also for pages that are already open.
      if (!(await loadLive(true)).swaps[engine.chain]) throw new SwapError('Swaps are switched off at the moment. Nothing was sent.');
      if (sponsor) hold = await holdFee(sponsor, quote, wallet.address).catch(error => { loadOffer(); throw error; });
      const result = await engine.swap({ quote, wallet, fee, hold, onStep: s => { if (mounted.current) setStep(s); } }); if (hold) void reportSwap(hold, result.id).then(loadOffer); if (!house) spent.add({ kind: engine.chain, id: result.id, wallet: wallet.address }); if (!mounted.current) return;
      if (balance !== undefined) setMoved({ from: quote.from, to: quote.to, paid: result.paid, received: result.received ?? quote.output, was: balance, until: Date.now() + 60_000 });
      setDone({ ...pair, id: result.id, paid: units(result.paid, quote.from.decimals), got: units(result.received ?? quote.output, quote.to.decimals), about: result.received === null, url: engine.tx(result.id), explorer: engine.explorer, by: payer, saved: house || quote.inputUsd === null ? null : quote.inputUsd * bps / 10_000 }); clear();
    } catch (error) { if (hold && !(error instanceof SwapError && error.sent)) { releaseFee(hold); setTimeout(loadOffer, 600); } if (mounted.current) setProblem(error instanceof SwapError ? error.message : 'Something went wrong before anything was sent. Try again.'); }
    finally { if (mounted.current) { setStep(null); setTrip(null); setTick(n => n + 1); for (const ms of [4000, 12_000]) setTimeout(() => { if (mounted.current) setTick(n => n + 1); }, ms); earlier.look(); retry(); } }
  }
  const main = !open ? { text: barred ? 'Not available in your country' : answered ? 'Swaps open soon' : wallet ? 'Enter an amount' : 'Connect wallet', off: true } : busy ? { text: STEPS[step!], off: true } : fresh ? { text: 'Done', off: true } : !wallet ? { text: 'Connect wallet', off: false, run: onConnect } : earlier.first ? { text: 'Checking your last swap…', off: true }
    : !text.trim() ? { text: 'Enter an amount', off: true } : entered.error ? { text: 'Check the amount', off: true } : short ? { text: `Not enough ${from.symbol}`, off: true } : noPrice ? { text: 'No price', off: true } : !quote || quote.rough ? { text: 'Getting the best price…', off: true }
    : quote.problem ? { text: 'Cannot swap yet', off: true } : noFee ? { text: 'Not enough AVAX for the fee', off: true } : steep && !sure ? { text: 'Confirm the loss first', off: true } : { text: `Swap ${from.symbol} for ${to.symbol}`, off: false, run: swap };
  const hint = fresh ? '' : problem || news || entered.error || noPrice || (quote?.problem ?? '') || heldError || (barred ? `KyberSwap does not offer Avalanche swaps where you are.${live.swaps.solana ? ' You can swap on Solana.' : ''}` : !open && answered ? 'You can look at live prices already. Swapping is not switched on yet.' : '');
  const paid = !!payer && !!quote && !main.off;
  const tagged = new Set(offer.sponsors.filter(s => s.left > 0 && s.room > 0).map(s => s.coin.id)), boss = !!address && !!offer.receiver && address.toLowerCase() === offer.receiver.toLowerCase();
  const free = (s: Sponsor) => { reset(); setSeen(''); setFrom(s.coin.id === engine.start[0].id ? engine.start[1] : engine.start[0]); setTo(coins.find(c => c.id === s.coin.id) ?? s.coin); };
  const stables = () => { reset(); setSeen(''); setText(''); const [a, b] = ['USDC', 'USDT'].map(s => coins.find(c => c.symbol === s) ?? engine.first.find(c => c.symbol === s)!); setFrom(a!); setTo(b!); };
  // Who the box under the button belongs to: first the sponsor of this swap, then all others, then error402 itself.
  const ready = offer.sponsors.filter(s => s.left > 0 && s.room > 0), share = (n: number) => `${n / 100}%`, slides: Slide[] = [...ready.filter(s => s === match), ...ready.filter(s => s !== match)].map(s => ({ key: s.id, sponsor: s, title: `No fee on ${s.coin.symbol} swaps`, text: `Sponsored by ${s.name}`, go: s === match ? undefined : () => free(s) }));
  slides.push(...rates ? [{ key: 'free', sponsor: HOUSE, title: 'No stablecoin fees', text: 'Sponsored by error402', go: house ? undefined : stables }, { key: 'low', sponsor: HOUSE, title: 'Cheaper token swaps', text: rates.top === rates.other ? `Only ${share(rates.top)} on every coin` : `${share(rates.top)} on top coins, ${share(rates.other)} on others` }] : [{ key: 'best', sponsor: HOUSE, title: 'The best price, every time', text: `${engine.router.name} compares the exchanges for you` }]);
  // The coin that was pressed on the left, as long as it is part of this swap. Otherwise the one whose price moves.
  const shownCoin = [from, to].find(c => c.id === seen) ?? (STABLE.has(to.symbol) && !STABLE.has(from.symbol) ? from : to), listed = coins.filter(c => !engine.quiet.includes(c.id) || tagged.has(c.id) || c.id === from.id || c.id === to.id);
  // On a phone the coins are a strip that scrolls sideways. The chosen one is always brought fully into view.
  const strip = useRef<HTMLElement>(null), listedNow = listed.length;
  useEffect(() => { const row = strip.current, mine = row?.querySelector<HTMLElement>('.market[aria-pressed=true]'); if (!row || !mine || row.scrollWidth <= row.clientWidth) return; const a = row.getBoundingClientRect(), b = mine.getBoundingClientRect(), by = b.left < a.left + 12 ? b.left - a.left - 12 : b.right > a.right - 12 ? b.right - a.right + 12 : 0; if (by) row.scrollBy({ left: by, behavior: calm() ? 'auto' : 'smooth' }); }, [shownCoin.id, listedNow]);
  const token = (coin: Coin, side: 'from' | 'to') => <button type="button" className="m-token" disabled={busy} aria-label={`${side === 'from' ? 'Pay with' : 'Receive'} ${coin.symbol}. Change coin`} onClick={() => setPicking(side)}><CoinIcon coin={coin} size={26}/><b>{coin.symbol}</b><svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2.5 4.5 3.5 3.5 3.5-3.5"/></svg></button>;
  return <><div className={`g-layout m-desk mobile-${pane}`}>
    <aside ref={strip} className="g-markets" aria-label="Coins"><p className="g-label">Coins</p>{listed.filter(c => !(engine.chain === 'avalanche' && c.symbol === 'WAVAX')).map(c => <button className="market" key={c.id} aria-pressed={shownCoin.id === c.id} disabled={busy} onClick={() => chosen(c)}><CoinIcon coin={c} size={32}/><span><strong>{c.symbol}</strong><small>{dollars(c.price) || c.name}</small></span><span className="s-side">{c.change !== null && <em className={Math.abs(c.change) < .05 ? '' : c.change > 0 ? 'up' : 'down'}>{Math.abs(c.change) < .05 ? '' : c.change > 0 ? '+' : '−'}{Math.abs(c.change).toFixed(1)}%</em>}{tagged.has(c.id) && <i className="s-tag">No fee</i>}</span></button>)}
      <button className="market m-more" disabled={busy} onClick={() => setPicking('to')}><span className="m-coin" aria-hidden="true">+</span><span><strong>Any other coin</strong><small>Search by name or address</small></span></button>{listError && <p className="m-note">{listError}</p>}</aside>
    <div className="g-mobile-switch" aria-label="Trade view"><button aria-pressed={pane === 'swap'} onClick={() => setPane('swap')}>Swap</button><button aria-pressed={pane === 'chart'} onClick={() => setPane('chart')}>Chart &amp; coins</button></div>
    <main className="g-center"><CoinView engine={engine} coin={shownCoin} look={look}/>
      <section className="g-trades m-owned" data-full={!!held?.coins.length} aria-label="Your coins"><div className="g-trades-head"><strong>Your coins</strong>{held && <span className="m-total">{dollars(held.coins.reduce((sum, c) => sum + worth(c.coin, c.amount), 0))}</span>}</div>
        {!wallet ? <p className="m-note">Connect a wallet to see what you hold on {engine.label}.</p> : !held ? <p className="m-note">{heldError || 'Loading your coins…'}</p> : !held.coins.length ? <p className="m-note">Nothing here yet. Send {engine.start[0].symbol} to {brief(wallet.address)} to start.</p>
          : <ul>{held.coins.slice(0, 40).map(({ coin, amount: n }) => <li key={coin.id}><CoinIcon coin={coin} size={34}/><span><strong>{coin.symbol}</strong><small>{coin.name}</small></span><span className="m-right"><strong>{units(n, coin.decimals)}</strong><small>{dollars(worth(coin, n) || null) || 'No price'}</small></span><button className="g-secondary" disabled={busy} onClick={() => { reset(); setSeen(''); if (to.id === coin.id) setTo(coin.id === engine.start[1].id ? engine.start[0] : engine.start[1]); setFrom(coin); setText(''); setPane('swap'); }}>Swap</button></li>)}</ul>}
        {!!held?.hidden && <p className="m-note">{held.hidden} unknown {held.hidden === 1 ? 'coin is' : 'coins are'} hidden, because strangers send fake coins to many wallets.</p>}</section></main>
    <aside className="g-ticket" aria-label="Swap"><div className="g-ticketheading"><h3>Swap</h3><button type="button" className="m-gear" aria-expanded={settings} onClick={() => setSettings(!settings)}>Slippage {slip === null ? engine.chain === 'solana' ? 'auto' : '0.5%' : `${slip / 100}%`}</button></div>
      {settings && <div className="m-settings"><p>How much worse the price may get while your swap is on its way. If it gets worse than that, nothing is swapped.</p><div role="radiogroup" aria-label="Slippage">{([null, ...(engine.chain === 'solana' ? [50, 100] : [10, 100])] as const).map(v => <button key={v ?? 'auto'} role="radio" aria-checked={slip === v && !custom} onClick={() => { setSlip(v); setCustom(''); }}>{v === null ? engine.chain === 'solana' ? 'Auto' : '0.5%' : `${v / 100}%`}</button>)}
        <label><input inputMode="decimal" placeholder="Other" aria-label="Other slippage in percent" value={custom} onChange={e => { const t = e.target.value.replace(',', '.'); if (!/^\d{0,2}(\.\d{0,2})?$/.test(t)) return; setCustom(t); const n = Math.round(Number(t) * 100); setSlip(n >= 1 && n <= 1000 ? n : null); }}/>%</label></div>{custom && Number(custom) > 10 && <p className="m-error">10% is the most this page allows.</p>}{slip !== null && slip > 200 && <p className="m-warn">With this much room, others can profit from your swap.</p>}</div>}
      {linked && <p className="m-linked" role="status">{linked}</p>}
      <div className="g-fields"><div className="g-field"><div className="m-line"><label htmlFor="m-amount">You pay</label>{balance !== undefined && <span className="m-parts"><button type="button" disabled={busy || !balance} onClick={() => part(2n)}>Half</button><button type="button" disabled={busy || !balance} onClick={() => part(1n)}>Max</button></span>}</div><div className="g-amountrow"><input id="m-amount" inputMode="decimal" autoComplete="off" placeholder="0" value={text} disabled={busy} onChange={e => { setText(e.target.value); if (problem || news || done || linked) reset(); }}/>{token(from, 'from')}</div><small><span>{quote?.inputUsd ? dollars(quote.inputUsd) : entered.input && from.price ? dollars(worth(from, entered.input)) : ''}</span><span>{balance !== undefined ? `You have ${units(balance, from.decimals)}` : ''}</span></small></div>
        <button className="g-downarrow" type="button" aria-label="Swap the other way round" disabled={busy} onClick={e => turn(e.currentTarget.parentElement)}>↓</button>
        <div className="g-field"><div className="m-line"><label>You receive</label></div><div className="g-amountrow"><output data-loading={loading && !quote} title={quote ? plain(quote.output, to.decimals) : undefined}>{quote ? units(quote.output, to.decimals) : text && !entered.error && !noPrice ? '…' : '0'}</output>{token(to, 'to')}</div><small><span>{quote?.outputUsd ? dollars(quote.outputUsd) : ''}{lost !== null && lost > 0.001 && <em className={lost > IMPACT.warn ? 'down' : ''}> −{percent(lost)}</em>}</span><span>{held ? `You have ${units(held.of(to), to.decimals)}` : ''}</span></small></div></div>
      {quote && <div className="g-details" ref={details}><div className="g-detail"><span>Rate</span><span>1 {from.symbol} = {(Number(quote.output) / 10 ** to.decimals / (Number(quote.input) / 10 ** from.decimals)).toLocaleString('en-US', { maximumSignificantDigits: 6 })} {to.symbol}</span></div>
        <div className="g-detail"><span>You get at least</span><span title={plain(quote.minimum, to.decimals)}>{units(quote.minimum, to.decimals)} {to.symbol}</span></div><div className="g-detail"><span>Best price from</span><span>{quote.via}</span></div>
        <TotalFee quote={quote} bps={sponsor ? bps : quote.feeBps} sponsor={payer} native={coins.find(c => c.native) ?? engine.start[0]} router={engine.router.name} connected={!!wallet}/></div>}
      {over && match && <p className="m-warn">{match.name} covers up to {dollars(most(match, bps) / DOLLAR)} more for you today, so this swap has the normal fee.</p>}
      {quote && lost !== null && lost > IMPACT.warn && <label className="m-steep" data-steep={steep}><span><strong>You lose {percent(lost)} on this swap</strong><small>{steep ? 'There is too little of this coin for sale at this size. Try a smaller amount.' : 'A smaller amount usually gets a better price.'}</small></span>{steep && <input type="checkbox" checked={sure} onChange={e => setSure(e.target.checked)} aria-label="I understand and want to swap anyway"/>}</label>}
      {quote && !done && [from, to].filter(c => !c.verified).map(c => <p className="m-warn" key={c.id}>{c.symbol} is not on {engine.router.name}’s list of checked coins. Compare its address, {brief(c.id)}, with the project’s own website.</p>)}
      {quote && !done && lost === null && <p className="m-warn">There is no dollar price to compare this with. Check yourself whether {units(quote.output, to.decimals)} {to.symbol} is fair.</p>}
      <button className="g-action g-swap-submit" disabled={main.off} data-busy={busy} data-paid={paid} onClick={() => void main.run?.()}>{paid && payer ? <PaidButton sponsor={payer} text={main.text}/> : main.text}</button>
      {noPrice && !busy && <button className="g-secondary" onClick={retry}>Try again</button>}
      {hint && <p className="g-fine" aria-live="polite" data-bad={!!problem}>{hint}</p>}
      <SwapBox slides={slides} trip={trip} step={step} done={done} look={look}/>
      {!hint && <p className="g-fine">{wallet ? 'Every swap is test-run before your wallet opens. You approve it there.' : `Prices from ${engine.router.name}, which compares the exchanges on ${engine.label}.`}</p>}
      {offer.on && <button type="button" className="m-link s-more" onClick={() => setSponsoring(true)}>{boss ? 'Review sponsor requests' : 'Have a coin? Pay the fee for its swaps'}</button>}
      {earlier.first && !busy && <div className="m-open" role="status"><strong>{earlier.first.label}</strong><span>{earlier.unclear ? 'The network cannot say what became of this swap. Look at the activity in your wallet before you continue.' : 'Waiting for the network. New swaps wait too, so that nothing is sent twice.'}</span>{earlier.first.id && <a href={engine.tx(earlier.first.id)} target="_blank" rel="noopener noreferrer">View on {engine.explorer}</a>}{(earlier.unclear || Date.now() - earlier.first.at > 180_000) && <button className="g-secondary" onClick={earlier.forget}>I checked my wallet, continue</button>}</div>}
    </aside></div>
    {sponsoring && !away && offer.on && <SponsorSheet offer={offer} engine={engine} wallet={wallet?.chain === 'avalanche' ? wallet : null} onConnect={onConnect} onChanged={loadOffer} onClose={() => setSponsoring(false)}/>}
    {picking && <CoinPicker engine={engine} coins={listed} held={held} onPick={pick} onClose={() => setPicking(null)}/>}</>;
}

const saved = new Map<string, { at: number; value: History }>();
function CoinView({ engine, coin, look }: { engine: Engine; coin: Coin; look: string }) {
  const [period, setPeriod] = useState<Period>('1h'), id = coin.native && engine.chain === 'avalanche' ? engine.first.find(c => c.symbol === 'WAVAX')!.id : coin.id, key = `${engine.chain}|${id}|${period}`, [state, setState] = useState<{ key: string; value?: History; error?: string }>({ key: '' }), [again, setAgain] = useState(0);
  useEffect(() => {
    let alive = true; const load = () => { const kept = saved.get(key); if (kept && Date.now() - kept.at < 45_000) { setState({ key, value: kept.value }); return; } void loadHistory(engine.chain, id, period, fetch, { wanted: () => alive }).then(value => { saved.set(key, { at: Date.now(), value }); if (alive) setState({ key, value }); }, error => { if (alive) setState(old => old.key === key && old.value ? old : { key, value: kept?.value, error: (error as Error).message }); }); };
    // Quick clicks through several coins ask only for the last one.
    const start = setTimeout(load, 180), timer = setInterval(() => { if (!document.hidden) load(); }, 60_000); return () => { alive = false; clearTimeout(start); clearInterval(timer); };
  }, [key, engine, id, period, again]);
  const now = state.key === key ? state : undefined, value = now?.value ?? saved.get(key)?.value, close = value?.candles.at(-1)?.close, price = coin.price ?? close ?? null, facts: [string, string][] = [['Traded in 24 hours', short(coin.volume)], ['Ready to trade', short(coin.liquidity)], ['Address', '']];
  const bars = useMemo(() => value?.candles.map(c => ({ ...c })) ?? [], [value]);
  return <><div className="g-pair"><div className="m-title"><CoinIcon coin={coin} size={42}/><div><h2>{coin.symbol}</h2><small>{coin.native ? `The coin of ${engine.label}` : `${coin.name} on ${engine.label}`}</small></div></div><div className="g-price"><strong>{dollars(price) || '—'}</strong>{coin.change !== null && <small className={coin.change >= 0 ? 'up' : 'down'}>{coin.change >= 0 ? '+' : '−'}{Math.abs(coin.change).toFixed(2)}% in 24 hours</small>}</div></div>
    <div className="g-metrics">{facts.map(([label, text]) => <div key={label}><label>{label}</label>{label === 'Address' ? <strong><a href={engine.coin(id)} target="_blank" rel="noopener noreferrer">{coin.native ? 'Network coin' : brief(coin.id)}</a></strong> : <strong>{text}</strong>}</div>)}</div>
    <div className="g-chart"><div className="g-chart-top"><span>Price in dollars</span><div className="g-periods" aria-label="Candle length">{(Object.keys(PERIODS) as Period[]).map(p => <button key={p} aria-pressed={period === p} onClick={() => setPeriod(p)}>{p}</button>)}</div></div>
      <div className="m-chart">{bars.length > 0 ? <CandleChart bars={bars} mode={look} digits={priceDigits(close ?? 1)} label={`Price of ${coin.symbol} in dollars. Times are UTC.`}/> : <p className="m-note">{now?.error ? <>{now.error} <button className="m-link" onClick={() => { setState({ key: '' }); setAgain(n => n + 1); }}>Try again</button></> : 'Loading the chart…'}</p>}</div>
      <div className="g-attribution"><span>{value?.pair}</span><span><a href={SOURCES[value?.source ?? 'GeckoTerminal']} target="_blank" rel="noopener noreferrer">Data from {value?.source ?? 'GeckoTerminal'}</a>, <a href="https://www.tradingview.com/" target="_blank" rel="noopener noreferrer">chart by TradingView</a></span></div></div></>;
}
const short = (v: number | null) => v === null ? '—' : v.toLocaleString('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 1 });
