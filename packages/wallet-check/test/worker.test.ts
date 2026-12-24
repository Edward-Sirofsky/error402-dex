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
it('refuses anything larger than a shared picture before reading it', async () => { for (const path of ['/api/rips', '/api/battles', '/api/till/order']) expect((await ask(path, { method: 'POST', body: 'x', headers: { 'content-length': '800000' } })).status).toBe(413); });
it('slows one busy visitor down without touching the others', () => {
  const now = 1_000_000; for (let i = 0; i < 90; i++) expect(tooMany('a', now)).toBe(false);
  expect(tooMany('a', now)).toBe(true); expect(tooMany('b', now)).toBe(false); expect(tooMany('a', now + 61_000)).toBe(false);
});
it('says that private battles are off without a database, and only at its own address', async () => {
  const off = await ask('/api/battles?id=Abcdefgh1234_-xy'); expect(off.status).toBe(503); expect((await off.json()).error).toMatch(/You can battle bots/);
  expect((await ask('/api/battles', {}, 'evil.example')).status).toBe(404);
});
it('passes coin prices on, and nothing else', async () => {
  vi.stubGlobal('fetch', async (url: string) => url.includes('coinbase') ? Response.json({ data: { rates: { AVAX: '0.2', SOL: '0.01' } } }) : Promise.reject(new Error('down')));
  const answer = await ask('/api/coins'); expect(answer.status).toBe(200); expect((await answer.json()).prices).toMatchObject({ AVAX: 5, SOL: 100 }); expect((await ask('/api/coins', { method: 'POST' })).status).toBe(405);
});
it('answers a gift link and a shared pull with the normal page', async () => {
  for (const path of ['/gift/Abcdefgh1234', '/rip/Abcdefgh1234', '/gift/broken']) { const answer = await ask(path); expect(answer.status).toBe(200); expect(await answer.text()).toBe('page'); expect(answer.headers.get('cache-control')).toBe('no-cache'); }
  const off = await ask('/api/gifts?id=Abcdefgh1234'); expect(off.status).toBe(503); expect((await ask('/api/rips', {}, 'evil.example')).status).toBe(404);
});
it('has no sponsors without a database, and only answers at its own address', async () => { const off = await ask('/api/sponsors'); expect(off.status).toBe(200); expect(await off.json()).toEqual({ on: false, top: 0, other: 0, receiver: null, sponsors: [] }); expect((await ask('/api/sponsors', {}, 'evil.example')).status).toBe(404); expect((await ask('/api/sponsors', { method: 'POST', body: 'x', headers: { 'content-length': '800000' } })).status).toBe(413); });
it('tells agents what is switched on right now, with our fee', async () => {
  const say = async (settings: object) => { const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_dex_capabilities', arguments: {} } }); return (await worker.fetch(new Request('https://beta.error402.io/mcp', { method: 'POST', body, headers: { host: 'beta.error402.io', 'content-type': 'application/json', accept: 'application/json, text/event-stream' } }), { ...env, ...settings }, context)).text(); };
  expect(await say({})).toContain('"swapsOpen":false'); expect(await say({ LIVE_SWAPS: 'avalanche', AVALANCHE_FEE: '0x233440C6155E0aD350Ebcf33013BC9b52aD37793:10:30' })).toMatch(/"swapsOpen":true,"error402Fee":\{"betweenStablecoins":"free, sponsored by error402","topCoins":"0\.1%","otherCoins":"0\.3%"\}/);
});
