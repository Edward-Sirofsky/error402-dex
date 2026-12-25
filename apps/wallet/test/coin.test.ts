import { describe, expect, it } from 'vitest';
import { smooth } from '../src/net/curve';
describe('the price line', () => {
  it('goes through every point and never beyond a high or a low', () => {
    const points = [{ x: 0, y: 10 }, { x: 10, y: 40 }, { x: 20, y: 40 }, { x: 30, y: 5 }, { x: 40, y: 22 }], d = smooth(points), numbers = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map(m => [Number(m[1]), Number(m[2])] as const);
    for (const p of points) expect(numbers).toContainEqual([p.x, p.y]); for (const [, y] of numbers) { expect(y).toBeGreaterThanOrEqual(5); expect(y).toBeLessThanOrEqual(40); }
  });
  it('draws nothing from a single price', () => expect(smooth([{ x: 0, y: 1 }])).toBe(''));
});
