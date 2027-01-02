// Connecting a wallet on the main networks. The last one used is connected again after a refresh, if it still allows that.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChainId } from '../../../markets/src/types';
import { avalancheWallets, connectAvalanche, listenForAvalancheWallets } from './avalanche-wallets';
import { brief, useSheet } from './CoinPicker';
import type { Wallet } from './engines';
import { near, NEAR_ICON, NEAR_NAME, nearWallet, useNear } from './near';
import { phoneWallet, usePhone } from './phone';
import { NearChoice, PhoneChoice, PhoneCode } from './PhoneCode';
import { connectSolana, listenForSolanaWallets, solanaWallets } from './solana-wallets';

const LAST = (chain: ChainId) => `error402-wallet-${chain}`;
const last = (chain: ChainId) => { try { return localStorage.getItem(LAST(chain)); } catch { return null; } };
const keep = (chain: ChainId, name: string | null) => { try { if (name) localStorage.setItem(LAST(chain), name); else localStorage.removeItem(LAST(chain)); } catch {} };
export type Found = { name: string; icon: string | null; connect: (silent?: boolean) => Promise<Wallet | null> };
export function useWallets(chain: ChainId) {
  const here = useNear().at !== 'none', list = useCallback((): Found[] => [...(here ? [{ name: NEAR_NAME, icon: NEAR_ICON, connect: async (silent?: boolean) => await near().connect(!!silent) ? nearWallet(chain) : null }] : []), ...(chain === 'solana' ? solanaWallets().map(w => ({ name: w.name, icon: w.icon, connect: async (silent?: boolean) => { const c = await connectSolana(w, silent); return c && { chain: 'solana' as const, ...c }; } })) : avalancheWallets().map(w => ({ name: w.name, icon: w.icon, connect: async (silent?: boolean) => { const c = await connectAvalanche(w, silent); return c && { chain: 'avalanche' as const, ...c }; } })))], [chain, here]);
  const [found, setFound] = useState<Found[]>([]), [wallet, setWallet] = useState<Wallet | null>(null), [busy, setBusy] = useState(''), [error, setError] = useState(''), tried = useRef(false);
  useEffect(() => { const tell = () => setFound(list()); tell(); const stop = (chain === 'solana' ? listenForSolanaWallets : listenForAvalancheWallets)(tell); tell(); return stop; }, [chain, list]);
  const connect = useCallback(async (w: Found, silent = false) => {
    if (!silent) { setBusy(w.name); setError(''); }
    try { const made = await w.connect(silent); if (made) { setWallet(made); keep(chain, w.name); return true; } } catch (e) { if (!silent) setError((e as Error).message); } finally { if (!silent) setBusy(''); }
    return false;
  }, [chain]);
  useEffect(() => { const name = last(chain), w = found.find(f => f.name === name); if (!w || tried.current || wallet) return; tried.current = true; void connect(w, true); }, [found, wallet, chain, connect]);
  // The 402 app on a phone, once it scanned the code. It stays connected for this tab, on both networks.
  const onPhone = usePhone().at === 'on'; useEffect(() => { if (!onPhone) return; tried.current = true; keep(chain, null); setWallet(w => w ?? phoneWallet(chain)); }, [onPhone, chain]);
  // A wallet that moves to another account is connected again with that account; one that logs out is dropped.
  useEffect(() => { if (!wallet) return; return wallet.watch(next => { const w = found.find(f => f.name === wallet.name); setWallet(null); if (next && w) void connect(w, true); }); }, [wallet, found, connect]);
  const disconnect = useCallback(() => { setWallet(w => { w?.close(); return null; }); keep(chain, null); }, [chain]);
  return { found, wallet, connect, disconnect, busy, error, clear: () => setError('') };
}
export type Wallets = ReturnType<typeof useWallets>;
const GET: Record<ChainId, { name: string; url: string }[]> = {
  solana: [{ name: 'Jupiter', url: 'https://jup.ag/mobile' }, { name: 'Phantom', url: 'https://phantom.com/download' }, { name: 'Solflare', url: 'https://www.solflare.com/download/' }, { name: 'Backpack', url: 'https://backpack.app/download' }],
  avalanche: [{ name: 'Core', url: 'https://core.app/' }, { name: 'MetaMask', url: 'https://metamask.io/download' }],
};
/** On a phone a wallet can only reach a page that is open in its own browser, so these links open it there. */
export function openInWallet(chain: ChainId, page: string): { name: string; url: string }[] {
  const at = encodeURIComponent(page), from = encodeURIComponent(new URL(page).origin);
  return chain === 'solana' ? [{ name: 'Phantom', url: `https://phantom.app/ul/browse/${at}?ref=${from}` }, { name: 'Solflare', url: `https://solflare.com/ul/v1/browse/${at}?ref=${from}` }, { name: 'Backpack', url: `https://backpack.app/ul/v1/browse/${at}?ref=${from}` }] : [{ name: 'MetaMask', url: `https://metamask.app.link/dapp/${page.replace(/^https?:\/\//, '')}` }];
}
export function WalletSheet({ chain, wallets, app = false, onClose }: { chain: ChainId; wallets: Wallets; /** Offers the 402 app. */ app?: boolean; onClose: () => void }) {
  const [scan, setScan] = useState(false);
  const { found, wallet, busy, error } = wallets, box = useSheet(onClose), [copied, setCopied] = useState(false), label = chain === 'solana' ? 'Solana' : 'Avalanche', phone = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && !found.length;
  const mine = found.find(w => w.name === NEAR_NAME), others = found.filter(w => w !== mine);
  const icon = (w: { name: string; icon: string | null }) => <span className="m-coin" aria-hidden="true">{w.icon ? <img src={w.icon} alt="" width="32" height="32"/> : w.name[0]}</span>;
  return <div className="m-veil" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="m-sheet m-small" ref={box} role="dialog" aria-modal="true" aria-label={wallet ? 'Your wallet' : 'Connect a wallet'} tabIndex={-1}>
    <header><h3>{wallet ? 'Your wallet' : `Connect ${/^[AEIOU]/.test(label) ? 'an' : 'a'} ${label} wallet`}</h3><button className="m-close" aria-label="Close" onClick={onClose}>×</button></header>
    {wallet ? <><div className="m-wallet">{icon(wallet)}<span><strong>{wallet.name}</strong><small>{brief(wallet.address)}</small></span></div>
      <div className="m-two"><button className="g-secondary" onClick={() => { void navigator.clipboard?.writeText(wallet.address).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }).catch(() => {}); }}>{copied ? 'Copied' : 'Copy address'}</button><button className="g-secondary" onClick={() => { wallets.disconnect(); onClose(); }}>Disconnect</button></div></>
    : scan ? <PhoneCode onDone={onClose} onBack={() => setScan(false)}/>
    : <>{mine && <NearChoice disabled={!!busy} busy={busy === mine.name} onClick={() => void wallets.connect(mine).then(ok => { if (ok) onClose(); })}/>}{app && <PhoneChoice disabled={!!busy} onClick={() => setScan(true)}/>}{others.length > 0 && <ul className="m-list">{others.map(w => <li key={w.name}><button type="button" disabled={!!busy} onClick={() => void wallets.connect(w).then(ok => { if (ok) onClose(); })}>{icon(w)}<span><strong>{w.name}</strong><small>{busy === w.name ? 'Confirm in your wallet…' : 'Found in this browser'}</small></span></button></li>)}</ul>}
      {phone && <><p className="m-note">Open this page inside your wallet app:</p><ul className="m-list">{openInWallet(chain, location.href).map(w => <li key={w.name}><a href={w.url}>{icon({ name: w.name, icon: null })}<span><strong>{w.name}</strong><small>Opens this page in the app</small></span></a></li>)}</ul><p className="m-note">{chain === 'solana' ? 'Another wallet, such as Jupiter' : 'Another wallet, such as Core'}? Open error402 in the browser inside its app.</p></>}
      {!found.length && !phone && <><p className="m-note">No {label} wallet was found in this browser. Install one, then refresh this page.</p><ul className="m-list">{GET[chain].map(w => <li key={w.name}><a href={w.url} target="_blank" rel="noopener noreferrer">{icon({ name: w.name, icon: null })}<span><strong>{w.name}</strong><small>Get it from its own website</small></span></a></li>)}</ul></>}
      {error && <p className="m-error" role="alert">{error}</p>}<p className="m-note">Connecting only shares your address. Every payment still needs your OK in the wallet.</p></>}
  </div></div>;
}
