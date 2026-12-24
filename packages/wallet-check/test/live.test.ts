import { describe, expect, it } from 'vitest';
import { openSwaps, OPEN_KEY } from '../src/live/open-swap';
import { onAvalanche } from '../src/live/avalanche-wallets';
import { refused, safeIcon, usable } from '../src/live/solana-wallets';
const swap = { key: 'k', chain: 'solana' as const, wallet: 'w', label: '1 SOL for USDC', at: 1, id: null };
describe('swaps on their way', () => {
  const memory = (start = '[]') => { const m = new Map([[OPEN_KEY, start]]); return () => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }); };
  it('are written down, changed and removed', () => { const s = openSwaps(memory()); expect(s.add(swap)).toBe(true); s.change('k', { id: 'x' }); expect(s.of('solana', 'w')).toEqual([{ ...swap, id: 'x' }]); expect(s.of('avalanche', 'w')).toEqual([]); expect(s.of('solana', 'other')).toEqual([]); s.drop('k'); expect(s.read()).toEqual([]); });
  it('say so when the browser cannot remember them, and survive damaged notes', () => { expect(openSwaps(() => { throw new Error('blocked'); }).add(swap)).toBe(false); expect(openSwaps(() => ({ getItem: () => null, setItem: () => {} })).add(swap)).toBe(false); for (const bad of ['nonsense', '{}', '[null,{"key":1}]']) expect(openSwaps(memory(bad)).read()).toEqual([]); });
});
describe('wallets', () => {
  const wallet = (over: object = {}, features: object = {}) => ({ name: 'Jupiter', chains: ['solana:mainnet'], accounts: [], features: { 'standard:connect': { connect: async () => ({ accounts: [] }) }, 'solana:signTransaction': { signTransaction: async () => [], supportedTransactionVersions: ['legacy', 0] }, ...features }, ...over });
  it('only lists wallets that can really sign here', () => { expect(usable(wallet())!.name).toBe('Jupiter'); for (const bad of [null, 5, {}, wallet({ chains: ['sui:mainnet'] }), wallet({}, { 'solana:signTransaction': undefined }), wallet({}, { 'solana:signTransaction': { signTransaction: () => {}, supportedTransactionVersions: ['legacy'] } })]) expect(usable(bad)).toBeNull(); });
  it('never loads a wallet picture from another website', () => { expect(safeIcon('https://evil.test/x.png')).toBeNull(); expect(safeIcon('data:text/html,<b>')).toBeNull(); expect(safeIcon('data:image/png;base64,AAAA')).toBeTruthy(); });
  it('explains a closed request and passes on what the wallet said', () => { expect(refused({ message: 'User rejected the request.' }).message).toContain('You closed'); expect(refused(new Error('Ledger locked')).message).toContain('Ledger locked'); });
  const me = '0x1111111111111111111111111111111111111111' as const, provider = (chain: string, over: (m: string) => unknown = () => undefined) => { const seen: string[] = []; let now = chain; return { seen, request: async ({ method }: { method: string }) => { seen.push(method); const r = over(method); if (r instanceof Error) throw r; if (r !== undefined) return r; if (method === 'eth_chainId') return now; if (method === 'eth_accounts') return [me]; if (/switch|add/.test(method)) { now = '0xa86a'; return null; } } } as any; };
  it('moves the wallet to Avalanche, adds the network when it is missing, and checks both', async () => {
    const there = provider('0xa86a'); await onAvalanche(there, me); expect(there.seen).toEqual(['eth_chainId', 'eth_accounts']); const away = provider('0x1'); await onAvalanche(away, me); expect(away.seen).toContain('wallet_switchEthereumChain');
    const unknown = provider('0x1', m => m === 'wallet_switchEthereumChain' ? Object.assign(new Error('x'), { code: 4902 }) : undefined); await onAvalanche(unknown, me); expect(unknown.seen).toContain('wallet_addEthereumChain');
    await expect(onAvalanche(provider('0x1', m => m === 'wallet_switchEthereumChain' ? Object.assign(new Error('x'), { code: 4001 }) : undefined), me)).rejects.toThrow('Nothing was sent'); await expect(onAvalanche(provider('0x1', m => /switch|add/.test(m) ? null : undefined), me)).rejects.toThrow('still on another network'); await expect(onAvalanche(provider('0xa86a', m => m === 'eth_accounts' ? ['0x2222222222222222222222222222222222222222'] : undefined), me)).rejects.toThrow('different account');
  });
});
