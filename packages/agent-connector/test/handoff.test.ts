import { describe, expect, it } from 'vitest';
import { parseAgentIntent } from '../../dex/src/agent-intent.js';
import { readAgentHandoff, reviewSite, tradeReviewUrl } from '../../dex/src/agent-handoff.js';
const intent = parseAgentIntent({version:1,chainId:57057,kind:'spot-swap',from:'TSYS',to:'tUSD',amount:'0.0001',slippageBps:50});
describe('agent review links',()=>{
 it('round-trips an intent in the fragment without query parameters',()=>{
  const url = new URL(tradeReviewUrl(intent));
  expect(url.origin).toBe('https://beta.error402.io');expect(url.search).toBe('');
  const restored = readAgentHandoff(url.hash);expect(restored.open).toBe(true);expect(restored.error).toBe('');expect(JSON.parse(restored.text)).toEqual(intent);
 });
 it('rejects malformed, oversized, wrong-network and additional-authority links',()=>{
  for(const hash of ['#trade=%', '#trade='+ 'a'.repeat(4097), '#trade='+encodeURIComponent(JSON.stringify({...intent,chainId:1})), '#trade='+encodeURIComponent(JSON.stringify({...intent,recipient:'0x1234'}))]) {
   const result=readAgentHandoff(hash);expect(result.error).toBeTruthy();expect(result.text).toBe('');
  }
 });
 it('opens the agents page without a trade and ignores unrelated fragments',()=>{
  expect(readAgentHandoff('#agents')).toEqual({text:'',error:'',open:true});expect(readAgentHandoff('#anything').open).toBe(false);
 });
 it('restricts review destinations to the beta and loopback preview roots',()=>{
  expect(reviewSite('http://127.0.0.1:4030')).toBe('http://127.0.0.1:4030/');
  for(const url of ['https://evil.example/','https://beta.error402.io.evil.example/','https://user:pass@beta.error402.io/','https://beta.error402.io/other','https://beta.error402.io/?secret=1','https://beta.error402.io/#x','file:///D:/file','http://192.168.1.1/']) expect(()=>reviewSite(url)).toThrow();
 });
});
