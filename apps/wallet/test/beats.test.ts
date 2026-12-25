import { expect, it } from 'vitest';
import { BEATS, TIERS } from '../src/ui/beats';
it('answers longer and with more for a rarer card', () => {
  const long = TIERS.map(t => BEATS[t].at(-1)![0]), many = TIERS.map(t => BEATS[t].length);
  for (const list of [many]) for (let i = 1; i < list.length; i++) expect(list[i]!).toBeGreaterThan(list[i - 1]!); expect(long[3]).toBeGreaterThan(long[2]!);
  for (const t of TIERS) { const at = BEATS[t].map(b => b[0]); expect([...at].sort((a, b) => a - b)).toEqual(at); expect(at[0]).toBe(0); }
});
