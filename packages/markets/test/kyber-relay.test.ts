import { describe, expect, it } from 'vitest';
import { CLIENT_HEADER, KYBER_API } from '../src/kyber.js';
import { createRelay, RELAY_API, viaRelay, withKey } from '../src/kyber-relay.js';
import { isBarred, liveApi, parseLive, placeOf, readLive } from '../src/live.js';

const KEY = 'partner-key-0001', ours = '0x233440C6155E0aD350Ebcf33013BC9b52aD37793', set = { KYBERSWAP_KEY: KEY, AVALANCHE_FEE: `${ours}:20` }, site = 'https://beta.error402.io';
type Call = { url: string; headers: Headers; body?: unknown };
const net = (answer: (url: string) => Response | Error = () => Response.json({ ok: true })) => { const calls: Call[] = []; return { calls, get: (async (url: string, init?: RequestInit) => { calls.push({ url, headers: new Headers(init?.headers), body: init?.body }); const a = answer(url); if (a instanceof Error) throw a; return a; }) as typeof fetch }; };
const ask = (path: string, init: RequestInit = {}) => new Request(`${site}${RELAY_API}${path}`, init);
describe('KyberSwap with a partner key', () => {
  it('sends the key and no client name, and only to KyberSwap', async () => {
    const n = net(), get = withKey(() => set, n.get); await get(`${KYBER_API}/routes?a=1`, { headers: { [CLIENT_HEADER]: 'error402' } }); await get('https://example.com/x');
    expect(n.calls[0]!.url).toBe('https://api.kyberswap.com/swap/avalanche/api/v1/routes?a=1'); expect(n.calls[0]!.headers.get('x-api-key')).toBe(KEY); expect(n.calls[0]!.headers.has(CLIENT_HEADER)).toBe(false); expect(n.calls[1]!.headers.has('x-api-key')).toBe(false);
  });
  it('changes nothing without a key', async () => { const n = net(); await withKey(() => ({ KYBERSWAP_KEY: ' ' }), n.get)(`${KYBER_API}/routes`, { headers: { [CLIENT_HEADER]: 'error402' } }); expect(n.calls[0]!.url).toBe(`${KYBER_API}/routes`); expect(n.calls[0]!.headers.get(CLIENT_HEADER)).toBe('error402'); });
  it('tells pages that there is a key, and never the key', () => { const said = JSON.stringify(readLive(set)); expect(said).toContain('"relay":true'); expect(said).not.toContain(KEY); expect(parseLive(JSON.parse(said)).relay).toBe(true); expect(parseLive({ relay: 'yes' }).relay).toBe(false); expect(readLive({}).relay).toBe(false); });
  it('passes on the two questions of a swap, and only what belongs to them', async () => {
    const n = net(), relay = createRelay({ settings: () => set, get: n.get }); const a = await relay(ask(`/routes?tokenIn=0x1&feeReceiver=${ours.toLowerCase()}&extra=1`)); expect(a!.status).toBe(200); expect(n.calls[0]!.url).toContain('tokenIn=0x1'); expect(n.calls[0]!.url).not.toContain('extra');
    expect((await relay(ask('/route/build', { method: 'POST', body: '{"a":1}' })))!.status).toBe(200); expect(n.calls[1]).toMatchObject({ url: 'https://api.kyberswap.com/swap/avalanche/api/v1/route/build', body: '{"a":1}' }); expect(await relay(new Request(`${site}/else`))).toBeNull();
  });
  it('does not lend the key to others', async () => {
    const n = net(), relay = createRelay({ settings: () => set, get: n.get }), status = async (r: Request) => (await relay(r))!.status;
    expect(await status(ask('/routes?feeReceiver=0x5947BB275c521040051D82396192181b413227A3'))).toBe(403); expect(await status(ask('/routes', { headers: { origin: 'https://evil.example' } }))).toBe(403); expect(await status(ask('/routes', { headers: { 'sec-fetch-site': 'cross-site' } }))).toBe(403);
    expect(await status(ask('/other'))).toBe(404); expect(await status(ask('/routes', { method: 'POST', body: 'x' }))).toBe(405); expect(await status(ask('/route/build', { method: 'POST', body: 'x'.repeat(200_001) }))).toBe(413); expect((await createRelay({ settings: () => ({}), get: n.get })(ask('/routes')))!.status).toBe(503); expect(n.calls).toHaveLength(0);
  });
  it('hides a refused key behind an ordinary failure', async () => { const r = (await createRelay({ settings: () => set, get: net(() => Response.json({ message: `invalid api key ${KEY}` }, { status: 401 })).get })(ask('/routes')))!; expect(r.status).toBe(503); const said = await r.text(); expect(said).not.toContain(KEY); expect(said).toContain('401 application/json'); });
  it('takes the public address when the gate sends a block page, and tries the gate again later', async () => {
    let time = 1, shut = true; const page = () => new Response('<html>blocked</html>', { status: 403, headers: { 'content-type': 'text/html' } }), n = net(url => url.startsWith('https://api.') && shut ? page() : Response.json({ ok: 1 })), get = withKey(() => set, n.get, () => time), ask1 = () => get(`${KYBER_API}/routes?a=1`, { headers: { [CLIENT_HEADER]: 'error402' } });
    expect(await (await ask1()).json()).toEqual({ ok: 1 }); expect(n.calls.map(c => new URL(c.url).host)).toEqual(['api.kyberswap.com', 'aggregator-api.kyberswap.com']); expect(n.calls[1]!.headers.has('x-api-key')).toBe(false); expect(n.calls[1]!.headers.get(CLIENT_HEADER)).toBe('error402');
    await ask1(); expect(n.calls).toHaveLength(3); shut = false; time += 300_001; await ask1(); expect(n.calls).toHaveLength(4); expect(n.calls[3]!.url).toContain('https://api.kyberswap.com/');
  });
  it('does not knock again and again while the gate is shut', async () => {
    let time = 1; const n = net(() => new Response('no', { status: 403 })), relay = createRelay({ settings: () => set, get: n.get, now: () => time });
    for (let i = 0; i < 3; i++) { const r = (await relay(ask('/routes?a=1')))!; expect(r.status).toBe(503); expect(await r.text()).toContain('403 text/plain'); } expect(n.calls).toHaveLength(1); time += 300_001; await relay(ask('/routes?a=1')); expect(n.calls).toHaveLength(2);
    const m = net(url => url.startsWith(RELAY_API) ? Response.json({}, { status: 503 }) : Response.json({ ok: 1 })); let clock = 1; const page = viaRelay(() => true, m.get, () => clock); await page(`${KYBER_API}/routes`); await page(`${KYBER_API}/routes`); expect(m.calls.filter(c => c.url.startsWith(RELAY_API))).toHaveLength(1); clock += 300_001; await page(`${KYBER_API}/routes`); expect(m.calls.filter(c => c.url.startsWith(RELAY_API))).toHaveLength(2);
  });
  it('takes the public road when our server cannot help', async () => {
    for (const bad of [new Error('off'), new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } }), Response.json({}, { status: 502 }), Response.json({}, { status: 429 })]) { const n = net(url => url.startsWith(RELAY_API) ? bad : Response.json({ ok: 1 })); await viaRelay(() => true, n.get)(`${KYBER_API}/routes?a=1`, { headers: { [CLIENT_HEADER]: 'error402' } }); expect(n.calls.map(c => c.url)).toEqual([`${RELAY_API}/routes?a=1`, `${KYBER_API}/routes?a=1`]); expect(n.calls[0]!.headers.has(CLIENT_HEADER)).toBe(false); }
    const good = net(); await viaRelay(() => true, good.get)(`${KYBER_API}/routes`); expect(good.calls).toHaveLength(1); const off = net(); await viaRelay(() => false, off.get)(`${KYBER_API}/routes`); expect(off.calls[0]!.url).toBe(`${KYBER_API}/routes`);
  });
  it('stays closed where KyberSwap does not want to be used, and open everywhere else', async () => {
    const from = (path: string, country: string, regionCode?: string) => Object.assign(new Request(site + path, { headers: { 'cf-ipcountry': country } }), regionCode ? { cf: { regionCode } } : {}), all = { ...set, LIVE_SWAPS: 'solana,avalanche' };
    const n = net(), relay = createRelay({ settings: () => all, get: n.get }), live = liveApi(() => all), said = async (country: string, region?: string) => parseLive(await (await live(from('/api/live', country, region)))!.json());
    for (const [country, region] of [['IR'], ['KP'], ['MM'], ['CU'], ['VE'], ['BY'], ['RU'], ['VN'], ['VG'], ['vn'], ['UA', '43'], ['UA', '40'], ['UA', '14'], ['UA', '09'], ['UA', '65'], ['UA', '23'], ['UA', 'UA-43']] as [string, string?][]) {
      expect((await relay(from(`${RELAY_API}/routes?a=1`, country, region)))!.status).toBe(451); expect(await said(country, region)).toMatchObject({ swaps: { solana: true, avalanche: false }, barred: true });
    }
    expect(n.calls).toHaveLength(0);
    for (const [country, region] of [['TH'], ['US'], ['UA'], ['UA', '30'], ['GB', '43'], ['XX']] as [string, string?][]) expect(await said(country, region)).toMatchObject({ swaps: { solana: true, avalanche: true }, barred: false });
    expect(isBarred(placeOf(new Request(site)))).toBe(false); expect(parseLive(await (await liveApi(() => ({ LIVE_SWAPS: 'solana' }))(from('/api/live', 'IR')))!.json()).barred).toBe(false);
  });
});
