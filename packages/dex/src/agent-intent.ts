// A trade intent is untrusted input, never a transaction or permission to spend.
export const AGENT_ASSETS = [
  { symbol: 'TSYS', decimals: 18 }, { symbol: 'ZKSYS', decimals: 18 }, { symbol: 'tUSD', decimals: 6 },
] as const;
export type AgentAsset = typeof AGENT_ASSETS[number]['symbol'];
export interface AgentIntent { version: 1; chainId: 57057; kind: 'spot-swap'; from: AgentAsset; to: AgentAsset; amount: string; slippageBps: 50 }
const keys = ['version', 'chainId', 'kind', 'from', 'to', 'amount', 'slippageBps'];
export function parseAgentIntent(value: unknown): AgentIntent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a spot-trade intent object.');
  const data = value as Record<string, unknown>;
  if (Object.keys(data).length !== keys.length || Object.keys(data).some(key => !keys.includes(key))) throw new Error('Only trade-intent fields are accepted. Addresses, calldata and signing instructions are not accepted.');
  if (data.version !== 1 || data.chainId !== 57057 || data.kind !== 'spot-swap' || data.slippageBps !== 50) throw new Error('Only zkSYS testnet spot swaps with 0.50% slippage are supported.');
  const from = AGENT_ASSETS.find(asset => asset.symbol === data.from);
  const to = AGENT_ASSETS.find(asset => asset.symbol === data.to);
  if (!from || !to || from === to) throw new Error('Choose two different supported test assets.');
  if (typeof data.amount !== 'string' || data.amount.length > 80 || !/^(0|[1-9]\d*)(\.\d+)?$/.test(data.amount)) throw new Error('Use an exact decimal string, for example 0.0001.');
  const [whole, fraction = ''] = data.amount.split('.');
  if (fraction.length > from.decimals) throw new Error('Too many decimal places for the input asset.');
  const units = BigInt(whole! + fraction.padEnd(from.decimals, '0'));
  if (units <= 0n || units > (1n << 256n) - 1n) throw new Error('Amount is outside the supported range.');
  return { version: 1, chainId: 57057, kind: 'spot-swap', from: from.symbol, to: to.symbol, amount: data.amount, slippageBps: 50 };
}
export function parseAgentIntentText(text: string): AgentIntent {
  if (text.length > 2048) throw new Error('Trade intent is too large.');
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error('Paste the trade-intent JSON object returned by your agent.'); }
  return parseAgentIntent(value);
}
export function intentForm(intent: AgentIntent, blocked: boolean) {
  if (blocked) throw new Error('Resolve the current wallet request before loading another trade.');
  const valid = parseAgentIntent(intent);
  return { from: AGENT_ASSETS.findIndex(asset => asset.symbol === valid.from), to: AGENT_ASSETS.findIndex(asset => asset.symbol === valid.to), amount: valid.amount, approvalMode: 'exact' as const };
}
export function assertFreshAgentBlock(timestamp: bigint, now = Date.now()) {
  const age = Math.floor(now / 1000) - Number(timestamp);
  if (!Number.isSafeInteger(Number(timestamp)) || age > 120 || age < -30) throw new Error('The testnet head is stale. Wait for fresh blocks before reviewing or sending an agent trade.');
}
