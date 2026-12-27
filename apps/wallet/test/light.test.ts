import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(f => f.isDirectory() ? files(join(dir, f.name)) : /\.tsx?$/.test(f.name) ? [join(dir, f.name)] : []);
/** The text between the brackets of every call of this name. */
function calls(code: string, name: string): string[] {
  const out: string[] = [];
  for (const m of code.matchAll(new RegExp(`\\b${name}(?:<[^(]*>)?\\(`, 'g'))) { let i = m.index + m[0].length, deep = 1; const from = i; for (; i < code.length && deep; i++) deep += code[i] === '(' ? 1 : code[i] === ')' ? -1 : 0; out.push(code.slice(from, i - 1)); }
  return out;
}
// A derived value listens to every shared value inside it, also the ones it writes. Writing one starts it again on every picture, and
// that once made the phone redraw every pane of glass all the time.
it('never writes to a shared value inside a derived one', () => {
  const all = files(join(__dirname, '../src')).flatMap(f => calls(readFileSync(f, 'utf8'), 'useDerivedValue').map(body => ({ f, body })));
  expect(all.length).toBeGreaterThan(3);
  expect(all.filter(({ body }) => /\.value\s*[-+*/]?=(?!=)/.test(body)).map(({ f, body }) => `${f}: ${body.slice(0, 80)}`)).toEqual([]);
});
it('would notice it', () => { expect(calls('useDerivedValue(() => { now.value = blend(from.value); });', 'useDerivedValue').some(b => /\.value\s*[-+*/]?=(?!=)/.test(b))).toBe(true); });
