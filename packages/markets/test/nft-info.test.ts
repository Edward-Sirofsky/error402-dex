import { describe, expect, it } from 'vitest';
import { assetsOf, createNftInfo, NFT_API, place, placesOf } from '../src/nft-info.js';

const site = 'https://beta.error402.io', OWNER = '8K6CmU7u8JnQ6qSZcezpTuMXjoRA2W7bvSSERAkgs7HE', MINT = 'DRpbCBMxVnDK7maPM5tGv6MvB3v1sRMC86PZ8okm21hy';
type Call = { url: string; init: RequestInit };
const net = (answer: (url: string) => Response | Error) => { const calls: Call[] = []; return { calls, get: (async (url: string, init: RequestInit = {}) => { calls.push({ url, init }); const a = answer(url); if (a instanceof Error) throw a; return a; }) as typeof fetch }; };
const ask = (query: string, init: RequestInit = {}) => new Request(`${site}${NFT_API}?${query}`, init), about = (u: string) => ask(`u=${encodeURIComponent(u)}`);
const went = (status: number, location: string) => new Response(null, { status, headers: { location } });

describe('details of an NFT from its maker', () => {
  it('only goes to ordinary public websites', () => {
    for (const good of ['https://metadata.ens.domains/mainnet/0x57/1', 'https://api.example-nft.com/a?b=1', 'https://xn--bcher-kva.ch/1']) expect(place(good)?.href, good).toBe(good);
    for (const bad of [null, '', 'x', 'http://a.com/1', 'ftp://a.com', 'file:///etc/passwd', 'https://127.0.0.1/', 'https://[::1]/', 'https://2130706433/', 'https://0x7f.1/', 'https://169.254.169.254/latest/meta-data', 'https://localhost/', 'https://a.localhost/', 'https://printer.local/', 'https://x.internal/', 'https://router.lan/', 'https://a.com:8443/', 'https://me:pw@a.com/', 'https://beta.error402.io/api/live', 'https://error402.io/', 'https://x.error402-testnet.pages.dev/', `https://a.com/${'x'.repeat(1500)}`]) expect(place(bad), String(bad)).toBeNull();
  });
  it('gives back four cleaned fields and nothing else', async () => {
    const n = net(() => Response.json({ name: 'vitalik.eth', description: 'd'.repeat(5000), image: 'https://a.com/1.png', attributes: [{ trait_type: 'Length', value: 7 }, null, { value: 'no name' }], external_url: 'https://evil.example', script: '<script>' })), r = (await createNftInfo({ get: n.get })(about('https://metadata.ens.domains/1')))!, body = await r.json() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(['attributes', 'description', 'image', 'name']); expect(body).toMatchObject({ name: 'vitalik.eth', image: 'https://a.com/1.png', attributes: [{ trait_type: 'Length', value: '7' }] }); expect((body.description as string).length).toBe(2000);
    expect(r.headers.get('content-type')).toContain('application/json'); expect(r.headers.get('x-content-type-options')).toBe('nosniff'); expect(r.headers.get('access-control-allow-origin')).toBeNull(); expect(n.calls[0]!.init.redirect).toBe('manual'); expect(Object.keys(n.calls[0]!.init.headers as object)).toEqual(['accept']);
  });
  it('checks every step of a redirect, and does not follow forever', async () => {
    const ok = net(u => u.includes('a.com') ? went(302, '/two') : new Response()), two = net(u => u.endsWith('/two') ? Response.json({ name: 'x' }) : went(301, 'https://a.com/two')); expect(await (await createNftInfo({ get: two.get })(about('https://a.com/1')))!.json()).toMatchObject({ name: 'x' }); void ok;
    for (const to of ['http://a.com/x', 'https://127.0.0.1/', 'https://localhost/', 'https://beta.error402.io/api/live', 'https://a.com:81/']) { const n = net(() => went(302, to)); expect(await (await createNftInfo({ get: n.get })(about('https://a.com/1')))!.json(), to).toEqual({}); expect(n.calls).toHaveLength(1); }
    const loop = net(() => went(302, 'https://a.com/again')); expect(await (await createNftInfo({ get: loop.get })(about('https://a.com/1')))!.json()).toEqual({}); expect(loop.calls).toHaveLength(3);
  });
  it('gives an empty answer for anything that is not a small, readable record', async () => {
    const big = () => new Response(new ReadableStream({ pull(c) { c.enqueue(new Uint8Array(100_000).fill(32)); } }));
    for (const answer of [() => new Response('<html>'), () => new Response('[1]'), () => new Response('null'), () => new Response('"x"'), () => new Response('{}', { status: 500 }), () => new Response('{"name":"x"}', { headers: { 'content-length': '900000' } }), big, () => new Error('down')]) { const r = (await createNftInfo({ get: net(answer).get })(about('https://a.com/1')))!; expect(r.status).toBe(200); expect(await r.json()).toEqual({}); }
  });
  it('answers questions at its own address only, and only reading ones', async () => { const n = net(() => Response.json({})), info = createNftInfo({ get: n.get }); expect(await info(new Request(`${site}/api/live`))).toBeNull(); expect((await info(ask('u=https://a.com', { method: 'POST' })))!.status).toBe(405); expect((await info(about('http://a.com')))!.status).toBe(400); expect((await info(ask('')))!.status).toBe(400); expect(n.calls).toHaveLength(0); });
});
describe('what a Solana wallet has', () => {
  it('passes on two fixed questions, and nothing the visitor wrote but the addresses', async () => {
    const n = net(() => Response.json({ result: { items: [] } })), info = createNftInfo({ get: n.get, lists: () => 'https://lists.example/' }); const r = (await info(ask(`owner=${OWNER}`)))!; expect(await r.json()).toEqual({ result: { items: [] } }); expect(r.headers.get('cache-control')).toBe('no-store'); expect(r.headers.get('access-control-allow-origin')).toBeNull();
    await info(ask(`owner=${OWNER}&mint=${MINT}&method=sendTransaction`)); expect(n.calls.map(c => [c.url, JSON.parse(c.init.body as string)])).toEqual([['https://lists.example/', assetsOf(OWNER)], ['https://lists.example/', placesOf(OWNER, MINT)]]);
  });
  it('refuses what is not an address, and never says where the list comes from', async () => {
    const n = net(() => new Error('https://lists.example/?key=secret refused')), info = createNftInfo({ get: n.get, lists: () => 'https://lists.example/?key=secret' }); for (const q of ['owner=', 'owner=abc', `owner=${OWNER}"`, `owner=${OWNER}&mint=x`, 'owner=0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045']) expect((await info(ask(q)))!.status, q).toBe(400); expect(n.calls).toHaveLength(0);
    const r = (await info(ask(`owner=${OWNER}`)))!, text = await r.text(); expect(r.status).toBe(502); expect(text).not.toContain('secret'); expect(text).not.toContain('lists.example');
  });
});
