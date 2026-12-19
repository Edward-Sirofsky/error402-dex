import { describe, expect, it } from 'vitest';
import type { PublicClient } from 'viem';
import { fixture } from '../../dex/test/fixture.js';
import { parseAgentIntent } from '../../dex/src/agent-intent.js';
import { quoteSwap, requireFreshBlock } from '../src/tools.js';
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
      await expect(quoteSwap(intent,{getChainId:async()=>1} as unknown as PublicClient,config,clock)).rejects.toThrow('Wrong network');
    } finally { await x.close(); }
  }, 20_000);
  it('does not present a stale chain snapshot as a current quote', () => {
    expect(()=>requireFreshBlock(1000n,1_121_000)).toThrow('stale');
    expect(()=>requireFreshBlock(1000n,969_000)).toThrow('timestamp');
  });
});
