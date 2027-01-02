// The parts of the Packs page that can be checked without a screen: the melt, the heat scale, the mark and the wiring.
import { describe, expect, it } from 'vitest';
import icon from '../public/favicon.svg?raw';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CATCH_AT, HeatField } from '../src/packs/heat-field';
import { DARK, EMBER, heatColour, LIGHT, priceHeat, TIER_HEAT } from '../src/packs/heat';
import { MARK, SHORT, WORDMARK, WRITTEN, WRITTEN_402 } from '../src/mark';
import page from '../src/packs/PacksPage.tsx?raw';
import { PLATES, plateFor, SPORT_PLATES } from '../src/packs/relief';
import { CATEGORY_ORDER } from '../../packs/src/normalize';
import { TIERS } from '../../packs/src/types';
import type { NetworkId } from '../src/network';

const memory = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => memory.get(k) ?? null, setItem: (k: string, v: string) => { memory.set(k, v); }, removeItem: (k: string) => { memory.delete(k); } } });
const { App } = await import('../src/main');
const FRAME = 1 / 60;

describe('melting a pack', () => {
  it('stays whole when nobody touches it', () => {
    const field = new HeatField(); for (let i = 0; i < 600; i++) field.step(FRAME);
    expect(field.melted).toBe(0); expect(field.edge()).toBeNull();
  });
  it('a quick tap warms it without opening it, and the heat fades', () => {
    const field = new HeatField(); field.torch(0.5, 0.5, 0.5, 0.5, FRAME); field.step(FRAME); const warm = Math.max(...field.heat);
    for (let i = 0; i < 240; i++) field.step(FRAME);
    expect(warm).toBeGreaterThan(0.1); expect(Math.max(...field.heat)).toBeLessThan(warm * 0.3); expect(field.melted).toBeLessThan(CATCH_AT / 4);
  });
  it('drawing across it opens it within a few seconds, and then the rest goes by itself', () => {
    const field = new HeatField(); let frames = 0, u = 0.1, v = 0.9;
    while (field.melted < CATCH_AT && frames < 600) { const t = frames / 150, nu = 0.5 + 0.4 * Math.sin(t * 9), nv = 0.9 - (t % 1) * 0.8; field.torch(u, v, nu, nv, FRAME); field.step(FRAME); u = nu; v = nv; frames++; }
    expect(frames).toBeGreaterThan(20); expect(frames).toBeLessThan(300); expect(field.edge()).not.toBeNull();
    field.fire = 1; for (let i = 0; i < 69; i++) field.step(FRAME); // the 1.15 s the scene gives it
    expect(field.melted).toBeGreaterThan(0.95);
    field.reset(); expect(field.melted + field.fire + Math.max(...field.gone)).toBe(0);
  });
  it('ignores strokes outside the pack and survives long frames', () => {
    const field = new HeatField(); field.torch(-3, 4, -2, 5, FRAME); field.step(5);
    expect(Math.max(...field.heat)).toBe(0); field.torch(0, 0, 1, 1, 0.05); field.step(5); expect([...field.heat].every(Number.isFinite)).toBe(true);
  });
});

describe('the heat scale', () => {
  it('rises with rarity and with price', () => {
    const tiers = TIERS.map(t => TIER_HEAT[t]); expect([...tiers].sort((a, b) => a - b)).toEqual(tiers);
    expect(priceHeat(25)).toBe(0); expect(priceHeat(5000)).toBeCloseTo(1); expect(priceHeat(100)).toBeLessThan(priceHeat(250)); expect(priceHeat(1e9)).toBe(1); expect(priceHeat(0)).toBe(0);
  });
  const channels = (heat: number, ramp = DARK) => heatColour(heat, ramp).match(/\d+/g)!.map(Number);
  it.each([['dark', DARK], ['light', LIGHT], ['ember', EMBER]])('never passes through purple on the way from blue to gold (%s)', (_, ramp) => {
    for (let i = 0; i <= 200; i++) { const [r, g, b] = channels(i / 200, ramp); expect(g, `at ${i / 200}`).toBeGreaterThanOrEqual(Math.min(r, b)); }
  });
  it.each([['dark', DARK], ['light', LIGHT], ['ember', EMBER]])('has no hard edge: neighbouring steps stay close all the way (%s)', (_, ramp) => {
    for (let i = 1; i <= 200; i++) { const a = channels((i - 1) / 200, ramp), b = channels(i / 200, ramp); expect(Math.max(...a.map((v, k) => Math.abs(v - b[k]))), `at ${i / 200}`).toBeLessThanOrEqual(6); }
  });
  it('starts blue and ends gold', () => { const [r0, , b0] = channels(0.3), [r1, , b1] = channels(1); expect(b0).toBeGreaterThan(r0 * 2); expect(r1).toBeGreaterThan(b1 * 2); });
});

describe('wiring', () => {
  it('has an engraving for every kind of pack the supplier sells', () => { expect(Object.keys(PLATES).sort()).toEqual([...CATEGORY_ORDER].sort()); });
  it('puts the right ball on a sports pack, and a star on mixed ones', () => {
    const all = [...Object.values(PLATES), ...Object.values(SPORT_PLATES)]; expect(new Set(all).size).toBe(all.length);
    for (const [edition, plate] of Object.entries(SPORT_PLATES)) expect(plateFor({ category: 'Sports', edition })).toBe(plate);
    expect(plateFor({ category: 'Sports', edition: 'All-Star' })).toBe(PLATES.Sports);
    expect(plateFor({ category: 'Pokémon', edition: 'Soccer' })).toBe(PLATES['Pokémon']); expect(plateFor({ category: 'Something new', edition: '$50' })).toBeUndefined();
  });
  it('offers Packs on both networks and shows the name to screen readers', () => {
    for (const initialNetwork of ['zksys-testnet', 'solana-devnet'] satisfies NetworkId[]) { const html = renderToStaticMarkup(createElement(App as (props: { initialNetwork: NetworkId }) => ReturnType<typeof App>, { initialNetwork })); expect(html).toMatch(/>Packs<\/button>/); expect(html).toMatch(/role="img" aria-label="error402"/); expect(html).toContain(WRITTEN.letters); }
  });
  it('shows one network button with a name and a badge, and explains itself to screen readers', () => { const html = renderToStaticMarkup(createElement(App)); expect(html).toContain('aria-haspopup="listbox"'); expect(html).toContain('aria-label="Network: zkSYS, Testnet"'); expect(html).not.toContain('aria-label="Network" value'); });
  it('stamps only the 402 of the logo on the packs, and keeps the two halves of its zero apart', () => {
    const starts = SHORT.letters.split(/(?=M)/).map(part => parseFloat(part.slice(1)));
    expect(starts).toHaveLength(3); // the 4 is drawn in two pieces, the 2 in one
    expect(starts.every(x => x >= SHORT.left && x <= SHORT.right)).toBe(true);
    const [x0, y0, x1, y1] = SHORT.zero.cut, line = (x: number) => y0 + (x - x0) * (y1 - y0) / (x1 - x0), corner = (path: string) => /^M([\d.]+) ([\d.]+)/.exec(path)!.slice(1).map(Number);
    const [coldX, coldY] = corner(WORDMARK.cold), [hotX, hotY] = corner(WORDMARK.hot);
    expect(coldY).toBeLessThan(line(coldX) + 0.1); expect(hotY).toBeGreaterThan(line(hotX));
  });
  it('writes the name with the glass zero between the 4 and the 2', () => {
    const starts = (path: string) => [...path.matchAll(/M([\d.]+)/g)].map(m => +m[1]!), { x, y, width, height } = WRITTEN.zero;
    expect(starts(WRITTEN.letters).filter(at => at > x && at < x + width)).toEqual([]); expect(Math.max(...starts(WRITTEN.letters))).toBeGreaterThan(x + width - .5);
    expect(starts(WRITTEN.letters).slice(0, -1)).toEqual(starts(WORDMARK.letters).slice(0, -1)); expect(y + height).toBeLessThan(WRITTEN.height); expect(WRITTEN.letters.endsWith(WRITTEN_402.letters)).toBe(true);
  });
  it('says how to open a pack, on the packs themselves', () => { expect(page).toContain("'Double-tap' : 'Double-click'"); });
  it('uses the same mark in the browser icon', () => { expect(icon).toContain(MARK.cold); expect(icon).toContain(MARK.hot); });
  it('never connects a wallet or sends a transaction from the Packs page', () => {
    const files = import.meta.glob<string>('../src/packs/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true });
    expect(Object.keys(files).length).toBeGreaterThan(6);
    for (const [file, source] of Object.entries(files)) expect(source, file).not.toMatch(/eth_|sendTransaction|signMessage|from ['"]viem|\.\.\/wallet/);
  });
});
