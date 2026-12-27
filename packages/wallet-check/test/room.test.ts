// The Overload page around the game: what it says, that its link opens the right room, and that its styles stay its own.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ENTRY, MODE, nameOf, type Room } from '../../overload/src/rules';
import { isPlaying, nth, RoomBoard, RoomTicket, RoomView } from '../src/packs/Room';
import { placeNow, roomToReturnTo, setPlace } from '../src/packs/room-link';
import type { RoomDesk } from '../src/packs/useRoom';

vi.stubGlobal('matchMedia', () => ({ matches: false }));
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ');
const pack = { code: 'pokemon_50', category: 'Pokémon', edition: 'Elite', price: 50, buyback: 85 }, id = 'Abcdefgh1234';
const room = (more: Partial<Room> = {}): Room => ({ id, game: 1, pack, most: 64, promise: 'ab'.repeat(32), state: 'waiting', players: [1, 2, 3], bots: [3], watching: 2, me: { n: 2, plays: true, muted: false }, startsAt: 0, now: 0, closesAt: 1, length: 0, from: 0, rounds: [], every: 1500, ...more });
const desk = (more: Partial<RoomDesk> = {}): RoomDesk => ({ room: null, chat: [], busy: false, problem: '', said: '', plays: true, setPlays: () => {}, arriving: false, here: true, enter: () => {}, leave: () => {}, link: `https://beta.error402.io/#overload=${id}`, host: false, ...Object.fromEntries(['make', 'play', 'watch', 'bots', 'start', 'again', 'close', 'hide', 'mute', 'say', 'check'].map(k => [k, async () => true])), ...more }) as RoomDesk;
const view = (o: RoomDesk) => renderToStaticMarkup(createElement(RoomView, { o, scene: null, sound: null, box: () => {}, onWon: () => {} }));

describe('Overload on the page', () => {
  it('says what it costs and that nobody pays, without asking for a name', () => {
    const html = renderToStaticMarkup(createElement(RoomTicket, { o: desk(), shown: [pack], pack, onPack: () => {} })), said = text(html);
    expect(said).toContain(MODE); expect(said).toContain('nobody pays'); expect(said).toContain(`${ENTRY} packs`); expect(said).toContain(`$${50 * ENTRY} each`); expect(html).not.toMatch(/type="text"|placeholder/);
    expect(text(renderToStaticMarkup(createElement(RoomBoard)))).toContain('You keep your cards');
  });
  it('shows a guest who they are, and only the host the buttons that run the room', () => {
    const guest = text(view(desk({ room: room() }))); expect(guest).toContain(`You, ${nameOf(id, 2)}`); expect(guest).toContain('The host starts the game.'); expect(guest).toContain('2 watching'); expect(guest).not.toContain('Start with');
    const host = view(desk({ room: room({ me: { n: 1, plays: true, muted: false } }), host: true })); expect(text(host)).toContain('Start with 3 players'); expect(text(host)).toContain('Bots, up to 8 16 32 64'); expect(host).toContain('Scan to join');
    expect(text(view(desk({ room: room({ players: [1], bots: [], me: { n: 1, plays: true, muted: false } }), host: true })))).toContain('Waiting for players');
  });
  it('shows messages as plain text, and tells a muted person so', () => {
    const html = view(desk({ room: room({ me: { n: 2, plays: true, muted: true } }), chat: [{ n: 1, who: 3, text: '<img src=x onerror=alert(1)>' }] })); expect(html).toContain('&lt;img src=x'); expect(html).not.toContain('<img src=x'); expect(html).toContain('The host has muted you'); expect(html).not.toContain('Moderate the message');
    expect(view(desk({ room: room(), host: true, chat: [{ n: 1, who: 3, text: 'hi' }] }))).toContain(`Moderate the message from ${nameOf(id, 3)}`);
  });
  it('explains a room that is closed or gone', () => { expect(text(view(desk({ room: room({ state: 'closed' }) })))).toContain('This room is closed'); expect(text(view(desk({ problem: 'This room does not exist any more.' })))).toContain('does not exist any more'); });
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
