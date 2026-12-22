// Is the newest block this RPC shows really the newest one?
// Since 21 November 2026 zkSYS testnet makes a block only when somebody sends a transaction, so an old block is normal:
// every long pause since then ended with an ordinary transaction, the longest after 24 hours. (Before, the network made a
// block of its own about every 5 minutes, and a pause meant an outage.) While no block is made nothing can change, so
// the old block still holds the current price. Age alone cannot tell that quiet network from an RPC that is stuck or
// behind, so an old block counts only when the explorer, which keeps its own index, agrees.
import { CHAIN_ID, EXPLORER } from './shared.js';

/** Up to this age a block needs no second opinion. */
export const FRESH_SECONDS = 120;
/** Beyond this the network is treated as stopped, whatever the explorer says: three times the longest quiet pause seen. */
export const QUIET_SECONDS = 72 * 3600;
const FUTURE_SECONDS = 30;

/** The message is written for the person or agent asking for a price. */
export class HeadError extends Error {}
export interface HeadClient {
  getChainId(): Promise<number>;
  getBlock(args: { blockTag: 'latest' }): Promise<{ number: bigint | null; timestamp: bigint }>;
  request(args: never): Promise<unknown>; // viem has no type for eth_syncing
}
/** `quiet`: the block is old, and the explorer confirmed that it is still the newest. */
export interface Head { number: bigint; timestamp: bigint; quiet: boolean }

/** The newest block in the explorer's index. */
export async function explorerHead(): Promise<bigint> {
  const response = await fetch(`${EXPLORER}/api?module=block&action=eth_block_number`, { signal: AbortSignal.timeout(8_000) });
  const { result } = await response.json() as { result?: unknown };
  if (!response.ok || typeof result !== 'string' || !/^0x[0-9a-f]{1,16}$/i.test(result)) throw new Error('The explorer gave no block number.');
  return BigInt(result);
}

async function newest(client: HeadClient, now: () => number) {
  const { number, timestamp } = await client.getBlock({ blockTag: 'latest' });
  const age = Math.floor(now() / 1000) - Number(timestamp);
  if (number === null) throw new HeadError('The testnet gave no confirmed block, so there is no price right now. Nothing was sent.');
  if (!Number.isSafeInteger(Number(timestamp)) || age < -FUTURE_SECONDS) throw new HeadError('The timestamp of the newest testnet block is invalid or in the future, so there is no price right now. Nothing was sent.');
  return { number, timestamp, age };
}

/** The block to price an agent swap at. Throws a HeadError when it cannot be trusted to be the newest one. */
export async function currentHead(client: HeadClient, now: () => number = Date.now, witness: () => Promise<bigint> = explorerHead): Promise<Head> {
  if (await client.getChainId() !== CHAIN_ID) throw new HeadError(`Wrong network. Only zkSYS testnet ${CHAIN_ID} is allowed.`);
  let block = await newest(client, now);
  const head = (quiet: boolean): Head => ({ number: block.number, timestamp: block.timestamp, quiet });
  if (block.age <= FRESH_SECONDS) return head(false);
  const [syncing, seen] = await Promise.all([client.request({ method: 'eth_syncing' } as never), witness().catch(() => undefined)]);
  if (syncing !== false) throw new HeadError('The testnet connection is still catching up, so there is no price right now. Nothing was sent.');
  if (seen === undefined) throw new HeadError('The newest testnet block is old, and the explorer did not answer to confirm that nothing newer exists. There is no price right now. Nothing was sent.');
  // A block may have been made between the two reads. Look once more before calling the RPC behind.
  if (seen > block.number) block = await newest(client, now);
  if (block.age <= FRESH_SECONDS) return head(false);
  if (seen > block.number) throw new HeadError('The testnet connection is stuck or behind: the explorer already shows a newer block. There is no price right now. Nothing was sent.');
  if (seen < block.number) throw new HeadError('The newest testnet block is old, and the explorer has not caught up to confirm it. There is no price right now. Nothing was sent.');
  if (block.age > QUIET_SECONDS) throw new HeadError(`The testnet has made no block for more than ${QUIET_SECONDS / 3600} hours and may have stopped, so there is no price right now. Nothing was sent.`);
  return head(true);
}
