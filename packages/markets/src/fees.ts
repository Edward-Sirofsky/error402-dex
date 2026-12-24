// What error402 takes for a swap on Avalanche: nothing between two stablecoins, a little for the biggest coins and more for
// all others. Page, server and agents all ask here, so they always agree. Coins are named by their address, because
// anybody can call a coin USDC. `npx tsx packages/markets/live/fees.ts` compares both lists with today's market.
import type { Fee, Rates } from './types.js';

type List = Record<string, string>;
/** Swaps between two of these are free. */
export const STABLECOINS: List = {
  USDC: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', USDT: '0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7', 'USDC.e': '0xA7D7079b0FEaD91F3e65f86E8915Cb59c1a4C664', 'USDT.e': '0xc7198437980c041c805A1EDcbA50c1Ce5db95118', 'DAI.e': '0xd586E7F844cEa2F87f50152665BCbc2C279D8d70',
  AUSD: '0x00000000eFE302BEAA2b3e6e1b18d08D69a9012a', USDe: '0x5d3a1Ff2b6BAb83b63cd9AD0787074081a52ef34', GHO: '0xfc421aD3C883Bf9E7C4f42dE845C4e4405799e73', FRAX: '0xD24C2Ad096400B6FBcd2ad8B24E7acBc21A1da64', EURC: '0xC891EB4cbdEFf6e073e859e987815Ed1505c2ACD',
};
/** Coins that are among the 50 largest, in the form they have on Avalanche. Bridged, wrapped and staked forms count as the coin itself. */
export const TOP_COINS: List = {
  AVAX: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', WAVAX: '0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7', sAVAX: '0x2b2C81e08f1Af8835a78Bb2A90AE924ACE0eA4bE', 'WETH.e': '0x49D5c2BdFfac6CE2BFdB6640F4F80f226bc10bAB', 'BTC.b': '0x152b9d0FdC40C096757F570A51E494bd4b943E50', 'WBTC.e': '0x50b7545627a5162F82A992c33b87aDc75187B218',
  'LINK.e': '0x5947BB275c521040051D82396192181b413227A3', 'UNI.e': '0x8eBAf22B6F053dFFeaf46f4Dd9eFA95D89ba8580', XAUt0: '0x2775d5105276781B4b85bA6eA6a6653bEeD1dd32', ENA: '0x58538e6A46E07434d7E7375Bc268D3cb839C0133', PEPE: '0xA659D083b677D6bffe1cb704E1473B896727Be6d',
};
const set = (list: List) => new Set(Object.values(list).map(a => a.toLowerCase())), stable = set(STABLECOINS), top = set(TOP_COINS);
export const isStable = (coin: string): boolean => stable.has(coin.toLowerCase());
export const isFree = (from: string, to: string): boolean => isStable(from) && isStable(to);
type Levels = Pick<Rates, 'top' | 'other'>;
/** What swaps of this coin cost with a well-known coin on the other side. */
export const rateOf = (coin: string, rates: Levels): number => isStable(coin) || top.has(coin.toLowerCase()) ? rates.top : rates.other;
/** In hundredths of a percent. One smaller coin in the pair is enough for the higher rate. */
export const bpsFor = (from: string, to: string, rates: Levels): number => isFree(from, to) ? 0 : Math.max(rateOf(from, rates), rateOf(to, rates));
export const feeFor = (from: string, to: string, rates: Rates | null): Fee | null => { const bps = rates ? bpsFor(from, to, rates) : 0; return rates && bps > 0 ? { receiver: rates.receiver, bps } : null; };
