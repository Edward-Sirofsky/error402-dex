import { describe, expect, it } from 'vitest';
import page from '../index.html?raw';
import script from '../public/look.js?raw';
import css from '../src/glass/glass.css?raw';
import { LOOK_KEY } from '../src/look';

const start = (saved: string | null | Error) => {
  const dataset: Record<string, string> = {};
  new Function('document', 'localStorage', script)({ documentElement: { dataset } }, { getItem: (key: string) => { if (saved instanceof Error) throw saved; return key === LOOK_KEY ? saved : null; } });
  return dataset.look;
};
describe('the first moment of a visit', () => {
  it('starts in plain colours, which a new browser can show at once', () => {
    expect(page).toContain('<html lang="en" data-glass="wait">');
    expect(css).toMatch(/:root\[data-glass=wait\][^{]*\{background-image:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;\}/);
  });
  it('is light for somebody who chose the light look, before anything else has loaded', () => {
    expect(page.indexOf('<script src="/look.js"></script>')).toBeGreaterThan(0); expect(page.indexOf('/look.js')).toBeLessThan(page.indexOf('type="module"'));
    expect(start('light')).toBe('light'); expect(start('dark')).toBeUndefined(); expect(start('ember')).toBeUndefined(); expect(start(null)).toBeUndefined(); expect(start(new Error('blocked'))).toBeUndefined();
  });
});
