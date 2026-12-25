import { describe, expect, it } from 'vitest';
import { megabytes, readRelease } from '../src/release.js';
const good = { version: '1.0.0', build: 1, file: '/app/402-1.0.0.apk', bytes: 41_300_000, sha256: 'ab'.repeat(32), parts: 2 };
describe('the app that can be downloaded', () => {
  it('reads a proper release', () => { expect(readRelease(good)).toEqual(good); expect(readRelease({ ...good, more: 'x' })).toEqual(good); expect(megabytes(good.bytes)).toBe('41 MB'); });
  it('offers nothing when anything is odd', () => {
    for (const bad of [null, undefined, '<!doctype html>', [], {}, { ...good, version: '1.0' }, { ...good, version: '1.0.0"><script>' }, { ...good, build: 0 }, { ...good, build: '1' }, { ...good, bytes: 12 }, { ...good, sha256: 'AB'.repeat(32) }, { ...good, sha256: 'ab' }, { ...good, parts: 0 }, { ...good, parts: 1.5 }, { ...good, parts: 999 }]) expect(readRelease(bad)).toBeNull();
  });
  it('never points to another place', () => { for (const file of ['https://evil.com/402-1.0.0.apk', '//evil.com/app/402-1.0.0.apk', '/app/402-1.0.1.apk', '/app/../402-1.0.0.apk', 'javascript:alert(1)']) expect(readRelease({ ...good, file })).toBeNull(); });
});
