import { describe, expect, it, vi } from 'vitest';
import { inspectBook, makeShortMarketReader } from '../src/shortMarkets.js';
const now = 1_800_000_000_000;
const book = { s: 'WIF', t: now, l: [[{p:'1',a:'20'}], [{p:'1.01',a:'30'}]] };
describe('public short-market discovery', () => {
  it('rejects stale, future, crossed, one-sided and mismatched books', () => {
    for (const bad of [{...book,t:now-30_001}, {...book,t:now+5_001}, {...book,s:'OTHER'}, {...book,l:[[],book.l[1]]}, {...book,l:[book.l[1],book.l[0]]}]) {
      expect(() => inspectBook(bad, 'WIF', now)).toThrow();
    }
    expect(inspectBook(book,'WIF',now)).toMatchObject({bidDepthUsd:20, askDepthUsd:30.3});
  });
  it('does not turn a failed listing lookup into unsupported markets', async () => {
    const reader = makeShortMarketReader(vi.fn(async () => new Response('{}',{status:503})) as typeof fetch, () => now);
    await expect(reader()).rejects.toThrow('Listings unavailable');
  });
  it('separates unlisted from invalid liquidity, preserves kBONK and never enables execution', async () => {
    const fetcher = vi.fn(async (input: string | URL | Request) => {
      const url = String(input); let data: unknown;
      if (url.endsWith('/info')) data = [{symbol:'kBONK',instrument_type:'perpetual',min_order_size:'10'}, {symbol:'WIF',instrument_type:'perpetual',min_order_size:'10'}];
      else if (url.endsWith('/prices')) data = [{symbol:'kBONK',mark:'0.01',timestamp:now},{symbol:'WIF',mark:'1',timestamp:now}];
      else if (url.endsWith('/fees')) return new Response('{}',{status:503});
      else if (url.endsWith('symbol=kBONK')) data = {...book,s:'kBONK'};
      else data = {...book,t:now-60_000};
      return Response.json({success:true,data});
    }) as unknown as typeof fetch;
    const reader = makeShortMarketReader(fetcher, () => now);
    const [first, second] = await Promise.all([reader(), reader()]);
    expect(first).toBe(second);
    expect(first.executionEnabled).toBe(false); expect(first.fees).toBeNull();
    expect(first.markets.map(item=>item.status)).toEqual(['book-observed','listed-unverified','not-listed','not-listed','not-listed']);
    expect(first.markets[0]?.symbol).toBe('kBONK');
    expect(fetcher).toHaveBeenCalledTimes(5);
    await reader(); expect(fetcher).toHaveBeenCalledTimes(5);
  });
});
