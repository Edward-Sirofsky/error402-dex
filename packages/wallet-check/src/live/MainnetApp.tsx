// The page for the main networks, Solana and Avalanche, and for real packs on Solana's test network.
import { lazy, Suspense, useEffect, useState } from 'react';
import { readSwapLink } from '../../../markets/src/swap-link';
import { AgentHome } from '../AgentHome';
import { useAgentsLink } from '../agents-link';
import { GetApp } from '../app/GetApp';
import { Brand } from '../Brand';
import { Waiting } from '../free-packs';
import { Glow } from '../Glow';
import { inApp } from '../in-app';
import { lookClass, LookPicker, useLook } from '../look';
import { networks, type MainNetwork, type NetworkId } from '../network';
import { NetworkSelector } from '../NetworkSelector';
import { spent } from '../spent';
import { brief } from './CoinPicker';
import { ENGINES } from './engines';
import { PoolsSoon } from './PoolsSoon';
import { sponsorLink } from './sponsor-link';
import { SwapDesk } from './SwapDesk';
import { useLive } from './switch';
import { useWallets, WalletSheet } from './wallets';

const PacksPage = lazy(() => import('../packs/PacksPage'));
// Left out of the finished website.
const FeeAccounts = import.meta.env.DEV ? lazy(() => import('./FeeAccounts')) : null, FEES = '#fee-accounts';
type Page = 'trade' | 'packs' | 'pools' | 'agents';
export default function MainnetApp({ network, onNetwork, start = 'trade' }: { network: MainNetwork; onNetwork: (network: NetworkId, page?: Page) => void; start?: Page }) {
  const [look, setLook] = useLook(), [page, setPage] = useState<Page>(start === 'pools' && networks[network].chain !== 'avalanche' ? 'trade' : start), [sheet, setSheet] = useState(false), live = useLive(), { chain } = networks[network], engine = ENGINES[chain], pages: Page[] = chain === 'avalanche' ? ['trade', 'packs', 'pools', 'agents'] : ['trade', 'packs', 'agents'], wallets = useWallets(chain), { wallet } = wallets;
  useAgentsLink(() => setPage('agents'));
  useEffect(() => { if (wallet) spent.seen(wallet.address); }, [wallet?.address]);
  // The Trade page reads these links itself, so it only has to be open.
  useEffect(() => { const arrive = () => { if (chain === 'avalanche' && (sponsorLink() || readSwapLink(location.hash))) setPage('trade'); }; window.addEventListener('hashchange', arrive); return () => window.removeEventListener('hashchange', arrive); }, [chain]);
  const [fees, setFees] = useState(false);
  useEffect(() => { if (!FeeAccounts || chain !== 'solana') return; const arrive = () => { if (location.hash === FEES) { history.replaceState(null, '', location.pathname); setFees(true); } }; arrive(); window.addEventListener('hashchange', arrive); return () => window.removeEventListener('hashchange', arrive); }, [chain]);
  const packsOn = chain === 'solana' && live.packs.mainnet, real = { on: 'mainnet' as const, open: packsOn, wallet: wallet?.chain === 'solana' ? wallet : null, connect: () => setSheet(true), trade: () => setPage('trade') };
  return <div id="glass402"><div className={`g-app sapphire${lookClass(look)}`} data-page={page} data-network={network}>
    {page !== 'packs' && <Glow look={look}/>}
    <header className="g-top"><Brand/><nav className="g-nav" aria-label="Main navigation">{pages.map(p => <button key={p} className={page === p ? 'chosen' : ''} aria-pressed={page === p} onClick={() => setPage(p)}>{p[0].toUpperCase() + p.slice(1)}{p === 'packs' && <Waiting/>}</button>)}</nav>
      <NetworkSelector network={network} onChange={next => onNetwork(next, page)}/>
      <div className="g-header-actions"><GetApp/><LookPicker look={look} onChange={setLook}/><button className="g-connect" aria-haspopup="dialog" onClick={() => setSheet(true)}>{wallet ? brief(wallet.address) : 'Connect wallet'}</button></div></header>
    {page === 'trade' && <SwapDesk key={chain} engine={engine} live={live} wallet={wallet} look={look} away={sheet} onConnect={() => setSheet(true)}/>}
    {page === 'packs' && <Suspense fallback={<p className="g-empty k-coming">Loading packs…</p>}><PacksPage look={look} real={chain === 'solana' && !inApp ? real : undefined} elsewhere={chain === 'avalanche' && live.packs.mainnet && !inApp ? () => onNetwork('solana-mainnet', 'packs') : undefined}/></Suspense>}
    {page === 'pools' && <PoolsSoon swapsOpen={live.swaps[chain]} onTrade={() => setPage('trade')} onTest={() => onNetwork('zksys-testnet', 'pools')}/>}
    {page === 'agents' && <section className="g-section g-agent-section"><AgentHome connection={wallet?.chain === 'avalanche' ? wallet : undefined}/></section>}
    <footer className="g-footer">{page === 'packs' ? <><span>Card data from Collector Crypt</span><span>{packsOn ? 'Real packs cost real money. 18+ only' : 'Packs demo, nothing here can be bought yet'}</span></> : <><span>Open beta on {engine.label}</span><span>Prices and routes from <a href={engine.router.url} target="_blank" rel="noopener noreferrer">{engine.router.name}</a></span><span>error402 never holds your coins</span></>}</footer>
    {FeeAccounts && fees && !sheet && <Suspense fallback={null}><FeeAccounts receiver={live.fees.solana?.receiver ?? null} wallet={wallet} onConnect={() => setSheet(true)} onClose={() => setFees(false)}/></Suspense>}
    {sheet && <WalletSheet chain={chain} wallets={wallets} app={live.app} onClose={() => { setSheet(false); wallets.clear(); }}/>}
  </div></div>;
}
