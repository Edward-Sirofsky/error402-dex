import { afterEach, expect, it, vi } from 'vitest';
import worker, { tooMany } from '../hosting/worker';

const env = { ASSETS: { fetch: async () => new Response('page') } }, context = { waitUntil: () => {} };
const ask = (path: string, init: RequestInit = {}, host = 'beta.error402.io') => worker.fetch(new Request(`https://${host}${path}`, { ...init, headers: { host, ...init.headers } }), env, context);
afterEach(() => vi.unstubAllGlobals());

it('answers for the agent endpoint and leaves pages to the static site', async () => {
  expect(await (await ask('/mcp/status')).json()).toEqual({ online: true });
  expect(await (await ask('/')).text()).toBe('page');
  expect((await ask('/mcp/other')).status).toBe(404);
});
it('refuses other host names, other websites and anything but reading pack data', async () => {
  expect((await ask('/mcp/status', {}, 'evil.example')).status).toBe(403);
  expect((await ask('/mcp/status', { headers: { origin: 'https://evil.example' } })).status).toBe(403);
  expect((await ask('/api/packs/list', { method: 'POST' })).status).toBe(405);
});
it('slows one busy visitor down without touching the others', () => {
  const now = 1_000_000; for (let i = 0; i < 90; i++) expect(tooMany('a', now)).toBe(false);
  expect(tooMany('a', now)).toBe(true); expect(tooMany('b', now)).toBe(false); expect(tooMany('a', now + 61_000)).toBe(false);
});
