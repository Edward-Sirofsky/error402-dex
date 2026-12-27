// The Rumble page around the game: what it says, that its link opens the right room, and that its styles stay its own.
import { nth } from '../../gifts/src/gift';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ENTRY, MODE, nameOf, type Room } from '../../rumble/src/rules';
import headers from '../public/_headers?raw';
import { IMAGE_ORIGIN } from '../../packs/src/normalize';
import { fitWall, howOf, isPlaying, RoomBoard, RoomTicket, RoomView, seatsOf } from '../src/packs/Room';
import { placeNow, roomToReturnTo, setPlace } from '../src/packs/room-link';
import type { RoomDesk } from '../src/packs/useRoom';

vi.stubGlobal('matchMedia', () => ({ matches: false }));
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
const pack = { code: 'pokemon_50', category: 'Pokémon', edition: 'Elite', price: 50, buyback: 85 }, id = 'Abcdefgh1234';
const room = (more: Partial<Room> = {}): Room => ({ id, game: 1, pack, most: 64, promise: 'ab'.repeat(32), state: 'waiting', players: [1, 2, 3], bots: [3], watching: 2, private: false, asks: [], me: { n: 2, plays: true, muted: false, door: 'in' }, startsAt: 0, now: 0, closesAt: 1, length: 0, from: 0, rounds: [], every: 1500, ...more });
const desk = (more: Partial<RoomDesk> = {}): RoomDesk => ({ room: null, chat: [], busy: false, problem: '', said: '', plays: true, setPlays: () => {}, closed: false, setClosed: () => {}, arriving: false, here: true, enter: () => {}, leave: () => {}, link: `https://beta.error402.io/#rumble=${id}`, host: false, ...Object.fromEntries(['make', 'play', 'watch', 'bots', 'start', 'again', 'close', 'hide', 'mute', 'let', 'remove', 'say', 'check'].map(k => [k, async () => true])), ...more }) as RoomDesk;
const view = (o: RoomDesk) => renderToStaticMarkup(createElement(RoomView, { o, scene: null, sound: null, box: () => {}, onWon: () => {}, onShare: () => {} }));

describe('Rumble on the page', () => {
  it('says what it costs and that nobody pays, without asking for a name', () => {
    const html = renderToStaticMarkup(createElement(RoomTicket, { o: desk(), shown: [pack], pack, onPack: () => {} })), said = text(html);
    expect(said).toContain(MODE); expect(said).toContain('nobody pays'); expect(said).toContain(`${ENTRY} packs`); expect(said).toContain(`$${50 * ENTRY} each`); expect(html).not.toMatch(/type="text"|placeholder/);
    expect(text(renderToStaticMarkup(createElement(RoomBoard)))).toContain('You keep your cards');
  });
  it('shows a guest who they are, and only the host the buttons that run the room', () => {
    const guest = text(view(desk({ room: room() }))); expect(guest).toContain(`You, ${nameOf(id, 2)}`); expect(guest).toContain('The host starts the game.'); expect(guest).toContain('2 watching'); expect(guest).not.toContain('Start with');
    const host = view(desk({ room: room({ me: { n: 1, plays: true, muted: false, door: 'in' } }), host: true })); expect(text(host)).toContain('Start with 3 players'); expect(text(host)).toContain('Bots, up to 8 16 32'); expect(host).toContain('Scan to join');
    expect(text(view(desk({ room: room({ players: [1], bots: [], me: { n: 1, plays: true, muted: false, door: 'in' } }), host: true })))).toContain('Waiting for players');
  });
  it('shows messages as plain text, and tells a muted person so', () => {
    const html = view(desk({ room: room({ me: { n: 2, plays: true, muted: true, door: 'in' } }), chat: [{ n: 1, who: 3, text: '<img src=x onerror=alert(1)>' }] })); expect(html).toContain('&lt;img src=x'); expect(html).not.toContain('<img src=x'); expect(html).toContain('The host has muted you'); expect(html).not.toContain('Moderate the message');
    expect(view(desk({ room: room(), host: true, chat: [{ n: 1, who: 3, text: 'hi' }] }))).toContain(`Moderate the message from ${nameOf(id, 3)}`);
  });
  it('shows the door of a private room to the host only, and tells everybody else where they stand', () => {
    const at = { private: true, asks: [4, 5] }, me = { n: 1, plays: true, muted: false, door: 'in' as const }, html = view(desk({ room: room({ ...at, me }), host: true }));
    expect(text(html)).toContain('2 at the door Let all in'); for (const n of [4, 5]) { expect(html).toContain(`Let ${nameOf(id, n)} in`); expect(html).toContain(`Do not let ${nameOf(id, n)} in`); } expect(text(view(desk({ room: room({ ...at, asks: [4], me }), host: true })))).not.toContain('Let all in');
    const guest = (door: 'asks' | 'watches' | 'out') => text(view(desk({ room: room({ private: true, players: [1], bots: [], me: { n: 2, plays: false, muted: false, door } }) })));
    // The name on their own screen is the one the host sees at the door.
    expect(guest('asks')).toContain(`You are ${nameOf(id, 2)} . Waiting for the host to let you in.`); expect(guest('asks')).toContain('Just watch'); expect(guest('watches')).toContain('Ask to play'); expect(guest('out')).toContain('You are not in this game. You can still watch.'); expect(guest('out')).not.toMatch(/Ask to play|Play too|Just watch/);
    const ticket = (closed: boolean) => text(renderToStaticMarkup(createElement(RoomTicket, { o: desk({ closed }), shown: [pack], pack, onPack: () => {} }))); expect(ticket(false)).toContain('anyone with the link can play'); expect(ticket(true)).toContain('You let each player in'); expect(ticket(true)).toContain('Up to 32');
  });
  it('explains a room that is closed or gone', () => { expect(text(view(desk({ room: room({ state: 'closed' }) })))).toContain('This room is closed'); expect(text(view(desk({ problem: 'This room does not exist any more.' })))).toContain('does not exist any more'); });
  it('says before anybody joins what going out first costs', () => {
    const line = 'If you go out in round 1, your second pack stays in the game.'; expect(text(renderToStaticMarkup(createElement(RoomBoard)))).toContain(line);
    for (const host of [true, false]) expect(text(view(desk({ room: room(), host })))).toContain(line);
  });
  it('shows whoever plays their own pack or the whole room, and everybody the last four', () => {
    const round = (n: number, win?: true) => ({ order: Array.from({ length: n }, (_, i) => n - i), cards: [], keep: n >> 1, ...(win ? { win } : {}) });
    expect(howOf(round(16), 5, true)).toBe('all'); expect(howOf(round(16), 5, false)).toBe('mine'); expect(howOf(round(16), 0, false)).toBe('all'); expect(howOf(round(16), 17, false)).toBe('all');
    for (const wide of [true, false]) { expect(howOf(round(4), 2, wide)).toBe('few'); expect(howOf(round(5, true), 5, wide)).toBe('all'); }
    expect(seatsOf(round(16), 5, 'mine')).toEqual([11]); expect(seatsOf(round(3), 1, 'few')).toEqual([2, 1, 0]);
  });
  it('fits a whole room on every screen without cutting anything off', () => {
    for (const [W, H] of [[366, 386], [336, 237], [366, 180], [520, 226], [1041, 649], [1500, 800], [2000, 1116], [780, 905]] as const) for (let n = 5; n <= 64; n++) {
      const { cols, w, gap, tiny } = fitWall(n, W, H), rows = Math.ceil(n / cols), wide = cols * w + gap * (cols - 1), tall = rows * (w * 1.62 + (tiny ? 0 : 24)) + gap * (rows - 1);
      expect(wide, `${n} in ${W}x${H}`).toBeLessThanOrEqual(W); expect(tall, `${n} in ${W}x${H}`).toBeLessThanOrEqual(H + 1); if (!tiny) expect(w).toBeGreaterThanOrEqual(36);
    }
  });
  it('may load card pictures from the supplier, and no other new place', () => { const rule = headers.match(/img-src ([^;]+)/)![1]!.split(' '); expect(rule).toContain(IMAGE_ORIGIN); expect(rule).not.toContain('*'); expect(rule).not.toContain('https:'); expect(headers.match(/script-src ([^;]+)/)![1]).toBe("'self'"); });
  it('counts places the way people do', () => { expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 63, 64].map(nth)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '63rd', '64th']); });
  it('covers the page only while there is something to show', () => { expect(isPlaying(null)).toBe(false); expect(isPlaying(room())).toBe(false); expect(isPlaying(room({ state: 'running' }))).toBe(true); expect(isPlaying(room({ state: 'over' }))).toBe(true); });
  it('finds the way back after a reload, but not after leaving on purpose', () => {
    const kept = new Map<string, string>(); vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
    try {
      expect(roomToReturnTo()).toBeUndefined(); setPlace({ id: 'abcDEF_12-34', inside: true }); expect(roomToReturnTo()).toBe('abcDEF_12-34');
      setPlace({ id: 'abcDEF_12-34', inside: false }); expect(roomToReturnTo()).toBeUndefined(); expect(placeNow()?.id).toBe('abcDEF_12-34');
      setPlace(null); expect(placeNow()).toBeNull(); kept.set('error402-room', '{"id":"<script>","inside":true}'); expect(roomToReturnTo()).toBeUndefined(); kept.set('error402-room', '"old"'); expect(roomToReturnTo()).toBeUndefined();
    } finally { vi.unstubAllGlobals(); }
  });
  it('keeps its style names to itself', async () => {
    // Read from the disk: the test runner hands out empty style sheets. This package has no Node types, so the two calls are described here.
    const fs = await import(/* @vite-ignore */ 'node:fs' as string) as { readFileSync(file: URL, as: 'utf8'): string; readdirSync(folder: URL, how: { recursive: true }): string[] };
    const src = new URL('../src/', import.meta.url), files = fs.readdirSync(src, { recursive: true }).map(f => f.replace(/\\/g, '/')).filter(f => f.endsWith('.css') && !/room\.css$|glass\.css$/.test(f)); expect(files.length).toBeGreaterThan(8);
    for (const f of files) { const css = fs.readFileSync(new URL(f, src), 'utf8'); expect(css.length, f).toBeGreaterThan(40); expect(css.match(/\.o-[a-z]+/g) ?? [], f).toEqual([]); }
  });
});
