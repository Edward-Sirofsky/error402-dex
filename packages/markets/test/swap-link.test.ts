import { describe, expect, it } from 'vitest';
import { readSwapLink, swapUrl } from '../src/swap-link.js';
const AVAX = '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', USDC = '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', ask = { chain: 'avalanche' as const, from: AVAX, to: USDC, amount: '1.5' };
describe('swap links', () => {
  it('carries two coins and an amount behind the #, and reads them back', () => { const url = new URL(swapUrl('https://beta.error402.io/x?y=1', ask)); expect(url.origin + url.pathname + url.search).toBe('https://beta.error402.io/'); expect(readSwapLink(url.hash)).toEqual({ ask }); expect(readSwapLink(url.hash.toLowerCase())).toEqual({ ask }); });
  it('is not confused by other links', () => { for (const hash of ['', '#agents', '#trade={}', '#sponsor=abc']) expect(readSwapLink(hash)).toBeNull(); });
  it('refuses anything else: more fields, other chains, the same coin, odd amounts', () => {
    const base = `#swap=avalanche&from=${AVAX}&to=${USDC}&amount=1`;
    for (const hash of [`${base}&recipient=${USDC}`, `${base}&amount=2`, base.replace('avalanche', 'solana'), base.replace(USDC, AVAX), base.replace(USDC, '0x123'), base.replace(/=1$/, '=0'), base.replace(/=1$/, '=0.000'), base.replace(/=1$/, '=-1'), base.replace(/=1$/, '=1e9'), base.replace(/=1$/, '=1,5'), '#swap=avalanche', `${base}${'0'.repeat(400)}`]) expect(readSwapLink(hash), hash.slice(0, 160)).toEqual({ ask: null });
    expect(() => swapUrl('https://beta.error402.io', { ...ask, amount: '0' })).toThrow();
  });
});
