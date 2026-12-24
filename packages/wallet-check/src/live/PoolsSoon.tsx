// Pools are not open on Avalanche: no contract of ours exists there yet, so this page takes no deposits and names no figures.
export function PoolsSoon({ swapsOpen, onTrade, onTest }: { swapsOpen: boolean; onTrade: () => void; onTest: () => void }) {
  return <section className="g-section"><div className="g-section-head"><div><h2>Pools on Avalanche</h2><p>Put in two coins and earn a share of the fee each time somebody swaps through your pool.</p></div><span className="g-coming">Coming soon</span></div>
    <div className="g-pool-panel m-soon"><h3>Not open yet</h3><p>Our pool contracts still have to be built and checked for Avalanche. Until then nobody can deposit here. Pools can also lose value, for example when one of the two coins moves a lot in price.</p>
      <p>{swapsOpen ? 'Swaps already work without our own pools: KyberSwap compares the exchanges on Avalanche for you.' : 'Swaps will not need our own pools: KyberSwap compares the exchanges on Avalanche for you.'}</p>
      <div className="m-soon-do"><button className="g-action" onClick={onTrade}>Go to Trade</button><button className="g-secondary" onClick={onTest}>Try the zkSYS test pools</button></div></div></section>;
}
