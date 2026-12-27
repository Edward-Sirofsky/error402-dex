// What error402 takes for a swap: nothing between two stablecoins, a little for the biggest coins and more for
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
/** The same two lists for Solana. */
export const SOLANA_STABLECOINS: List = {
  USDC: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', USDT: 'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', USDS: 'USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA', USDe: 'DEkqHyPN7GMRJ5cArtQFAWefqbZb33Hyf6s5iCwjEonT', USDG: '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH',
  PYUSD: '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo', USD1: 'USD1ttGY1N17NEEHLmELoaybftRBUSErhqYiQzvEmuB', EURC: 'HzwqbKZw8HxMN6bF2yFZNrht3c2iXXzpKcFu7uBEDKtr', JupUSD: 'JuprjznTrTSp2UFa3ZBUFgwdAmtZCq4MQCwysN55USD', CASH: 'CASHx9KJUStyftLFWGvEVf59SGeG9sh5FfcnZMVPCASH',
};
export const SOLANA_TOP_COINS: List = {
  SOL: 'So11111111111111111111111111111111111111112', JitoSOL: 'J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn', mSOL: 'mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So', JupSOL: 'jupSoLaHXQiZZTSfEWMTRRgpnyFm8f6sZdosWBjx93v', bSOL: 'bSo13r4TkiE4KumL71LsHTPpL2euBYLFx6h9HP3piy1', INF: '5oVNBeEEQvYi1cX3ir8Dx5n1P7pdxydbGF2X4TxVusJm', BNSOL: 'BNso1VUJnh4zcfpZa6986Ea66P6TCp59hvtNJ8b1X85',
  WBTC: '3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh', cbBTC: 'cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij', ETH: '7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs', LINK: 'LinkhB3afbBKb2EQQu7s7umdZceV3wcvAUJhQAfQ23L', CC: '9fQdbtgJDvBXAX9QefbsSXBiEzMsv79ve4Lj7cbJeh2M', USDY: 'A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6', ENA: '72QvBVwpxqmheEPfaCwWSWqEFsUy3rhWt6JhQBMNTwD1', PEPE: 'PEPEqnuuCDbBC89p1u9vpnP1KQ2oj1xTcQBsjt9X55m', PAXG: '5GgRAEmv8ZxF2PR5hY72Qs5x1bnQ6UK2RbTPoqJ3wSwW',
};
// Avalanche does not care about capitals in an address. Solana does: there they are part of it.
const plain = (coin: string) => coin.startsWith('0x') ? coin.toLowerCase() : coin, set = (...lists: List[]) => new Set(lists.flatMap(l => Object.values(l)).map(plain)), stable = set(STABLECOINS, SOLANA_STABLECOINS), top = set(TOP_COINS, SOLANA_TOP_COINS);
export const isStable = (coin: string): boolean => stable.has(plain(coin));
export const isFree = (from: string, to: string): boolean => isStable(from) && isStable(to);
type Levels = Pick<Rates, 'top' | 'other'>;
/** What swaps of this coin cost with a well-known coin on the other side. */
export const rateOf = (coin: string, rates: Levels): number => isStable(coin) || top.has(plain(coin)) ? rates.top : rates.other;
/** In hundredths of a percent. One smaller coin in the pair is enough for the higher rate. */
export const bpsFor = (from: string, to: string, rates: Levels): number => isFree(from, to) ? 0 : Math.max(rateOf(from, rates), rateOf(to, rates));
export const feeFor = (from: string, to: string, rates: Rates | null): Fee | null => { const bps = rates ? bpsFor(from, to, rates) : 0; return rates && bps > 0 ? { receiver: rates.receiver, bps } : null; };
