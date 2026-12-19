import { describe, expect, it } from 'vitest';
import { parseAgentIntent, parseAgentIntentText, intentForm, assertFreshAgentBlock } from '../../dex/src/agent-intent.js';
const valid = { version: 1, chainId: 57057, kind: 'spot-swap', from: 'TSYS', to: 'tUSD', amount: '0.0001', slippageBps: 50 };
describe('untrusted agent intents', () => {
  it('accepts a precise intent without importing recipient, calldata or authority', () => {
    expect(intentForm(parseAgentIntent(valid),false)).toEqual({from:0,to:2,amount:'0.0001',approvalMode:'exact'});
    expect(() => intentForm(parseAgentIntent(valid),true)).toThrow('Resolve');
  });
  it('refuses another chain, unsupported tokens, arbitrary fields and altered limits', () => {
    for (const bad of [{...valid,chainId:1},{...valid,kind:'short'},{...valid,from:'SOL'},{...valid,to:'TSYS'},{...valid,slippageBps:500},{...valid,recipient:'0x1234'},{...valid,data:'0x1234'},{...valid,amountIn:'1'}]) expect(()=>parseAgentIntent(bad)).toThrow();
  });
  it('rejects rounded, exponential, negative, oversized and excessive-precision amounts', () => {
    for (const amount of [1,'1e10','-1','0','NaN','1,000','01','9'.repeat(79),'0.0000000000000000001']) expect(()=>parseAgentIntent({...valid,amount})).toThrow();
    expect(()=>parseAgentIntent({...valid,from:'tUSD',to:'TSYS',amount:'0.0000001'})).toThrow();
    expect(()=>parseAgentIntentText(' '.repeat(2049))).toThrow();
    expect(()=>parseAgentIntentText('{bad')).toThrow();
  });
  it('blocks stale or future block timestamps before an imported trade can proceed', () => {
    expect(()=>assertFreshAgentBlock(1000n,1_121_000)).toThrow();
    expect(()=>assertFreshAgentBlock(1000n,969_000)).toThrow();
    expect(()=>assertFreshAgentBlock(1000n,1_001_000)).not.toThrow();
  });
});
