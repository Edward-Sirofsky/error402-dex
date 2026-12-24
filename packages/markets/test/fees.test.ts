import { getAddress } from 'viem';
import { expect, it } from 'vitest';
import { bpsFor, feeFor, isFree, isStable, rateOf, STABLECOINS as S, TOP_COINS as T } from '../src/fees.js';
import { AVALANCHE_COINS } from '../src/kyber.js';

const JOE = '0x6e84a6216eA6dACC71eE8E6b0a5B7322EEbC0fDd', me = '0x233440C6155E0aD350Ebcf33013BC9b52aD37793', rates = { receiver: me, top: 10, other: 30 };
it('is free between two stablecoins, small for the biggest coins and higher for the rest', () => {
  for (const [from, to, bps] of [[S.USDC, S.USDT, 0], [S['USDC.e'], S.AUSD, 0], [T.AVAX, S.USDC, 10], [S.USDT, T['BTC.b'], 10], [T['WETH.e'], T.sAVAX, 10], [JOE, S.USDC, 30], [T.AVAX, JOE, 30], [JOE, me, 30]] as const) { expect(bpsFor(from!, to!, rates), `${from} ${to}`).toBe(bps); expect(bpsFor(to!, from!, rates)).toBe(bps); expect(feeFor(from!, to!, rates)).toEqual(bps ? { receiver: me, bps } : null); }
  expect(feeFor(T.AVAX!, S.USDC!, null)).toBeNull(); expect(rateOf(S.USDC!, rates)).toBe(10); expect(rateOf(JOE, rates)).toBe(30);
});
it('does not care how an address is written, and never goes by a name', () => { expect(isFree(S.USDC!.toLowerCase(), S.USDT!.toLowerCase())).toBe(true); expect(isStable('USDC')).toBe(false); expect(bpsFor('USDC', 'USDT', rates)).toBe(30); });
it('has real addresses, each on one list only', () => { const all = [...Object.values(S), ...Object.values(T)]; for (const a of all) expect(getAddress(a), a).toBe(a); expect(new Set(all).size).toBe(all.length); });
it('knows every coin that the swap page starts with', () => { for (const c of AVALANCHE_COINS) expect(rateOf(c.id, rates), c.symbol).toBe(10); });
