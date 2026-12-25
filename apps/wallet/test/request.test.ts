import { describe, expect, it } from 'vitest';
import { SOL } from '../../../packages/markets/src/jupiter';
import { BTC, ETH, ETHEREUM_COINS } from '../src/net/networks';
import { readCode, requestLink } from '../src/net/request';
import { readAddress } from '../src/net/address';
const SITES = ['https://beta.error402.io'], EVM = '0x9858EfFD232B4033E47d90003D41EC34EcaEda94', USDC = ETHEREUM_COINS[1]!, SOLANA = 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk', BITCOIN = 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', MINT = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', read = (t: string) => readCode(t, SITES);
describe('codes this app makes', () => {
  it('come back as exactly the same payment', () => {
    expect(read(requestLink('bitcoin', BITCOIN, BTC, 12_345n))).toEqual({ kind: 'pay', request: { net: 'bitcoin', to: BITCOIN, coin: null, amount: { text: '0.00012345' } } }); expect(read(requestLink('ethereum', EVM, ETH, 5n * 10n ** 17n))).toEqual({ kind: 'pay', request: { net: 'ethereum', to: EVM, coin: null, amount: { units: 5n * 10n ** 17n } } });
    expect(read(requestLink('avalanche', EVM, { ...USDC, id: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E' }, 25_000_000n))).toEqual({ kind: 'pay', request: { net: 'avalanche', to: EVM, coin: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', amount: { units: 25_000_000n } } }); expect(read(requestLink('zksys', EVM, { ...ETH }, 7n))).toMatchObject({ request: { net: 'zksys', amount: { units: 7n } } });
    expect(read(requestLink('solana', SOLANA, SOL, 1_500_000_000n))).toEqual({ kind: 'pay', request: { net: 'solana', to: SOLANA, coin: null, amount: { text: '1.5' } } }); expect(read(requestLink('solana', SOLANA, { id: MINT, native: false, decimals: 6 }, 2_000_000n))).toEqual({ kind: 'pay', request: { net: 'solana', to: SOLANA, coin: MINT, amount: { text: '2' } } });
    expect(requestLink('bitcoin', BITCOIN, BTC, null)).toBe(BITCOIN);
  });
});
describe('codes from others', () => {
  it('never mix up the coin and the receiver', () => { const link = `ethereum:${USDC.id}@1/transfer?address=${EVM}&uint256=1e6`; expect(read(link)).toEqual({ kind: 'pay', request: { net: 'ethereum', to: EVM, coin: USDC.id, amount: { units: 1_000_000n } } }); expect(readAddress(link, 'ethereum').address).toBeNull(); expect(read(`ethereum:${USDC.id}@1/transfer?uint256=5`)).toMatchObject({ kind: 'none' }); });
  it('read whole numbers however they are written, and nothing in between', () => { const v = (t: string) => read(`ethereum:${EVM}?value=${t}`); expect(v('2.014e18')).toMatchObject({ request: { net: 'ethereum', amount: { units: 2_014_000_000_000_000_000n } } }); for (const bad of ['1.5', '-1', '0', 'abc', '1e99', '0x10', '1.55e1', '']) expect(v(bad)).toMatchObject({ kind: 'none' }); });
  it('stop everything that is more than a payment', () => {
    for (const bad of [`ethereum:${USDC.id}@1/approve?address=${EVM}&uint256=5`, `ethereum:${EVM}@137?value=5`, `ethereum:${USDC.id}@1/transfer?address=${EVM}&uint256=5&value=9`, 'solana:https%3A%2F%2Fevil.com%2Fpay', 'solana:https://evil.com/pay', `solana:${SOLANA}?amount=1&reference=${SOLANA}`, `solana:${SOLANA}?amount=1&memo=hi`, `solana:${SOLANA}?amount=-1`, `solana:${SOLANA}?amount=1&spl-token=nope`, `bitcoin:${BITCOIN}?amount=1&req-thing=2`, `bitcoin:${BITCOIN}?amount=1,5`, 'bitcoin:', `ethereum:evil.eth?value=5`, 'https://evil.com/gift/abcd1234', 'https://beta.error402.io.evil.com/gift/abcd1234', 'hello']) expect(read(bad), bad).toMatchObject({ kind: 'none' });
    expect(read(`0x${'ab'.repeat(32)}`)).toMatchObject({ problem: expect.stringMatching(/secret key/) }); expect(read('abandon '.repeat(11) + 'about')).toMatchObject({ problem: expect.stringMatching(/recovery words/) });
  });
  it('know which networks an address can be for', () => { expect(read(EVM.toLowerCase())).toEqual({ kind: 'address', address: EVM, nets: ['ethereum', 'avalanche', 'zksys'] }); expect(read(BITCOIN)).toEqual({ kind: 'address', address: BITCOIN, nets: ['bitcoin'] }); expect(read(` ${SOLANA}\n`)).toEqual({ kind: 'address', address: SOLANA, nets: ['solana'] }); });
  it('open our own gifts and connections, and no other page', () => {
    expect(read('https://beta.error402.io/gift/AbCd1234')).toEqual({ kind: 'site', path: '/gift/AbCd1234' }); expect(read(`https://beta.error402.io/#connect=${'a'.repeat(22)}.${'b'.repeat(43)}`)).toMatchObject({ kind: 'connect', code: { id: 'a'.repeat(22) } }); expect(read('https://beta.error402.io/')).toMatchObject({ kind: 'none' }); expect(read('https://beta.error402.io/gift/a?x=<script>')).toMatchObject({ kind: 'none' });
  });
});
