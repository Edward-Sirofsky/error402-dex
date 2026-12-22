export const networks = {
  'zksys-testnet': { label: 'zkSYS · Testnet', name: 'zkSYS', badge: 'Testnet', about: 'Swap and add liquidity with test tokens', family: 'evm', environment: 'testnet' },
  'solana-devnet': { label: 'Solana · Devnet', name: 'Solana', badge: 'Devnet', about: 'Try the AI billing example', family: 'solana', environment: 'devnet' },
  'solana-mainnet': { label: 'Solana · Mainnet preview', name: 'Solana', badge: 'Preview', about: 'Look around. Trading is not switched on', family: 'solana', environment: 'mainnet' },
} as const;
export type NetworkId = keyof typeof networks;
export type SolanaNetwork = Exclude<NetworkId, 'zksys-testnet'>;
export function isNetwork(value: string): value is NetworkId { return Object.hasOwn(networks, value); }
export function canChangeNetwork(busy: boolean, pending: number, storageOk: boolean): boolean {
  return !busy && pending === 0 && storageOk;
}
// Every future wallet/quote/balance cache must use this network-specific scope.
// Existing zkSYS transaction-lock keys remain untouched for recovery compatibility.
export function networkScope(network: NetworkId, account: string, resource: string): string {
  return JSON.stringify(['error402', 1, network, account, resource]);
}
