import { describe, expect, it } from 'vitest';
import { APP_ID, appLinks, giftInApp, LINKS_FILE, waitingGift } from '../src/app-link.js';
const id = 'AbCdEf12_-9Z', site = 'https://beta.error402.io';
describe('gift links and the app', () => {
  it('tells Android which app may open them', () => {
    const [entry] = appLinks(); expect(LINKS_FILE).toBe('/.well-known/assetlinks.json'); expect(entry!.relation).toEqual(['delegate_permission/common.handle_all_urls']);
    expect(entry!.target.package_name).toBe(APP_ID); expect(entry!.target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  });
  it('the button opens exactly this app, or the download page that still knows the gift', () => {
    const link = giftInApp(id, site); expect(link).toMatch(new RegExp(`^intent://beta\\.error402\\.io/gift/${id}#Intent;scheme=https;package=${APP_ID.replaceAll('.', '\\.')};`)); expect(link.endsWith(';end')).toBe(true);
    const back = new URL(decodeURIComponent(/browser_fallback_url=([^;]+);/.exec(link)![1]!)); expect(back.origin + back.pathname).toBe(`${site}/app`); expect(waitingGift(back.search)).toBe(id);
  });
  it('only believes real gift numbers', () => { for (const bad of ['', '?gift=', '?gift=short', `?gift=${id};S.x=1`, `?gift=../${id}`, '?gift=javascript:alert(1)']) expect(waitingGift(bad)).toBeNull(); });
});
