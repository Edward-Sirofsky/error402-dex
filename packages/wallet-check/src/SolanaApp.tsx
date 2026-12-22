import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { AgentConnect } from './AgentConnect';
import { Brand } from './Brand';
import { Glow } from './Glow';
import { NetworkSelector } from './NetworkSelector';
import { ShortMarkets } from './ShortMarkets';
import { networks, type NetworkId, type SolanaNetwork } from './network';
import { purchaseSplit } from '../../ai-billing/src/money';
import { parseUsdc, displayUnits } from '../../ai-billing/src/amounts';
import type {PreviewResult} from '../../ai-billing/src/preview';

type Page = 'trade' | 'short' | 'packs' | 'pools' | 'agents';
const PacksPage = lazy(() => import('./packs/PacksPage'));
const savedTheme = () => { try { return localStorage.getItem('error402-mode') === 'dark' ? 'dark' : 'light'; } catch { return 'light'; } };
export function SolanaApp({ network, onNetwork }: { network: SolanaNetwork; onNetwork: (network: NetworkId) => void }) {
  const [mode, setMode] = useState(savedTheme);
  const [page, setPage] = useState<Page>('trade');
  const [amount, setAmount] = useState('100');
  const [result, setResult] = useState<PreviewResult>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('No Solana wallet is connected. Trading and deposits are not enabled.');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => { pending.current?.abort(); }, []);
  useEffect(() => { try { localStorage.setItem('error402-mode', mode); } catch {} }, [mode]);
  let split: ReturnType<typeof purchaseSplit> | undefined;
  let amountError = '';
  try { split = purchaseSplit(parseUsdc(amount)); } catch (error) { amountError = (error as Error).message; }
  const devnet = network === 'solana-devnet';
  async function preview() {
    if (!devnet || !split || pending.current) return;
    const controller = new AbortController(); pending.current = controller; setBusy(true); setResult(undefined);
    setStatus('Running an isolated billing example. No funds move and no AI call is sent.');
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetch('/api/ai/preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ network, amount }), signal: controller.signal });
      if (!response.ok) throw new Error('Preview service unavailable.');
      const data = await response.json() as PreviewResult;
      if (data.mode !== 'simulation' || data.network !== network || !Array.isArray(data.steps)) throw new Error('Unexpected preview response.');
      if (controller.signal.aborted) return;
      setResult(data); setStatus('Example complete. These are simulated amounts, not your wallet balance or an executed trade.');
    } catch { if (!controller.signal.aborted) setStatus('The local billing preview is unavailable. No payment or AI request was made.'); else setStatus('Preview stopped. No funds moved.'); }
    finally { clearTimeout(timeout); if (pending.current === controller) { pending.current = null; setBusy(false); } }
  }
  const ledger = <section className="g-trades"><div className="g-trades-head"><strong>AI billing activity</strong><span className="muted">{result ? 'Simulated ledger' : 'No activity yet'}</span></div>
    <table aria-label="AI billing activity"><thead><tr><th>Step</th><th>ERR</th><th>Environment</th></tr></thead><tbody>
      {result ? result.steps.map((entry, index) => <tr key={index}><td>{entry.action.replaceAll('-', ' ')}</td><td>{entry.amount}</td><td>Simulation</td></tr>) : <tr><td colSpan={3}>Run the devnet example to inspect reservations and settlement.</td></tr>}
    </tbody></table></section>;
  return <div id="glass402"><div className={`g-app sapphire${mode === 'light' ? ' daylight' : ''}`} data-page={page} data-network={network}>
    {page !== 'packs' && <Glow dark={mode === 'dark'}/>}
    <header className="g-top"><Brand/>
      <nav className="g-nav" aria-label="Main navigation">{(['trade', 'short', 'packs', 'pools', 'agents'] as const).map(item => <button key={item} className={page === item ? 'chosen' : ''} aria-pressed={page === item} onClick={() => setPage(item)}>{item[0].toUpperCase() + item.slice(1)}</button>)}</nav>
      {page !== 'packs' && <NetworkSelector network={network} onChange={onNetwork} disabled={busy}/>}
      <div className="g-header-actions"><label className="g-theme-toggle"><span>{mode === 'light' ? 'Light mode' : 'Dark mode'}</span><input type="checkbox" role="switch" aria-label="Dark mode" checked={mode === 'dark'} onChange={event => setMode(event.target.checked ? 'dark' : 'light')}/></label>
        <button className="g-connect" disabled title="Solana wallet connection is not enabled yet">Solana wallet · soon</button></div>
    </header>
    <div className="g-eyebrow"><span>{page === 'packs' ? 'Demo openings · Live supplier data · Buying is not switched on' : devnet ? 'Solana devnet preview · Simulated amounts only' : 'Solana mainnet preview · Real-money actions disabled'}</span></div>
    {page === 'packs' && <Suspense fallback={<p className="g-empty">Loading packs…</p>}><PacksPage mode={mode as 'light' | 'dark'}/></Suspense>}
    {page === 'short' && <ShortMarkets network={network}/>} 
    {page === 'trade' && <div className="g-layout g-solana-layout">
      <aside className="g-markets" aria-label="Solana markets"><p className="g-label">Markets</p><button className="market" aria-pressed="true"><span className="coin">E</span><span><strong>ERR / USDC</strong><small>Pool not connected</small></span></button><div className="g-marketfoot">One ecosystem.<br/>Separate networks.<p>zkSYS test assets do not transfer when you switch.</p></div></aside>
      <main className="g-center"><div className="g-pair"><div><h2>ERR <span className="muted">/ USDC</span></h2><small>{networks[network].label} · Market not connected</small></div><div className="g-price"><strong>—</strong><small>No live price</small></div></div>
        <div className="g-metrics"><div><label>Entry fee</label><strong>10%</strong></div><div><label>AI balance</label><strong>Not connected</strong></div><div><label>Settlement</label><strong>Not enabled</strong></div></div>
        <section className="g-ai-overview"><p className="g-kicker">Crypto to AI</p><h2>Your ERR. Your AI usage.</h2><p>Buy ERR with USDC, deposit it into your AI balance, then spend it on supported models and agents.</p>
          <ol className="g-ai-flow"><li><strong>Buy ERR</strong><span>10% entry fee. The rest buys ERR at the pool quote.</span></li><li><strong>Reserve a budget</strong><span>Hold enough ERR for the request before it starts.</span></li><li><strong>Pay for actual usage</strong><span>Charge the final cost and release unused reservations.</span></li><li><strong>Settle with the provider</strong><span>Sell spent ERR; separately replenish provider credits.</span></li></ol>
          <p className="g-fine">ERR has a floating price. Buying, selling and treasury sales affect it. Switching networks does not bridge or convert assets.</p></section>{ledger}
      </main>
      <aside className="g-ticket" aria-label="ERR purchase preview"><div className="g-ticketheading"><h3>Buy ERR</h3><span>{devnet ? 'Devnet example' : 'Mainnet preview'}</span></div>
        <div className="g-fields"><div className="g-field"><label htmlFor="err-amount">USDC purchase amount</label><div className="g-amountrow"><input id="err-amount" inputMode="decimal" value={amount} disabled={busy} onChange={event => { setAmount(event.target.value); setResult(undefined); }}/><span className="g-currency">USDC</span></div><small>Fee calculator · No wallet funds</small></div>
          <div className="g-field"><label>You receive</label><div className="g-amountrow"><output>—</output><span className="g-currency">ERR</span></div><small>An executable pool quote is required.</small></div></div>
        <div className="g-details"><div className="g-detail"><span>Entry fee · 10%</span><span>{split ? displayUnits(split.feeUsdc) : '—'} USDC</span></div><div className="g-detail"><span>To trading pool</span><span>{split ? displayUnits(split.poolUsdc) : '—'} USDC</span></div><div className="g-detail"><span>Network fees</span><span>Separate · SOL</span></div></div>
        <button className="g-action" disabled>Trading not enabled</button>
        {devnet ? <button className="g-secondary" disabled={busy || !split} onClick={() => void preview()}>{busy ? 'Running example…' : 'Run billing example'}</button> : <p className="g-fine">Select Solana devnet to try the billing example. Mainnet is not enabled.</p>}
        <p className="g-fine">{amountError || 'Example only: $0.01 per ERR, a $0.02 AI request and a 1% conversion buffer. These are not live prices.'}</p>
        {result && <div className="g-receipt" aria-label="Billing example result"><strong>Simulation result</strong><p>{result.receivedErr} ERR received</p><p>{result.spentErr} ERR spent on AI</p><p>{result.remainingErr} ERR remaining</p><p>No real wallet balance changed.</p></div>}
      </aside>
    </div>}
    {page === 'pools' && <section className="g-section"><div className="g-section-head"><div><p className="g-kicker">Solana liquidity</p><h2>ERR / USDC</h2><p>The pool will appear here after the token, trading program and liquidity are configured.</p></div><span className="g-status">Not deployed</span></div><p>Pool balances and liquidity positions belong to {networks[network].label}. zkSYS positions remain in the zkSYS view.</p><p>A zero platform sell fee is planned. Pool fees and network fees still need validation.</p></section>}
    {page === 'agents' && <section className="g-section g-agent-section"><AgentConnect/>
      <div className="a-billing"><h3>One ERR balance for your AI usage</h3><p>Planned: each API key gets its own spending limit, separate from trading. No API keys or AI spending are enabled yet.</p></div>
      {ledger}<p className="g-fine">This does not top up a ChatGPT or Claude subscription. Provider credits are funded separately from the token pool.</p></section>}
    {page !== 'packs' && <section className="g-transaction" aria-label="Solana status" aria-live="polite"><strong>{devnet ? 'Devnet preview' : 'Mainnet disabled'}</strong><p>{status}</p></section>}
    <footer className="g-footer">{page === 'packs' ? <><span>Card data from Collector Crypt</span><span>error402 · Packs demo · Nothing here can be bought yet</span></> : <><span>error402 · {networks[network].label}</span><span>Separate wallet · Separate balances · Separate transaction history</span><span>No bridge or live payments</span></>}</footer>
  </div></div>;
}

