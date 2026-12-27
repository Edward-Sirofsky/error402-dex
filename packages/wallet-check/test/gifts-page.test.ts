// What a giver and a guest see, state by state. The server's own rules are tested in packages/gifts.
import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Gift, Shared } from '../../gifts/src/gift';
import type { Pack, Pull } from '../../packs/src/types';
import { GiftBoard, GiftScreen, GiftTicket, Welcome } from '../src/packs/Gift';
import { Qr } from '../src/Qr';
import { Result, type Opening } from '../src/packs/Results';
import type { GiftDesk, Visit } from '../src/packs/useGifts';
import page from '../src/packs/PacksPage.tsx?raw';
import routes from '../public/_routes.json';

const odds = { common: 0.8, uncommon: 0.15, rare: 0.04, epic: 0.01 }, range = { from: 30, to: 60 };
const pack: Pack = { code: 'p_50', category: 'Pokémon', edition: 'Elite', price: 50, buyback: 85, average: 47, open: true, odds, stock: { common: 9, uncommon: 9, rare: 9, epic: 9 }, ranges: { common: range, uncommon: range, rare: range, epic: range } };
const card: Pull = { id: 'c1', name: '2026 #037 Bulbasaur PSA 10 Promos', grade: 'PSA GEM MT 10', value: 63, tier: 'uncommon', front: 'https://cards.example/f.png', back: null, at: '2026-12-22T00:00:00Z', wallet: 'FHme' };
const gift = (more: Partial<Gift> = {}): Gift => ({ id: 'AbCdEfGh1234', state: 'open', pack, note: 'Launch night', size: 10, opened: 0, made: 0, ends: 1e15, ...more });
const nothing = () => {}, text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
const desk = (more: object = {}) => ({ list: [], live: null, size: 10, setSize: nothing, to: 'room', setTo: nothing, note: '', setNote: nothing, said: '', busy: false, problem: '', screen: false, setScreen: nothing, make: nothing, show: nothing, stop: nothing, leave: nothing, link: 'https://beta.error402.io/gift/AbCdEfGh1234', ...more }) as unknown as GiftDesk;
const ticket = (g: GiftDesk) => text(renderToStaticMarkup(createElement(GiftTicket, { g, shown: [pack], pack, onPack: nothing })));
const visit = (more: object) => ({ here: true, gift: null, shared: null, problem: '', pack, retry: nothing, open: nothing, seen: nothing, leave: nothing, ...more }) as unknown as Visit;
const welcome = (v: Visit) => text(renderToStaticMarkup(createElement(Welcome, { v, flat: false, box: nothing, busy: false, problem: '', onOpen: nothing, onShare: nothing, onWatch: nothing, onLeave: nothing, pointer: {} })));

describe('packs for one friend', () => {
  it('sends free packs, not money, and says how many', () => {
    const t = ticket(desk({ to: 'friend', size: 25 })); expect(t).toContain('How many packs you send'); expect(t).toContain('25 × $50 Pokémon, $1,250 in total'); expect(t).toContain('not as money'); expect(t).toContain('🎁 Gift 25 packs'); expect(t).toContain('Demo, nobody pays');
    const live = ticket(desk({ live: gift({ friend: true, size: 5 }) })); expect(live).toContain('Whoever opens it first gets all 5 packs, for free'); expect(live).toContain('5 × $50'); expect(live).not.toContain('Big screen');
  });
  it('greets the friend with free packs and one button', () => {
    const first = welcome(visit({ gift: gift({ friend: true, size: 5, note: '' }) })); expect(first).toContain('5 free $50 packs for you'); expect(first).toContain('🎁 Open gift pack'); expect(first).not.toContain('Later');
    const later = welcome(visit({ gift: gift({ friend: true, size: 5, opened: 3, got: [card, card, card] }) })); expect(later).toContain('2 free packs left'); expect(later).toContain('🎁 Open gift pack');
    expect(welcome(visit({ gift: gift({ friend: true, size: 2, opened: 2, state: 'gone', got: [card, card] }) }))).toContain('All your gift packs are open');
  });
  it('tells everybody else that the present has an owner', () => { const t = welcome(visit({ gift: gift({ friend: true, size: 5, opened: 1, state: 'taken' }) })); expect(t).toContain('This gift has an owner'); expect(t).not.toContain('Open gift pack'); });
  it('goes straight on to the next free pack after a card', () => {
    const rip = { key: 'gift-a-0', card, auto: false, outcome: 'open' as const, paid: 0 }, show = (free?: number) => text(renderToStaticMarkup(createElement(Result, { opening: { pack, rips: [rip], at: 0, replay: false, gift: 'AbCdEfGh1234', ...(free ? { free } : {}) }, flat: false, busy: false, ago: 'now', onPlace: nothing, onNext: nothing, onRest: nothing, onShare: nothing, onFinish: nothing })));
    expect(show(4)).toContain('🎁 Open the next gift pack 4 free packs left'); expect(show(4)).toContain('Sell and open next'); expect(show()).not.toContain('next gift pack'); expect(show()).toContain('Keep');
  });
});

describe('giving packs away', () => {
  it('says what it adds up to, and that nobody pays', () => { const t = ticket(desk()); expect(t).toContain('10 × $50 Pokémon, $500 in total'); expect(t).toContain('Demo, nobody pays'); expect(t).toContain('Make the gift link'); });
  it('shows what will be left of a message before the link is made', () => { expect(ticket(desk({ note: 'Join t.me/x now', said: 'Join now' }))).toContain('Shows as “Join now”'); expect(ticket(desk({ note: 'Hello', said: 'Hello' }))).not.toContain('Shows as'); });
  it('hands over a code and a link, and takes them away once the packs are gone', () => {
    const open = ticket(desk({ live: gift({ opened: 3 }) })); expect(open).toContain('Everyone who opens the link or scans the code gets 1 of 10 packs'); expect(open).toContain('3 of 10 opened'); expect(open).toContain('Copy link');
    const gone = ticket(desk({ live: gift({ opened: 10, state: 'gone' }) })); expect(gone).toContain('All opened'); expect(gone).not.toContain('Copy link'); expect(gone).not.toContain('Stop gift');
  });
  it('draws the code dark on white with a quiet border, so every camera reads it', () => {
    const svg = renderToStaticMarkup(createElement(Qr, { text: 'https://beta.error402.io/gift/AbCdEfGh1234' })), size = Number(svg.match(/viewBox="0 0 (\d+)/)![1]);
    const dots = [...svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)].map(m => [Number(m[1]), Number(m[2])]); expect(dots.length).toBeGreaterThan(200);
    for (const at of dots.flat()) { expect(at).toBeGreaterThanOrEqual(2); expect(at).toBeLessThan(size - 2); }
  });
  it('says that a pack is being ripped without saying what is in it', () => {
    const screen = (live: Gift) => text(renderToStaticMarkup(createElement(GiftScreen, { g: desk({ live }), box: nothing })));
    expect(screen(gift())).toContain('The first pull lands here'); expect(screen(gift({ opened: 1, pulls: [] }))).toContain('One pack is being ripped right now');
    const some = screen(gift({ opened: 3, pulls: [{ card, at: 0 }] })); expect(some).toContain('2 packs are being ripped right now'); expect(some).toContain('$63'); expect(some).toContain('7 of 10 packs left');
    expect(text(renderToStaticMarkup(createElement(GiftBoard, { g: desk({ live: gift({ opened: 1, pulls: [] }) }), now: 0 })))).toContain('One pack is being ripped right now');
  });
});

describe('arriving with a link', () => {
  it('offers one thing to do', () => { const t = welcome(visit({ gift: gift() })); expect(t).toContain('Launch night'); expect(t).toContain('You got a $50 Pokémon pack'); expect(t).toContain('Rip it open'); expect(t).not.toContain('Go to error402'); });
  it('gives the card back to somebody who already opened theirs, also when the rest is gone', () => { const t = welcome(visit({ gift: gift({ state: 'gone', opened: 10, mine: card }) })); expect(t).toContain('Bulbasaur PSA 10'); expect(t).toContain('Share your pull'); expect(t).not.toContain('Rip it open'); });
  it.each([[{ state: 'gone', opened: 10 }, 'All 10 packs from this gift'], [{ state: 'gone', size: 1, opened: 1 }, 'Somebody has already opened this one'], [{ state: 'closed' }, 'This gift has ended']] as const)('never leaves a dead end: %o', (more, says) => { const t = welcome(visit({ gift: gift(more) })); expect(t).toContain(says); expect(t).toContain('Rip a demo pack anyway'); });
  it('can try again when the connection fails', () => { const t = welcome(visit({ problem: 'No connection. Try again.' })); expect(t).toContain('No connection'); expect(t).toContain('Try again'); });
  it('does not let a visitor post somebody else’s pull as their own', () => {
    const shared: Shared = { id: 'AbCdEfGh1234', made: 0, pack, card, gift: true, note: '' }, t = welcome(visit({ shared })); expect(t).toContain('Rip your own pack'); expect(t).not.toContain('Share your pull');
    const opening = (more: Partial<Opening>): Opening => ({ pack, rips: [{ key: 'k', card, auto: false, outcome: 'open', paid: 0 }], at: 0, replay: false, ...more });
    const buttons = (more: Partial<Opening>) => [...renderToStaticMarkup(createElement(Result, { opening: opening(more), flat: true, busy: false, ago: '1h ago', onPlace: nothing, onNext: nothing, onRest: nothing, onShare: nothing, onFinish: nothing })).matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(m => text(m[1]!).trim());
    expect(buttons({ replay: true }).join()).not.toContain('Share'); expect(buttons({ gift: 'AbCdEfGh1234' })[0]).toBe('Share your pull');
    const own = buttons({}); expect(own).toContain('Share'); expect(own[1]).toMatch(/^Sell back & rip another|^Sell back &amp; rip another/);
  });
});

it('sends gift and pull addresses to the server, so that links get their own preview', () => { for (const path of ['/gift/*', '/rip/*', '/api/gifts', '/api/rips', '/api/rips/*']) expect(routes.include).toContain(path); });
it('keeps the page behind a gift out of reach', () => { expect(page).toContain('inert={away || !!sharing || !!checkout}'); });
