// When may an agent swap be priced? A quiet testnet makes no blocks for hours, which is normal; a wrong chain, a wrong
// clock and an RPC that is stuck or behind are not. SIMULATED RPC and explorer.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentHead, explorerHead, FRESH_SECONDS, HeadError, QUIET_SECONDS, type HeadClient } from '../src/chain-head.js';

const MADE = 1_000_000, HOUR = 3600;
type Block = { number: bigint | null; timestamp: bigint };
/** An RPC that answers with `blocks` in order; the last one repeats. */
function rpc(blocks: Block[] = [{ number: 100n, timestamp: BigInt(MADE) }], { chainId = 57057, syncing = false as unknown } = {}) {
  let reads = 0;
  const request = vi.fn(async () => syncing);
  return { getChainId: async () => chainId, getBlock: async () => blocks[Math.min(reads++, blocks.length - 1)]!, request } as unknown as HeadClient & { request: typeof request };
}
const after = (seconds: number) => () => (MADE + seconds) * 1000;
const explorer = (number: bigint) => vi.fn(async () => number);

describe('the block an agent swap is priced at', () => {
  it('accepts a new block without a second opinion', async () => {
    const client = rpc(), ask = explorer(0n);
    expect(await currentHead(client, after(FRESH_SECONDS), ask)).toEqual({ number: 100n, timestamp: BigInt(MADE), quiet: false });
    expect(ask).not.toHaveBeenCalled(); expect(client.request).not.toHaveBeenCalled();
  });
  it('accepts an old block on a quiet network, when the explorer shows the same one', async () => {
    for (const age of [FRESH_SECONDS + 1, 6.5 * HOUR, 36 * HOUR, QUIET_SECONDS]) expect(await currentHead(rpc(), after(age), explorer(100n))).toMatchObject({ number: 100n, quiet: true });
  });
  it('refuses an RPC that is stuck or behind', async () => {
    await expect(currentHead(rpc(), after(6 * HOUR), explorer(101n))).rejects.toThrow('stuck or behind');
    await expect(currentHead(rpc(undefined, { syncing: { currentBlock: '0x64' } }), after(6 * HOUR), explorer(100n))).rejects.toThrow('catching up');
  });
  it('looks again before calling the RPC behind, because a block may just have been made', async () => {
    const old = { number: 100n, timestamp: BigInt(MADE) }, made = { number: 101n, timestamp: BigInt(MADE + 6 * HOUR) };
    expect(await currentHead(rpc([old, made]), after(6 * HOUR + 1), explorer(101n))).toEqual({ ...made, quiet: false });
  });
  it('refuses an old block that nobody can confirm', async () => {
    await expect(currentHead(rpc(), after(6 * HOUR), async () => { throw new Error('offline'); })).rejects.toThrow('explorer did not answer');
    await expect(currentHead(rpc(), after(6 * HOUR), explorer(99n))).rejects.toThrow('not caught up');
  });
  it('treats a network without blocks for three days as stopped', async () => { await expect(currentHead(rpc(), after(QUIET_SECONDS + 1), explorer(100n))).rejects.toThrow('72 hours'); });
  it('refuses a wrong chain, a time in the future and a missing block, whatever the explorer says', async () => {
    await expect(currentHead(rpc(undefined, { chainId: 1 }), after(1), explorer(100n))).rejects.toThrow('Wrong network');
    await expect(currentHead(rpc(), after(-31), explorer(100n))).rejects.toThrow('in the future');
    await expect(currentHead(rpc([{ number: 100n, timestamp: 2n ** 60n }]), after(1), explorer(100n))).rejects.toThrow('invalid');
    await expect(currentHead(rpc([{ number: null, timestamp: BigInt(MADE) }]), after(1), explorer(100n))).rejects.toThrow(HeadError);
  });
});

describe('the explorer as second opinion', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const answers = (body: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => Response.json(body, { status })));
  it('reads the newest block number', async () => { answers({ jsonrpc: '2.0', result: '0x2f1a', id: 1 }); expect(await explorerHead()).toBe(12058n); });
  it('takes nothing else for an answer', async () => {
    for (const body of [{}, { result: null }, { result: '' }, { result: '0x' }, { result: 12058 }, { result: 'latest' }]) { answers(body); await expect(explorerHead()).rejects.toThrow(); }
    answers({ result: '0x2f1a' }, 500); await expect(explorerHead()).rejects.toThrow();
  });
});
