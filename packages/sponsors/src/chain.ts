// What really happened on Avalanche. The browser only names a transaction; everything that counts is read here.
import { decodeFunctionData, type Hex } from 'viem';
import { AVALANCHE, KYBER_ROUTER, routerAbi } from '../../markets/src/kyber.js';
import { STABLES } from './rules.js';

/** Asked in this order. The second one only helps out when the first one does not answer. */
export const NODES = [AVALANCHE.rpc, 'https://avalanche-c-chain-rpc.publicnode.com'];
const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export const isHash = (value: unknown): value is Hex => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value);
const same = (a: unknown, b: string) => typeof a === 'string' && a.toLowerCase() === b.toLowerCase(), topic = (address: string) => `0x${address.slice(2).toLowerCase().padStart(64, '0')}`;
type Tx = { from: string; to: string | null; input: Hex }; type Log = { address: string; topics: string[]; data: string };
type Receipt = { status: string; blockNumber: string; logs: Log[] };
export type Seen = { tx: Tx; receipt: Receipt; /** Milliseconds. */ at: number };

export function reader(get: typeof fetch) {
  async function ask(calls: [string, unknown[]][]): Promise<unknown[]> {
    let problem: unknown;
    for (const node of NODES) try {
      const response = await get(node, { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(8000), body: JSON.stringify(calls.map(([method, params], id) => ({ jsonrpc: '2.0', id, method, params }))) });
      const list = await response.json() as { id: number; result?: unknown; error?: unknown }[]; if (!response.ok || !Array.isArray(list)) throw new Error('No answer');
      return calls.map((_, id) => { const one = list.find(a => a.id === id); if (!one || one.error) throw new Error('No answer'); return one.result; });
    } catch (error) { problem = error; }
    throw problem;
  }
  /** Null while the network does not know the transaction yet. */
  return async (hash: Hex): Promise<Seen | null> => {
    const [tx, receipt] = await ask([['eth_getTransactionByHash', [hash]], ['eth_getTransactionReceipt', [hash]]]) as [Tx | null, Receipt | null];
    if (!tx || !receipt) return null;
    const [block] = await ask([['eth_getBlockByNumber', [receipt.blockNumber, false]]]) as [{ timestamp: string } | null];
    return block ? { tx, receipt, at: Number(block.timestamp) * 1000 } : null;
  };
}
/** Millionths of a dollar that this transaction moved from the sponsor to us. USDC and USDT both count in millionths. */
export function paidIn({ receipt }: Seen, from: string, to: string): number {
  if (receipt.status !== '0x1') return 0;
  return receipt.logs.filter(l => Object.values(STABLES).some(id => same(l.address, id)) && l.topics.length === 3 && l.topics[0] === TRANSFER && same(l.topics[1], topic(from)) && same(l.topics[2], topic(to))).reduce((sum, l) => sum + Number(BigInt(l.data)), 0);
}
export type Terms = { wallet: string; from: string; to: string; input: bigint };
/** The swap itself, or why it is not the one a fee was set aside for. `least` is what the call made sure would arrive. */
export function swapOf({ tx, receipt }: Seen, terms: Terms): { least: bigint } | string {
  if (receipt.status !== '0x1') return 'failed';
  if (!same(tx.from, terms.wallet) || !same(tx.to, KYBER_ROUTER)) return 'This is not a swap of this wallet.';
  let call; try { call = decodeFunctionData({ abi: routerAbi, data: tx.input }); } catch { return 'This is not a swap.'; }
  const desc = call.functionName === 'swap' ? call.args[0].desc : call.args[1];
  if (!same(desc.srcToken, terms.from) || !same(desc.dstToken, terms.to) || desc.amount !== terms.input || !same(desc.dstReceiver, terms.wallet)) return 'This swap is a different one.';
  if (desc.feeAmounts.some(a => a > 0n)) return 'A fee was charged on this swap.';
  return { least: desc.minReturnAmount };
}
