// Finds Solana wallets through the Wallet Standard, which Jupiter, Phantom, Solflare, Backpack and others announce themselves with.
import { fromBase64, isSolanaAddress, toBase64 } from '../../../markets/src/base58';
import { SwapError } from '../../../markets/src/types';
export type SolanaChain = 'solana:mainnet' | 'solana:devnet';
type Account = { address: string; publicKey: Uint8Array; chains: readonly string[]; features: readonly string[] };
type Signer = { signTransaction: (...inputs: { account: Account; transaction: Uint8Array; chain: string }[]) => Promise<readonly { signedTransaction: Uint8Array }[]>; supportedTransactionVersions?: readonly unknown[] };
type Standard = { name: string; icon?: string; chains: readonly string[]; accounts: readonly Account[]; features: Record<string, unknown> };
export type SolanaWallet = { name: string; icon: string | null; raw: Standard };
export type SolanaConnection = { address: string; name: string; icon: string | null; sign: (transactions: string[], chain: SolanaChain) => Promise<string[]>; watch: (changed: (address: string | null) => void) => () => void; close: () => void };

const signer = (w: Standard) => w.features['solana:signTransaction'] as Signer | undefined;
const connector = (w: Standard) => w.features['standard:connect'] as { connect: (input?: { silent?: boolean }) => Promise<{ accounts: readonly Account[] }> } | undefined;
const events = (w: Standard) => w.features['standard:events'] as { on: (event: 'change', run: (change: { accounts?: readonly Account[] }) => void) => () => void } | undefined;
/** A picture a wallet brings along must be part of its message, never a link to somewhere else. */
export const safeIcon = (icon: unknown): string | null => typeof icon === 'string' && icon.length < 200_000 && /^data:image\/(svg\+xml|png|webp|jpeg|gif)[;,]/i.test(icon) ? icon : null;
export function usable(raw: unknown): SolanaWallet | null {
  const w = raw as Standard | null; if (!w || typeof w.name !== 'string' || !Array.isArray(w.chains) || !w.features || typeof w.features !== 'object') return null;
  if (!w.chains.includes('solana:mainnet') || typeof connector(w)?.connect !== 'function' || typeof signer(w)?.signTransaction !== 'function' || !(signer(w)!.supportedTransactionVersions ?? []).includes(0)) return null;
  return { name: w.name.slice(0, 40), icon: safeIcon(w.icon), raw: w };
}
let found: SolanaWallet[] = [], listening = false; const listeners = new Set<() => void>();
function register(...wallets: unknown[]): () => void {
  const added = wallets.map(usable).filter(w => w !== null).filter(w => !found.some(f => f.raw === w.raw)); if (added.length) { found = [...found, ...added]; for (const tell of listeners) tell(); }
  return () => { found = found.filter(f => !added.includes(f)); for (const tell of listeners) tell(); };
}
export function listenForSolanaWallets(tell: () => void): () => void {
  listeners.add(tell);
  if (!listening) {
    listening = true; const api = Object.freeze({ register });
    window.addEventListener('wallet-standard:register-wallet', event => { const call = (event as CustomEvent<unknown>).detail; if (typeof call === 'function') try { call(api); } catch { /* A broken extension must not break the page. */ } });
    window.dispatchEvent(new CustomEvent('wallet-standard:app-ready', { detail: api }));
  }
  return () => { listeners.delete(tell); };
}
export const solanaWallets = (): SolanaWallet[] => found;
/** What went wrong in a wallet that was asked to sign. Without a signature nothing can have been sent. */
export function refused(error: unknown): SwapError {
  if (error instanceof SwapError) return error;
  const e = error as { code?: unknown; message?: unknown } | null, said = typeof e?.message === 'string' ? e.message.replace(/\s+/g, ' ').trim().slice(0, 140) : '';
  return new SwapError(e?.code === 4001 || /reject|denied|declin|cancel|closed/i.test(said) ? 'You closed the request in your wallet, so nothing was sent.' : `Your wallet could not sign this, so nothing was sent.${said ? ` It said: “${said}”.` : ''}`);
}
export async function connectSolana(wallet: SolanaWallet, silent = false): Promise<SolanaConnection | null> {
  let accounts: readonly Account[];
  try { accounts = (await connector(wallet.raw)!.connect(silent ? { silent: true } : undefined)).accounts; } catch (error) { if (silent) return null; throw /reject|denied|cancel|closed/i.test(String((error as Error)?.message)) ? new SwapError('You closed the request in your wallet.') : new SwapError(`${wallet.name} did not connect. Unlock it and try again.`); }
  const account = accounts?.find(a => isSolanaAddress(a?.address)); if (!account) { if (silent) return null; throw new SwapError(`${wallet.name} did not share a Solana account.`); }
  return { address: account.address, name: wallet.name, icon: wallet.icon,
    async sign(transactions, chain) {
      // The wallet may have been switched to another account since it was connected.
      const current = wallet.raw.accounts.find(a => a.address === account.address) ?? account;
      if (chain === 'solana:devnet' && !wallet.raw.chains.includes(chain)) throw new SwapError(`${wallet.name} does not support Solana's test network.`);
      let out; try { out = await signer(wallet.raw)!.signTransaction(...transactions.map(t => ({ account: current, transaction: fromBase64(t), chain }))); } catch (error) { throw refused(error); }
      if (!Array.isArray(out) || out.length !== transactions.length || out.some(o => !(o?.signedTransaction instanceof Uint8Array || ArrayBuffer.isView(o?.signedTransaction)))) throw new SwapError('Your wallet did not sign everything, so nothing was sent.');
      return out.map(o => toBase64(Uint8Array.from(o.signedTransaction)));
    },
    watch: changed => events(wallet.raw)?.on('change', ({ accounts: next }) => { if (!next || next.some(a => a.address === account.address)) return; changed(next.find(a => isSolanaAddress(a.address))?.address ?? null); }) ?? (() => {}),
    close: () => { void (wallet.raw.features['standard:disconnect'] as { disconnect?: () => Promise<void> } | undefined)?.disconnect?.().catch(() => {}); } };
}
