import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AVALANCHE_COINS, AVAX } from '../../markets/src/kyber';
import type { Quote } from '../../markets/src/types';
import type { Sponsor } from '../../sponsors/src/rules';
import routes from '../public/_routes.json';
import { linkTo, sponsorLink } from '../src/live/sponsor-link';
import { SwapBox, type Moment, type Slide } from '../src/live/SwapBox';
import { HOUSE, PaidButton, TotalFee, type Face } from '../src/live/Sponsored';

const coin = AVALANCHE_COINS.find(c => c.symbol === 'LINK.e')!, sponsor: Sponsor = { id: 'Abcdefgh1234', name: 'Link Friends', link: 'https://link.example', logo: null, coin, daily: 1, left: 1, room: 1, example: false };
const quote = (over: Partial<Quote> = {}) => ({ chain: 'avalanche', from: AVAX, to: coin, input: 1n, output: 1n, inputUsd: 100, outputUsd: 100, networkFee: 0.01, feeBps: 20, ourFeeBps: 20, ...over }) as Quote;
const slide: Slide = { key: 'free', sponsor: HOUSE, title: 'FREE stablecoin swaps', text: 'Sponsored by error402' }, moment = (over: Partial<Moment>): Moment => ({ id: 'a', from: AVAX, to: coin, paid: '1.47', got: '0.2', url: 'https://scan.example/tx/a', explorer: 'Snowtrace', by: null, saved: null, ...over });
const box = (over: Partial<Parameters<typeof SwapBox>[0]>) => text(createElement(SwapBox, { slides: [slide], trip: null, step: null, done: null, look: 'dark', ...over }));
const text = (node: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(node).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const fee = (q: Quote, over: { bps?: number; sponsor?: Face | null; connected?: boolean; price?: number | null } = {}) => text(createElement(TotalFee, { quote: q, bps: over.bps ?? q.feeBps, sponsor: over.sponsor ?? null, native: { symbol: 'AVAX', price: over.price === undefined ? 10 : over.price }, router: 'KyberSwap', connected: over.connected ?? true }));

it('adds every fee into one number, and lists the parts under it', () => { expect(fee(quote())).toBe('Total fee $0.30 error402, 0.2% $0.20 Avalanche network About 0.01 AVAX'); });
it('never hides our own fee, also when a price is missing', () => { for (const q of [quote({ inputUsd: null, outputUsd: null }), quote({ networkFee: null })]) expect(fee(q, { connected: false })).toContain('error402, 0.2%'); expect(fee(quote(), { price: null })).toContain('0.2% + network'); });
it('names the router when it takes a part', () => { expect(fee(quote({ ourFeeBps: 0, feeBps: 5 }))).toContain('KyberSwap, 0.05%'); expect(fee(quote({ ourFeeBps: 20, feeBps: 25 }))).toContain('error402 and KyberSwap, 0.25%'); });
it('says that the network paid itself', () => { expect(fee(quote({ chain: 'solana', networkFee: null, feeBps: 0, ourFeeBps: 0 }))).toBe('Total fee $0 Solana network Paid for you'); });
it('takes only our fee off when somebody sponsors it, and still shows the network fee', () => { const q = quote({ feeBps: 0, ourFeeBps: 0 }); expect(fee(q, { bps: 20, sponsor })).toBe('Total fee $0.30 $0.10 error402, 0.2% Paid by Link Friends Avalanche network About 0.01 AVAX'); expect(renderToStaticMarkup(createElement(TotalFee, { quote: q, bps: 20, sponsor, native: { symbol: 'AVAX', price: 10 }, router: 'KyberSwap', connected: true }))).toContain('<s>$0.30</s>'); });
it('always says who paid', () => { expect(text(createElement(PaidButton, { sponsor, text: 'Swap AVAX for LINK.e' }))).toContain('No fee. Sponsored by Link Friends'); expect(box({ done: moment({ by: sponsor, saved: 0.2 }) })).toMatch(/402 Payment Required Paid by Link Friends, you saved \$0\.20$/); expect(box({ done: moment({ by: sponsor, saved: 0.001 }) })).not.toContain('saved'); });
it('names error402 as the sponsor of free stablecoin swaps, without a made-up saving', () => {
  const q = quote({ feeBps: 0, ourFeeBps: 0 }), html = fee(q, { sponsor: HOUSE }); expect(html).toBe('Total fee $0.10 error402 Free, sponsored by error402 Avalanche network About 0.01 AVAX');
  expect(text(createElement(PaidButton, { sponsor: HOUSE, text: 'Swap USDC for USDT' }))).toContain('No fee. Sponsored by error402'); expect(box({ done: moment({ by: HOUSE }) })).toMatch(/402 Payment Required Paid by error402$/);
});
describe('the box under the swap button', () => {
  it('is there between swaps and belongs to the sponsor', () => { expect(box({})).toBe('FREE stablecoin swaps Sponsored by error402'); expect(renderToStaticMarkup(createElement(SwapBox, { slides: [{ ...slide, go: () => {} }], trip: null, step: null, done: null, look: 'dark' }))).toContain('<button'); expect(renderToStaticMarkup(createElement(SwapBox, { slides: [slide], trip: null, step: null, done: null, look: 'dark' }))).not.toContain('<button'); });
  it('shows both coins while a swap runs, and never says confirmed too early', () => { const t = box({ trip: moment({}), step: 'sending' }); expect(t).toContain('1.47 AVAX'); expect(t).toContain('0.2 LINK.e'); expect(t).not.toContain('confirmed'); });
  it('says what was swapped, with a link to the network', () => { const html = renderToStaticMarkup(createElement(SwapBox, { slides: [slide], trip: null, step: null, done: moment({}), look: 'dark' })), t = box({ done: moment({}) }); expect(t).toContain('Swap confirmed'); expect(t).toContain('You got 0.2 LINK.e'); expect(t).toMatch(/for 1\.47 AVAX$/); expect(t).not.toContain('402 Payment'); expect(html).toContain('href="https://scan.example/tx/a"'); expect(html).toContain('role="status"'); });
});
it('reads private links and nothing that only looks like one', () => { const key = 'AbCdEfGhIjKlMnOpQrStUvWx'; expect(sponsorLink(`#sponsor=${key}`)).toBe(key); for (const bad of ['', '#sponsor=', '#sponsor=short', `#sponsor=${key}&x`, `#gift=${key}`, `#sponsor=${'a'.repeat(40)}`]) expect(sponsorLink(bad)).toBeNull(); void linkTo; });
it('sends sponsor addresses to the server', () => { for (const path of ['/api/sponsors', '/api/sponsors/*']) expect(routes.include).toContain(path); });
