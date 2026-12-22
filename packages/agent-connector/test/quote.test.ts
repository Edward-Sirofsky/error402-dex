import { describe, expect, it } from 'vitest';
import type { PublicClient } from 'viem';
import { fixture } from '../../dex/test/fixture.js';
import { parseAgentIntent } from '../../dex/src/agent-intent.js';
import { AgentReadError, quoteSwap } from '../src/tools.js';
const intent = parseAgentIntent({version:1,chainId:57057,kind:'spot-swap',from:'TSYS',to:'tUSD',amount:'0.0001',slippageBps:50});
describe('agent quote uses real local EVM state without sending', () => {
  it('quotes the deployed router with pinned reserves and rejects excessive size', async () => {
    const x = await fixture();
    try {
      const config = {chainId:57057 as const,router:x.r,factory:x.f,wrappedSYS:x.w,zksys:x.token,tusd:x.usd,protocolFeeRecipient:x.treasury,transactions:{}};
      const clock = () => Date.now();
      const before = await x.client.getTransactionCount({address:x.owner});
      const quote = await quoteSwap(intent,x.client as PublicClient,config,clock);
      expect(Number(quote.expectedOutput)).toBeGreaterThan(0);
      expect(Number(quote.minimumOutput)).toBeLessThan(Number(quote.expectedOutput));
      expect(quote).toMatchObject({chainId:57057,pools:1,executionEnabled:false,slippageBps:50});
      expect(await x.client.getTransactionCount({address:x.owner})).toBe(before);
      await expect(quoteSwap({...intent,amount:'0.5'},x.client as PublicClient,config,clock)).rejects.toThrow('exceeds 5%');
      // The refusal names an amount, and that amount really is accepted.
      await expect(quoteSwap({...intent,amount:'0.5'},x.client as PublicClient,config,clock)).rejects.toThrow(`the most it accepts right now is ${quote.largestAmountIn} TSYS`);
      expect((await quoteSwap({...intent,amount:quote.largestAmountIn},x.client as PublicClient,config,clock)).priceDifferenceBps).toBeLessThanOrEqual(500);
      await expect(quoteSwap(intent,{getChainId:async()=>1} as unknown as PublicClient,config,clock)).rejects.toThrow('Wrong network');
    } finally { await x.close(); }
  }, 20_000);
  it('quotes on a quiet network, with the same limits, and refuses when the old block is not proven to be the newest', async () => {
    const x = await fixture();
    try {
      const config = {chainId:57057 as const,router:x.r,factory:x.f,wrappedSYS:x.w,zksys:x.token,tusd:x.usd,protocolFeeRecipient:x.treasury,transactions:{}};
      const client = x.client as PublicClient, newest = await x.client.getBlock();
      const at = (seconds: number) => () => (Number(newest.timestamp) + seconds) * 1000, later = at(6.5 * 3600);
      const same = async () => newest.number, newer = async () => newest.number + 1n, silent = async () => { throw new Error('offline'); };
      const quote = await quoteSwap(intent,client,config,later,same), busy = await quoteSwap(intent,client,config,at(10),silent);
      expect(quote).toEqual({...busy,quotedAt:quote.quotedAt,blockNote:expect.stringContaining('still the newest')});
      expect(quote).toMatchObject({blockNumber:String(newest.number),slippageBps:50,executionEnabled:false});
      expect(busy).not.toHaveProperty('blockNote');
      await expect(quoteSwap({...intent,amount:'0.5'},client,config,later,same)).rejects.toThrow('exceeds 5%');
      await expect(quoteSwap(intent,client,config,later,newer)).rejects.toThrow(AgentReadError);
      await expect(quoteSwap(intent,client,config,later,newer)).rejects.toThrow('stuck or behind');
      await expect(quoteSwap(intent,client,config,later,silent)).rejects.toThrow('explorer did not answer');
      await expect(quoteSwap(intent,client,config,at(-60),same)).rejects.toThrow('in the future');
      let calls = 0; // the clock jumps past a minute while the pools are being read
      await expect(quoteSwap(intent,client,config,() => at(calls++ < 2 ? 10 : 80)(),same)).rejects.toThrow('took too long');
    } finally { await x.close(); }
  }, 20_000);
});
