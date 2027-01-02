// Connecting a wallet on the main networks. The last one used is connected again after a refresh, if it still allows that.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChainId } from '../../../markets/src/types';
import { avalancheWallets, connectAvalanche, listenForAvalancheWallets } from './avalanche-wallets';
import { brief, useSheet } from './CoinPicker';
import type { Wallet } from './engines';
import { near, NEAR_ICON, NEAR_NAME, nearWallet, useNear } from './near';
import { phoneWallet, usePhone } from './phone';
import { PhoneCode } from './PhoneCode';
import { ChainIcon } from '../NetworkSelector';
import { connectSolana, listenForSolanaWallets, solanaWallets } from './solana-wallets';
import { logoOf, type Other, WalletChoices } from './WalletChoices';

const LAST = (chain: ChainId) => `error402-wallet-${chain}`;
const last = (chain: ChainId) => { try { return localStorage.getItem(LAST(chain)); } catch { return null; } };
const keep = (chain: ChainId, name: string | null) => { try { if (name) localStorage.setItem(LAST(chain), name); else localStorage.removeItem(LAST(chain)); } catch {} };
export type Found = { name: string; icon: string | null; connect: (silent?: boolean) => Promise<Wallet | null> };
/** `own`: also offers the 402 wallet in this browser. It does not know the practice network. */
export function useWallets(chain: ChainId, own = true) {
  const here = useNear().at !== 'none' && own, list = useCallback((): Found[] => [...(here ? [{ name: NEAR_NAME, icon: NEAR_ICON, connect: async (silent?: boolean) => await near().connect(!!silent) ? nearWallet(chain) : null }] : []), ...(chain === 'solana' ? solanaWallets().map(w => ({ name: w.name, icon: w.icon, connect: async (silent?: boolean) => { const c = await connectSolana(w, silent); return c && { chain: 'solana' as const, ...c }; } })) : avalancheWallets().map(w => ({ name: w.name, icon: w.icon, connect: async (silent?: boolean) => { const c = await connectAvalanche(w, silent); return c && { chain: 'avalanche' as const, ...c }; } })))], [chain, here]);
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
/** The wallets people know, in the order they are shown, with where to get each one. */
const KNOWN: Record<ChainId, { name: string; url: string }[]> = {
  solana: [{ name: 'MetaMask', url: 'https://metamask.io/download' }, { name: 'Phantom', url: 'https://phantom.com/download' }, { name: 'Solflare', url: 'https://www.solflare.com/download/' }, { name: 'Backpack', url: 'https://backpack.app/download' }, { name: 'Jupiter', url: 'https://jup.ag/mobile' }],
  avalanche: [{ name: 'MetaMask', url: 'https://metamask.io/download' }, { name: 'Core', url: 'https://core.app/' }, { name: 'Rabby', url: 'https://rabby.io/' }],
};
/** On a phone a wallet can only reach a page that is open in its own browser, so these links open it there. */
export function openInWallet(chain: ChainId, page: string): { name: string; url: string }[] {
  const at = encodeURIComponent(page), from = encodeURIComponent(new URL(page).origin), metamask = { name: 'MetaMask', url: `https://metamask.app.link/dapp/${page.replace(/^https?:\/\//, '')}` };
  return chain === 'solana' ? [metamask, { name: 'Phantom', url: `https://phantom.app/ul/browse/${at}?ref=${from}` }, { name: 'Solflare', url: `https://solflare.com/ul/v1/browse/${at}?ref=${from}` }, { name: 'Backpack', url: `https://backpack.app/ul/v1/browse/${at}?ref=${from}` }] : [metamask];
}
const plain = (name: string) => name.toLowerCase().replace(/ wallet$/, '');
/** Everybody else's wallets: the ones that are here first, then the known ones that are not. */
export function otherWallets(chain: ChainId, found: Found[], page: string, phone: boolean, connect: (w: Found) => void, busy = ''): Other[] {
  const rank = (w: Found) => { const i = KNOWN[chain].findIndex(k => plain(k.name) === plain(w.name)); return i < 0 ? 99 : i; }, here = [...found].sort((a, b) => rank(a) - rank(b)).map(w => ({ name: w.name, icon: w.icon ?? logoOf(w.name), note: busy === w.name ? 'Confirm…' : 'Ready', ready: true, onClick: () => connect(w) })), has = (name: string) => found.some(w => plain(w.name) === plain(name));
  // The browser inside a wallet's own app only ever has that one wallet.
  return phone ? here.length ? here : openInWallet(chain, page).map(w => ({ ...w, note: 'Open app' })) : [...here, ...KNOWN[chain].filter(w => !has(w.name)).map(w => ({ ...w, note: 'Get it' }))];
}
export const onPhoneScreen = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export function WalletSheet({ chain, wallets, app = false, own = true, onClose }: { chain: ChainId; wallets: Wallets; /** Offers the 402 app. */ app?: boolean; /** Offers the 402 wallets at all. They do not know the practice network. */ own?: boolean; onClose: () => void }) {
  const [scan, setScan] = useState(false), { found, wallet, busy, error } = wallets, box = useSheet(onClose), [copied, setCopied] = useState(false), phone = onPhoneScreen();
  const mine = found.find(w => w.name === NEAR_NAME), pick = (w: Found) => void wallets.connect(w).then(ok => { if (ok) onClose(); }), others = otherWallets(chain, found.filter(w => w !== mine), location.href, phone, pick, busy);
  return <div className="m-veil" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="m-sheet m-small" ref={box} role="dialog" aria-modal="true" aria-label={wallet ? 'Your wallet' : 'Connect a wallet'} tabIndex={-1}>
    <header><h3>{wallet ? 'Your wallet' : 'Connect wallet'}</h3>{!wallet && <span className="c-net"><ChainIcon family={chain}/>{chain === 'solana' ? 'Solana' : 'Avalanche'}</span>}<button className="m-close" aria-label="Close" onClick={onClose}>×</button></header>
    {wallet ? <><div className="m-wallet"><span className="m-coin" aria-hidden="true">{wallet.icon ?? logoOf(wallet.name) ? <img src={(wallet.icon ?? logoOf(wallet.name))!} alt="" width="32" height="32"/> : wallet.name[0]}</span><span><strong>{wallet.name}</strong><small>{brief(wallet.address)}</small></span></div>
      <div className="m-two"><button className="g-secondary" onClick={() => { void navigator.clipboard?.writeText(wallet.address).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1600); }).catch(() => {}); }}>{copied ? 'Copied' : 'Copy address'}</button><button className="g-secondary" onClick={() => { wallets.disconnect(); onClose(); }}>Disconnect</button></div></>
    : scan ? <PhoneCode onDone={onClose} onBack={() => setScan(false)}/>
    : <div className="c-scroll"><WalletChoices here={!own || (phone && !mine) ? null : !!mine} asking={!!mine && busy === mine.name} busy={!!busy} onHere={() => mine && pick(mine)} onPhone={app && own ? () => setScan(true) : undefined} others={others} label={phone && !found.length ? 'Open error402 in another wallet' : own ? 'Other wallets' : 'Wallets'}/>
      {error && <p className="m-error" role="alert">{error}</p>}<p className="c-fine">Connecting only shares your address.</p></div>}
  </div></div>;
}
