// The five networks of this wallet, and what is different about each of them. Nothing else is supported on purpose.
import { avalanche, mainnet } from 'viem/chains';
import { defineChain, type Chain } from 'viem';
import zksys from '../../../../packages/dex/deployments/zksys-testnet.json';
import { AVALANCHE, AVAX, NATIVE } from '../../../../packages/markets/src/kyber';
import { SOL } from '../../../../packages/markets/src/jupiter';
import type { ChainId, Coin } from '../../../../packages/markets/src/types';
import type { Addresses } from '../core/keys';

export type EvmNet = 'ethereum' | 'avalanche' | 'zksys';
export type Net = 'bitcoin' | 'solana' | EvmNet;
export type EvmNetwork = { chain: Chain; id: number; name: string; symbol: string; rpc: string[]; /** Above this price for one unit of gas, something is wrong. */ most: bigint };
export const NETS: Net[] = ['bitcoin', 'ethereum', 'solana', 'avalanche', 'zksys'];
export const isNet = (v: unknown): v is Net => NETS.includes(v as Net);
/** The website can swap on these two. The others can only hold, send and receive for now. */
export const SWAPS: ChainId[] = ['solana', 'avalanche'];

const GWEI = 1_000_000_000n;
const zksysTestnet = defineChain({ id: zksys.chainId, name: 'zkSYS Testnet', nativeCurrency: { name: 'Test SYS', symbol: 'TSYS', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc-zk.tanenbaum.io'] } }, contracts: { multicall3: { address: '0xcA11bde05977b3631167028862bE2a173976CA11' } }, testnet: true });
export const EVM: Record<EvmNet, EvmNetwork> = {
  ethereum: { chain: mainnet, id: 1, name: 'Ethereum', symbol: 'ETH', rpc: ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org'], most: 400n * GWEI },
  avalanche: { chain: avalanche, id: AVALANCHE.id, name: 'Avalanche', symbol: 'AVAX', rpc: [AVALANCHE.rpc], most: 500n * GWEI },
  zksys: { chain: zksysTestnet, id: zksys.chainId, name: 'zkSYS', symbol: 'TSYS', rpc: ['https://rpc-zk.tanenbaum.io'], most: 500n * GWEI },
};
export const isEvm = (net: Net): net is EvmNet => net in EVM;

const plain = { verified: true, price: null, change: null, liquidity: null, volume: null } as const;
const icon = (address: string) => `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/${address}`;
export const BTC: Coin = { ...plain, id: 'bitcoin', symbol: 'BTC', name: 'Bitcoin', decimals: 8, native: true, icon: icon('bitcoin/info/logo.png') };
export const ETH: Coin = { ...plain, id: NATIVE, symbol: 'ETH', name: 'Ethereum', decimals: 18, native: true, icon: icon('ethereum/info/logo.png') };
export const TSYS: Coin = { ...plain, id: NATIVE, symbol: 'TSYS', name: 'Test coin of zkSYS', decimals: 18, native: true, icon: null };
/** Always looked for, also when no list of coins can be loaded. */
export const ETHEREUM_COINS: Coin[] = [ETH,
  { ...plain, id: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', symbol: 'USDC', name: 'USD Coin', decimals: 6, native: false, icon: icon('ethereum/assets/0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48/logo.png') },
  { ...plain, id: '0xdAC17F958D2ee523a2206206994597C13D831ec7', symbol: 'USDT', name: 'Tether USD', decimals: 6, native: false, icon: icon('ethereum/assets/0xdAC17F958D2ee523a2206206994597C13D831ec7/logo.png') },
  { ...plain, id: '0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599', symbol: 'WBTC', name: 'Wrapped Bitcoin', decimals: 8, native: false, icon: icon('ethereum/assets/0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599/logo.png') }];
export const ZKSYS_COINS: Coin[] = [TSYS, { ...plain, id: zksys.zksys, symbol: 'ZKSYS', name: 'Test coin of zkSYS', decimals: 18, native: false, icon: null }, { ...plain, id: zksys.tusd, symbol: 'tUSD', name: 'Test dollar', decimals: 6, native: false, icon: null }];

/** The networks' own logos. The drawn ones in the app show until these have loaded, and without internet. */
export const LOGOS: Record<Net, string | null> = { bitcoin: icon('bitcoin/info/logo.png'), ethereum: icon('ethereum/info/logo.png'), solana: icon('solana/info/logo.png'), avalanche: icon('avalanchec/info/logo.png'), zksys: null };

type Info = { name: string; /** The network's own coin, which also pays its fees. */ coin: Coin; /** Coins here are for trying things out and are worth nothing. */ test: boolean; explorer: string; tx: (id: string) => string };
export const INFO: Record<Net, Info> = {
  bitcoin: { name: 'Bitcoin', coin: BTC, test: false, explorer: 'mempool.space', tx: id => `https://mempool.space/tx/${id}` },
  ethereum: { name: 'Ethereum', coin: ETH, test: false, explorer: 'Etherscan', tx: id => `https://etherscan.io/tx/${id}` },
  solana: { name: 'Solana', coin: SOL, test: false, explorer: 'Solscan', tx: id => `https://solscan.io/tx/${id}` },
  avalanche: { name: 'Avalanche', coin: AVAX, test: false, explorer: 'Snowtrace', tx: id => `${AVALANCHE.explorer}/tx/${id}` },
  zksys: { name: 'zkSYS testnet', coin: TSYS, test: true, explorer: 'zkSYS explorer', tx: id => `https://explorer-zk.tanenbaum.io/tx/${id}` },
};
export const addressOn = (me: Addresses, net: Net): string => net === 'bitcoin' ? me.bitcoin : net === 'solana' ? me.solana : me.evm;
