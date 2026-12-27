import { expect, it, vi } from 'vitest';
vi.hoisted(() => { (globalThis as { __DEV__?: boolean }).__DEV__ = false; });
import { APP_ID, appLinks, giftInApp } from '../../../packages/pair/src/app-link';
import config from '../app.config';
import { readCode } from '../src/net/request';
import { SITES } from '../src/net/site';
const id = 'AbCdEf12_-9Z', site = 'https://beta.error402.io';
it('the app asks Android for exactly the gift links the website hands over', () => {
  expect(config.android!.package).toBe(APP_ID); expect(appLinks()[0]!.target.package_name).toBe(APP_ID); expect(giftInApp(id, site)).toContain(`package=${APP_ID};`);
  expect(config.android!.intentFilters).toEqual([expect.objectContaining({ action: 'VIEW', autoVerify: true, data: [{ scheme: 'https', host: 'beta.error402.io', pathPrefix: '/gift/' }] })]);
});
it('a gift link leads to that gift, and nothing else does', () => {
  expect(readCode(`${site}/gift/${id}`, SITES)).toEqual({ kind: 'site', path: `/gift/${id}` });
  for (const bad of [`https://evil.example/gift/${id}`, `${site}/gift/`, `${site}/gift/../agents`, `${site}.evil.example/gift/${id}`]) expect(readCode(bad, SITES).kind).not.toBe('site');
});
