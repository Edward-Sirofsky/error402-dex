import { describe, expect, it } from 'vitest';
import { openSwaps, OPEN_KEY } from '../src/live/open-swap';
import { onAvalanche } from '../src/live/avalanche-wallets';
import { refused, safeIcon, usable } from '../src/live/solana-wallets';
import { ENGINES } from '../src/live/engines';
import { pairFor } from '../src/live/SwapDesk';
describe('pressing a coin on the left', () => {
  const names = (chain: 'solana' | 'avalanche', press: string, from: string, to: string) => { const e = ENGINES[chain], coin = (s: string) => e.first.find(c => c.symbol === s)!; return pairFor(coin(press), coin(from), coin(to), e.start).map(c => c.symbol).join(' > '); };
  it('puts money on the paying side and turns the swap around', () => {
    expect(names('solana', 'USDC', 'SOL', 'USDC')).toBe('USDC > SOL'); expect(names('solana', 'SOL', 'USDC', 'SOL')).toBe('SOL > USDC'); expect(names('solana', 'USDT', 'SOL', 'USDC')).toBe('USDT > SOL'); expect(names('solana', 'USDT', 'USDC', 'SOL')).toBe('USDT > SOL');
    expect(names('avalanche', 'USDC', 'AVAX', 'USDC')).toBe('USDC > AVAX'); expect(names('avalanche', 'USDT', 'AVAX', 'BTC.b')).toBe('USDT > BTC.b'); expect(names('avalanche', 'AVAX', 'USDC', 'WETH.e')).toBe('AVAX > WETH.e');
  });
  it('buys all other coins with what was already there', () => { expect(names('avalanche', 'WETH.e', 'AVAX', 'USDC')).toBe('AVAX > WETH.e'); expect(names('avalanche', 'BTC.b', 'USDT', 'AVAX')).toBe('USDT > BTC.b'); expect(names('avalanche', 'WETH.e', 'WETH.e', 'USDC')).toBe('WETH.e > USDC'); });
  it('never ends with the same coin twice or two stablecoins by accident', () => { for (const chain of ['solana', 'avalanche'] as const) { const all = ENGINES[chain].first.map(c => c.symbol); for (const a of all) for (const b of all) if (a !== b) for (const c of all) { const [x, y] = names(chain, c, a, b).split(' > '); expect(x).not.toBe(y); if (c !== a && c !== b) expect([x, y].filter(s => s === 'USDC' || s === 'USDT').length).toBeLessThan(2); } } });
  it('hides two known coins from the Avalanche list but still knows them', () => { const e = ENGINES.avalanche, hidden = e.first.filter(c => e.quiet.includes(c.id)).map(c => c.symbol); expect(hidden.sort()).toEqual(['LINK.e', 'sAVAX']); expect(ENGINES.solana.quiet).toEqual([]); });
});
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
