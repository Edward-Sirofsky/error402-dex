import React, { useEffect, useState } from 'react';
import type { ShortSnapshot } from '../../ai-billing/src/shortMarkets';
import type { SolanaNetwork } from './network';

const money = (value: number | undefined) => value === undefined ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(value);
export function ShortMarkets({ network }: { network: SolanaNetwork }) {
  const [snapshot, setSnapshot] = useState<ShortSnapshot>();
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [selected, setSelected] = useState('BONK');
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1_000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    setSnapshot(undefined); setError(''); setLoading(false);
    if (network !== 'solana-mainnet') return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20_000);
    let disposed = false;
    setLoading(true);
    void fetch('/api/shorts/markets?network=solana-mainnet', { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error('Unavailable');
      const data = await response.json() as ShortSnapshot;
      if (data.network !== 'solana-mainnet' || data.mode !== 'public-data' || data.executionEnabled !== false || !Array.isArray(data.markets) || !Number.isFinite(data.expiresAt)) throw new Error('Unexpected data');
      if (!disposed) { setSnapshot(data); setNow(Date.now()); }
    }).catch(() => { if (!disposed) setError('Public market data is unavailable. No route or price has been assumed. Try refreshing.'); })
      .finally(() => { clearTimeout(timer); if (!disposed) setLoading(false); });
    return () => { disposed = true; clearTimeout(timer); controller.abort(); };
  }, [network, refresh]);
  if (network !== 'solana-mainnet') return <section className="g-section"><p className="g-kicker">Short market discovery</p><h2>Explore markets on Solana.</h2><p>Select Solana mainnet in the network selector to inspect public perpetual-market data. Devnet balances and positions remain separate.</p><p>Discovery is read-only. Trading not enabled.</p></section>;
  const stale = snapshot ? now >= snapshot.expiresAt : false;
  const market = snapshot?.markets.find(item => item.token === selected);
  const observed = market?.status === 'book-observed' && !stale;
  return <section className="g-short-page" aria-label="Short market discovery">
    <div className="g-short-heading"><div><p className="g-kicker">Short market discovery</p><h2>Find a market before taking a position.</h2><p>Public Pacifica data · Solana mainnet · No wallet required</p></div><button className="g-secondary" disabled={loading} onClick={() => setRefresh(value => value + 1)}>{loading ? 'Checking markets…' : 'Refresh markets'}</button></div>
    <p className="g-short-status" role="status">{loading ? 'Reading listings, prices and order books…' : error || (snapshot ? `${stale ? 'Snapshot expired — refresh before assessing liquidity.' : 'Recent snapshot — not an executable quote.'} Checked ${new Date(snapshot.observedAt).toLocaleTimeString()}.` : 'No data loaded.')}</p>
    <div className="g-layout g-solana-layout g-short-layout">
      <aside className="g-markets" aria-label="Short candidate tokens"><p className="g-label">Watchlist</p>{['BONK', 'WIF', 'POPCAT', 'MEW', 'BOME'].map(token => <button className="market" key={token} aria-pressed={selected === token} onClick={() => setSelected(token)}><span className="coin">{token[0]}</span><span><strong>{token}</strong><small>{snapshot?.markets.find(item => item.token === token)?.status === 'not-listed' ? 'Not listed here' : 'Inspect market'}</small></span></button>)}</aside>
      <main className="g-center"><div className="g-pair"><div><h2>{selected} <span className="muted">/ USD</span></h2><small>Perpetual market discovery · Pacifica</small></div></div>
        <div className="g-ai-overview"><span className="g-status">{!market ? 'Not checked' : stale ? 'Snapshot expired' : market.status === 'book-observed' ? 'Order book observed' : market.status === 'not-listed' ? 'Not listed on Pacifica' : 'Liquidity unverified'}</span><p>{market?.reason || 'Select a token and refresh to check this venue.'}</p>
          <dl className="g-short-stats"><div><dt>Venue symbol</dt><dd>{market?.symbol || '—'}</dd></div><div><dt>Mark / venue unit</dt><dd>{observed ? `$${market.mark!.toFixed(6)}` : '—'}</dd></div><div><dt>Minimum order</dt><dd>{observed ? money(market.minOrderUsd) : '—'}</dd></div><div><dt>Bid–ask spread</dt><dd>{observed ? `${market.spreadBps!.toFixed(2)} bps` : '—'}</dd></div><div><dt>Visible bids · up to 10 levels</dt><dd>{observed ? money(market.bidDepthUsd) : '—'}</dd></div><div><dt>Visible asks · up to 10 levels</dt><dd>{observed ? money(market.askDepthUsd) : '—'}</dd></div></dl>
          <p>Opening a short sells into bids; closing buys from asks. Displayed depth can disappear and is not guaranteed executable size.</p>{selected === 'BONK' && <p>Pacifica uses the symbol kBONK. Prices above are in that market’s units, not a single-BONK spot quote.</p>}
          <a href="https://docs.pacifica.fi/api-documentation/api/rest-api/markets" target="_blank" rel="noreferrer">Market-data source ↗</a>
        </div></main>
      <aside className="g-ticket" aria-label="Short execution readiness"><div className="g-ticketheading"><h3>Before you short</h3><span>Research only</span></div><div className="g-details"><div className="g-detail"><span>Venue base taker fee / fill</span><span>{snapshot?.fees && !stale ? `${(snapshot.fees.taker * 100).toFixed(3)}%` : 'Unverified'}</span></div><div className="g-detail"><span>Funding, slippage, network</span><span>Additional / variable</span></div><div className="g-detail"><span>error402 fee</span><span>Not set</span></div><div className="g-detail"><span>Execution route</span><span>Not integrated</span></div></div><button className="g-action" disabled>Trading not enabled</button><p className="g-fine">Next: verify collateral, account eligibility, order sizing, liquidation rules and opening/closing on testnet. Listing data alone does not establish a usable route.</p><p className="g-fine">No wallet connection, deposits, orders or signing. Leverage can liquidate collateral; stop orders do not guarantee an exit.</p></aside>
    </div>
    <p className="g-fine">Coverage is limited to this five-token watchlist on Pacifica. “Not listed” does not mean unavailable everywhere. Flash Trade is excluded because its site displays a wind-down notice.</p>
  </section>;
}
