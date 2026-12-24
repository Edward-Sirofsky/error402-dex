// Finds every wallet for Avalanche that announces itself (EIP-6963): Core, MetaMask, Rabby and others.
import { getAddress, isAddress, type Address } from 'viem';
import { AVALANCHE } from '../../../markets/src/kyber';
import { SwapError } from '../../../markets/src/types';
import type { Provider } from '../wallet';
import { safeIcon } from './solana-wallets';
export type AvalancheWallet = { name: string; icon: string | null; provider: Provider };
export type AvalancheConnection = { address: Address; name: string; icon: string | null; provider: Provider; watch: (changed: (address: string | null) => void) => () => void; close: () => void };
let found: AvalancheWallet[] = [], listening = false; const listeners = new Set<() => void>();
const add = (w: AvalancheWallet) => { if (found.some(f => f.provider === w.provider || f.name === w.name)) return; found = [...found, w]; for (const tell of listeners) tell(); };
export function listenForAvalancheWallets(tell: () => void): () => void {
  listeners.add(tell);
  if (!listening) {
    listening = true;
    window.addEventListener('eip6963:announceProvider', event => { const d = (event as CustomEvent<{ info?: { name?: unknown; icon?: unknown }; provider?: Provider }>).detail, name = typeof d?.info?.name === 'string' ? d.info.name.trim().slice(0, 40) : ''; if (name && typeof d.provider?.request === 'function') add({ name, icon: safeIcon(d.info!.icon), provider: d.provider }); });
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    // Older wallets only leave themselves in the window. They are used when nothing announced itself.
    setTimeout(() => { if (found.length) return; const w = window as unknown as { avalanche?: Provider; ethereum?: Provider & { isMetaMask?: boolean } }; if (typeof w.avalanche?.request === 'function') add({ name: 'Core', icon: null, provider: w.avalanche }); else if (typeof w.ethereum?.request === 'function') add({ name: w.ethereum.isMetaMask ? 'MetaMask' : 'Browser wallet', icon: null, provider: w.ethereum }); }, 400);
  }
  return () => { listeners.delete(tell); };
}
export const avalancheWallets = (): AvalancheWallet[] => found;
export async function connectAvalanche(wallet: AvalancheWallet, silent = false): Promise<AvalancheConnection | null> {
  let accounts: unknown;
  try { accounts = await wallet.provider.request({ method: silent ? 'eth_accounts' : 'eth_requestAccounts' }); } catch (error) { if (silent) return null; const e = error as { code?: number }; throw new SwapError(e?.code === 4001 ? 'You closed the request in your wallet.' : e?.code === -32002 ? `${wallet.name} is already asking you something. Open it and finish that first.` : `${wallet.name} did not connect. Unlock it and try again.`); }
  const first = Array.isArray(accounts) ? accounts[0] : null; if (typeof first !== 'string' || !isAddress(first, { strict: false })) { if (silent) return null; throw new SwapError(`${wallet.name} did not share an account.`); }
  const address = getAddress(first);
  return { address, name: wallet.name, icon: wallet.icon, provider: wallet.provider, close: () => {},
    watch(changed) {
      const look = () => { void (wallet.provider.request({ method: 'eth_accounts' }) as Promise<string[]>).then(list => { const next = list?.[0]; if (!next) changed(null); else if (getAddress(next) !== address) changed(getAddress(next)); }).catch(() => {}); };
      wallet.provider.on?.('accountsChanged', look); return () => wallet.provider.removeListener?.('accountsChanged', look);
    } };
}
/** Every wallet stays on one network at a time. This moves it to Avalanche and makes sure that it really is there. */
export async function onAvalanche(provider: Provider, address: Address): Promise<void> {
  const at = async () => Number(await provider.request({ method: 'eth_chainId' }));
  if (await at() !== AVALANCHE.id) {
    try { await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: AVALANCHE.hex }] }); }
    catch (error) {
      const e = error as { code?: number; data?: { originalError?: { code?: number } } };
      if (e?.code === 4001) throw new SwapError('Your wallet has to be on Avalanche for this swap. Nothing was sent.');
      if (e?.code !== 4902 && e?.data?.originalError?.code !== 4902 && e?.code !== -32603) throw new SwapError('Switch your wallet to Avalanche, then try again. Nothing was sent.');
      try { await provider.request({ method: 'wallet_addEthereumChain', params: [{ chainId: AVALANCHE.hex, chainName: AVALANCHE.name, nativeCurrency: { name: 'Avalanche', symbol: 'AVAX', decimals: 18 }, rpcUrls: [AVALANCHE.rpc], blockExplorerUrls: [AVALANCHE.explorer] }] }); } catch { throw new SwapError('Switch your wallet to Avalanche, then try again. Nothing was sent.'); }
    }
    if (await at() !== AVALANCHE.id) throw new SwapError('Your wallet is still on another network. Switch it to Avalanche, then try again.');
  }
  const accounts = await provider.request({ method: 'eth_accounts' }) as string[]; if (!accounts?.[0] || getAddress(accounts[0]) !== address) throw new SwapError('Your wallet is on a different account now. Connect it again.');
}
