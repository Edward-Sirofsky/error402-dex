import { describe, expect, it } from 'vitest';
import { RULES } from '../src/glass/field';
import { POSES } from '../src/glass/light';
import css from '../src/glass/glass.css?raw';
import glow from '../src/Glow.tsx?raw';

const live = css.split('\n').filter((line, i, all) => line.startsWith(':root[data-glass=live]') || all[i - 1]?.startsWith(':root[data-glass=live]')).join('\n');

describe('glass', () => {
  it('clears the own background of everything that is drawn, so no pane is painted twice or hidden', () => {
    const drawn = RULES.flatMap(([rule]) => rule.replace(/:is\([^)]*\)\S*/g, '').split(',')).map(s => s.trim()).filter(s => s && !/[[:]/.test(s));
    expect(drawn.length).toBeGreaterThan(40);
    expect(drawn.filter(s => !live.includes(s))).toEqual([]);
  });
  it('has a place for the light on every page', () => { for (const page of ['trade', 'packs', 'pools', 'agents']) expect(POSES[page]).toHaveLength(4); });
  it('keeps a readable version for people who ask for less transparency, and stops moving when asked', () => {
    expect(css).toContain(':root[data-glass=solid]');
    expect(glow).toContain('prefers-reduced-motion');
  });
});
