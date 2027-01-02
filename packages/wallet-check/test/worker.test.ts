import { afterEach, expect, it, vi } from 'vitest';
import worker, { makesTooMany, tooMany, visitorOf } from '../hosting/worker';
import routes from '../public/_routes.json?raw';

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
it('shows the normal page at /app, with words about the wallet in its head', async () => {
  const home = '<title>x</title><link rel="canonical" href="https://beta.error402.io/"><meta property="og:title" content="x">';
  const answer = await worker.fetch(new Request('https://beta.error402.io/app'), { ASSETS: { fetch: async (r: Request) => new Response(new URL(r.url).pathname === '/' ? home : 'no') } }, context), text = await answer.text();
  expect(text).toContain('<title>402, your agentic wallet | error402</title>'); expect(text).toContain('href="https://beta.error402.io/app"');
  expect(JSON.parse(routes).include).toContain('/app');
});
it('sends the app as one file, and never half of it', async () => {
  const bytes = new Uint8Array(1_500_000).map((_, i) => i % 251), release = { version: '1.0.0', build: 1, file: '/app/402-1.0.0.apk', bytes: bytes.length, sha256: 'ab'.repeat(32), parts: 2 }, work: Promise<unknown>[] = [];
  const stored: Record<string, BodyInit> = { '/app/android.json': JSON.stringify(release), '/app/402-1.0.0.apk.1': bytes.slice(0, 900_000), '/app/402-1.0.0.apk.2': bytes.slice(900_000) };
  // Like Cloudflare Pages, a file that is not there is answered with the normal page.
  const get = (path: string, method = 'GET') => worker.fetch(new Request(`https://beta.error402.io${path}`, { method }), { ASSETS: { fetch: async (r: Request) => { const found = stored[new URL(r.url).pathname]; return found ? new Response(found) : new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } }); } } }, { waitUntil: w => { work.push(w); } });
  const answer = await get(release.file); expect(answer.headers.get('content-type')).toBe('application/vnd.android.package-archive'); expect(answer.headers.get('content-length')).toBe('1500000'); expect(answer.headers.get('content-disposition')).toContain('402-1.0.0.apk');
  expect(new Uint8Array(await answer.arrayBuffer())).toEqual(bytes); expect((await get(release.file, 'HEAD')).headers.get('content-length')).toBe('1500000');
  expect((await get('/app/402-1.0.1.apk')).status).toBe(404); expect((await get(release.file, 'POST')).status).toBe(405);
  delete stored['/app/402-1.0.0.apk.2']; await expect((await get(release.file)).arrayBuffer()).rejects.toThrow(); delete stored['/app/402-1.0.0.apk.1']; expect((await get(release.file)).status).toBe(404); await Promise.all(work);
});
it('slows one busy visitor down without touching the others', () => {
  const now = 1_000_000; for (let i = 0; i < 90; i++) expect(tooMany('a', now)).toBe(false);
  expect(tooMany('a', now)).toBe(true); expect(tooMany('b', now)).toBe(false); expect(tooMany('a', now + 61_000)).toBe(false);
});
it('says that private battles are off without a database, and only at its own address', async () => {
  const off = await ask('/api/battles?id=Abcdefgh1234_-xy'); expect(off.status).toBe(503); expect((await off.json()).error).toMatch(/You can battle bots/);
  expect((await ask('/api/battles', {}, 'evil.example')).status).toBe(404);
  const rooms = await ask('/api/rumble?id=Abcdefgh1234'); expect(rooms.status).toBe(503); expect((await rooms.json()).error).toMatch(/Rooms are not switched on/); expect((await ask('/api/rumble', {}, 'evil.example')).status).toBe(404);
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
  expect(await say({})).toContain('"swapsOpen":false'); expect(await say({ LIVE_SWAPS: 'avalanche', AVALANCHE_FEE: '0x233440C6155E0aD350Ebcf33013BC9b52aD37793:10:30' })).toMatch(/"swapsOpen":true,"error402Fee":\{"betweenStablecoins":"no fee, sponsored by error402","topCoins":"0\.1%","otherCoins":"0\.3%"\}/);
});
it('tells Android which app may open gift links, without a detour', async () => {
  const answer = await ask('/.well-known/assetlinks.json'); expect(answer.status).toBe(200); expect(answer.headers.get('content-type')).toContain('application/json'); expect(await answer.json()).toEqual([expect.objectContaining({ target: expect.objectContaining({ package_name: 'io.error402.wallet' }) })]); expect(JSON.parse(routes).include).toContain('/.well-known/assetlinks.json');
});
it('counts one person with a whole block of addresses as one', () => {
  const who = (ip: string) => visitorOf(new Request('https://beta.error402.io/', { headers: { 'cf-connecting-ip': ip } })); expect(who('203.0.113.9')).toBe('203.0.113.9');
  expect(who('2001:db8:1:2::1')).toBe('2001:db8:1:2'); expect(who('2001:0db8:0001:0002:ffff:1:2:3')).toBe('2001:db8:1:2'); expect(who('2001:db8::5')).toBe('2001:db8:0:0'); expect(who('2001:db8:1:3::1')).not.toBe(who('2001:db8:1:2::1')); expect(visitorOf(new Request('https://beta.error402.io/'))).toBe('unknown');
});
it('lets nobody fill the database with rooms, battles or gifts, and never slows down the guests', async () => {
  const post = (body: unknown) => new Request('https://beta.error402.io/api/rumble', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }), make = (at: number, who = 'm1') => makesTooMany(post({ do: 'make', pack: 'x' }), who, 'room', at);
  for (let i = 0; i < 20; i++) expect(await make(5_000_000)).toBe(false); expect(await make(5_000_000)).toBe(true); expect(await make(5_000_000, 'm2')).toBe(false); expect(await make(5_070_000)).toBe(false); expect(await makesTooMany(post('{"do":"m\\u0061ke"}'), 'm3', 'room', 1)).toBe(false);
  // Slowly, one every ten seconds: an hour holds no more than sixty.
  let made = 0; for (let i = 0; i < 300; i++) if (!await make(20_000_000 + i * 10_000, 'm4')) made++; expect(made).toBeLessThanOrEqual(60);
  for (let i = 0; i < 300; i++) expect(await makesTooMany(post({ do: 'join', id: 'x' }), 'm1', 'room', 5_000_000)).toBe(false); expect(await makesTooMany(post('not json'), 'm1', 'room')).toBe(false); expect(await makesTooMany(new Request('https://beta.error402.io/api/rumble'), 'm1', 'room')).toBe(false);
  const hidden = '{"do":"m\\u0061ke"}'; for (let i = 0; i < 19; i++) await makesTooMany(post(hidden), 'm3', 'room', 1); expect(await makesTooMany(post(hidden), 'm3', 'room', 1)).toBe(true);
});
