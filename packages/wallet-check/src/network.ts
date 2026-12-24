export const networks = {
  'solana-mainnet': { label: 'Solana', name: 'Solana', badge: 'Mainnet', about: 'Swap any coin and rip card packs', family: 'solana', environment: 'mainnet', chain: 'solana' },
  'avalanche-mainnet': { label: 'Avalanche', name: 'Avalanche', badge: 'Mainnet', about: 'Swap any coin', family: 'avalanche', environment: 'mainnet', chain: 'avalanche' },
  'zksys-testnet': { label: 'zkSYS · Testnet', name: 'zkSYS', badge: 'Testnet', about: 'Swap and add liquidity with test tokens', family: 'evm', environment: 'testnet' },
  'solana-devnet': { label: 'Solana · Devnet', name: 'Solana', badge: 'Devnet', about: 'Buy packs with test money', family: 'solana', environment: 'devnet' },
} as const;
export type NetworkId = keyof typeof networks;
export type MainNetwork = 'solana-mainnet' | 'avalanche-mainnet';
export const isMain = (network: NetworkId): network is MainNetwork => networks[network].environment === 'mainnet';
export function isNetwork(value: string): value is NetworkId { return Object.hasOwn(networks, value); }
export function canChangeNetwork(busy: boolean, pending: number, storageOk: boolean): boolean {
  return !busy && pending === 0 && storageOk;
}
// Every future wallet/quote/balance cache must use this network-specific scope.
// Existing zkSYS transaction-lock keys remain untouched for recovery compatibility.
export function networkScope(network: NetworkId, account: string, resource: string): string {
  return JSON.stringify(['error402', 1, network, account, resource]);
}
