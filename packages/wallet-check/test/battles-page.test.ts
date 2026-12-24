// Battles, the collection and the agent example, as far as they can be checked without a screen.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { emptyWallet, Refusal, view } from '../../agent-wallet/src/rules';
import { botBattle, check, face, toDeck, type BattlePack } from '../../battles/src/engine';
import type { Pack, Pull } from '../../packs/src/types';
import { fresh, SCENES, SPARE } from '../src/AgentDemo';
import { CollectionBoard, CollectionBox, offer, owned, type Saved } from '../src/packs/Collection';
import battle from '../src/packs/Battle.tsx?raw';
import { mine, worth } from '../src/packs/useBattles';

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const card = (id: string, value: number, more: Partial<Saved> = {}): Saved => ({ id, name: `Card ${id}`, grade: 'PSA 9', value, tier: 'common', front: `${id}.png`, back: null, at: '', wallet: '', rip: id, rate: 85, ...more });

describe('pack battles on the page', () => {
  const pack: BattlePack = { code: 'pokemon_50', category: 'Pokémon', edition: 'Elite', price: 50, buyback: 85 }, decks = { pokemon_50: toDeck(Array.from({ length: 130 }, (_, i): Pull => card(`c${i}`, 20 + i))) };
  it('seats the visitor first against bots, adds up what is won and can be checked', async () => {
    const { battle: b, decks: used } = await botBattle('You', 3, [face(pack), face(pack)], decks);
    expect(mine(b)).toBe(0); expect(b.seats.map(s => s.bot)).toEqual([false, true, true]); expect(worth(b)).toBe(b.deal!.cards.flat().reduce((sum, c) => sum + c.value, 0)); expect(await check(b, used)).toBe(true);
  });
  it('asks nobody for a name, and says what a loss means next to the button', () => { expect(battle).not.toMatch(/placeholder="[^"]*name/i); expect(battle).not.toContain('maxLength'); expect(battle).toContain('If you lose, you keep nothing.'); });
});

describe('my collection', () => {
  const cards = [card('a', 40), card('b', 200, { tier: 'epic' }), card('c', 30, { outcome: 'sold', paid: 25.5 })];
  it('counts only cards that were not sold, best first', () => {
    expect(owned(cards)).toHaveLength(2); const html = renderToStaticMarkup(createElement(CollectionBox, { cards, onOpen: () => {} }));
    expect(text(html)).toContain('$240, 2 cards, demo'); expect(html.indexOf('Card b')).toBeLessThan(html.indexOf('Card a')); expect(html).not.toContain('Card c');
  });
  it('explains itself while it is empty, and offers a price for each card when open', () => {
    const empty = renderToStaticMarkup(createElement(CollectionBox, { cards: [], onOpen: () => {} })); expect(text(empty)).toContain('Your cards land here'); expect(empty).not.toContain('Expand');
    const open = text(renderToStaticMarkup(createElement(CollectionBoard, { cards, packs: [], onSell: () => {}, onShare: () => {}, onClose: () => {} }))); expect(open).toContain('My collection 2'); expect(open).toContain('Sold 1'); expect(open).toContain('Worth $240'); expect(open).toContain('$170');
  });
  it('lets every kept card be sold, also the last one and one from before the rate was written down', () => {
    const range = { from: 2500, to: 5000 }, big = { code: 'big', buyback: 93, ranges: { common: range } } as unknown as Pack, small = { code: 'small', buyback: 85, ranges: { common: { from: 25, to: 50 } } } as unknown as Pack;
    const old = card('old', 3850, { rate: undefined }); expect(offer(old, [small, big])).toBe(3580.5); expect(offer(card('new', 40), [big])).toBe(34); expect(offer(card('odd', 9), [small, big])).toBe(7.65); expect(offer(old, [])).toBe(3272.5);
    const html = text(renderToStaticMarkup(createElement(CollectionBoard, { cards: [old], packs: [small, big], onSell: () => {}, onShare: () => {}, onClose: () => {} }))); expect(html).toContain('Sell for $3,580.50');
  });
});

describe('the example conversation', () => {
  it('follows the real rules from the first sentence to the refusal', () => {
    const doc = fresh(), say = SCENES.map(s => { try { return s.run(doc, SPARE); } catch (error) { if (error instanceof Refusal) return error.message; throw error; } });
    expect(say[0]).toMatch(/^Done\. 10 AVAX became 55\.\d+ USDT\.$/); expect(say[1]).toBe('You pulled an uncommon card worth $62. Keep it or sell it?'); expect(say[2]).toBe('Sold for $52.70. $42.16 is in Savings.'); expect(say[3]).toBe('Over the $100 limit per pack.'); expect(doc.asks).toEqual([]);
    expect(doc.saved[0]!.received).toBe(4216); expect(doc.cards).toHaveLength(0); expect(view(doc, Date.now(), SPARE.prices).coins.find(c => c.coin === 'AVAX')?.units).toBe(30 * 1e8);
  });
  it('starts from the same wallet everybody gets', () => { const real = emptyWallet('x', 0), example = fresh(); expect(example.balance).toBe(real.balance); expect(example.coins).toEqual(real.coins); expect(example.limits).toEqual(real.limits); });
});
