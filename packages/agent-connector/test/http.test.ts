// The web endpoint, called by the real MCP client. Pack data is a fixed example; nothing here touches the network.
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAgentEndpoint } from '../src/http.js';
import { readRipLink } from '../../packs/src/handoff.js';

const tier = (from: number, to: number) => ({ from, to });
const pack = { code: 'pokemon_50', category: 'Pokémon', edition: 'Elite', price: 50, buyback: 85, average: 54.8, open: true, odds: { common: 0.8, uncommon: 0.15, rare: 0.04, epic: 0.01 }, stock: { common: 3, uncommon: 2, rare: 1, epic: 1 }, ranges: { common: tier(25, 60), uncommon: tier(60, 110), rare: tier(110, 250), epic: tier(250, 5000) } };
const packs = async (request: Request) => { const { pathname } = new URL(request.url); const data = pathname.endsWith('/list') ? [pack, { ...pack, code: 'onepiece_250', category: 'One Piece', price: 250 }, { ...pack, code: 'pokemon_25', price: 25, open: false }] : [{ name: 'Charizard', grade: 'PSA 10', value: 3500 }]; return Response.json({ data, at: 1_766_400_000_000, stale: false }); };
const endpoint = createAgentEndpoint({ hosts: ['beta.error402.io', 'localhost'], packs });
const ask = (path: string, init: RequestInit = {}, host = 'beta.error402.io') => endpoint(new Request(`https://${host}${path}`, { ...init, headers: { host, ...init.headers as Record<string, string> } }));
const client = new Client({ name: 'http-test', version: '1.0.0' });
const call = (name: string, args: Record<string, unknown> = {}) => client.callTool({ name, arguments: args });
beforeAll(() => client.connect(new StreamableHTTPClientTransport(new URL('https://beta.error402.io/mcp'), { fetch: async (url, init) => { const request = new Request(url, init); request.headers.set('host', 'beta.error402.io'); return (await endpoint(request))!; } })));
afterAll(() => client.close());

describe('agent endpoint', () => {
  it('leaves every other address to the website', async () => { for (const path of ['/', '/mcp2', '/api/packs/list', '/mcp/other']) expect(await ask(path)).toBeNull(); });
  it('says that it is online', async () => { const response = (await ask('/mcp/status'))!; expect(await response.json()).toEqual({ online: true }); expect(response.headers.get('cache-control')).toBe('no-store'); });
  it('refuses other host names and other websites', async () => {
    expect((await ask('/mcp/status', {}, 'evil.example'))!.status).toBe(403); expect((await ask('/mcp', { method: 'POST', body: '{}' }, 'evil.example'))!.status).toBe(403);
    expect((await ask('/mcp', { method: 'POST', body: '{}', headers: { origin: 'https://evil.example' } }))!.status).toBe(403); expect((await ask('/mcp/status', { headers: { origin: 'https://claude.ai' } }))!.status).toBe(200);
  });
  it('refuses an oversized request', async () => { const response = (await ask('/mcp', { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { x: 'a'.repeat(70_000) } }), headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' } }))!; expect(response.status).toBeGreaterThanOrEqual(400); });
  it('offers only tools that read or fill in a link', async () => { const { tools } = await client.listTools(); expect(tools).toHaveLength(10); for (const tool of tools) { expect(tool.annotations, tool.name).toMatchObject({ readOnlyHint: true, destructiveHint: false }); expect(tool.name).not.toMatch(/buy|send|sign|sell|open/); } });
  it('lists open packs with exact odds, by category and price', async () => {
    const all = (await call('list_packs')).structuredContent as { packs: { pack: string; name: string; odds: object }[] }; expect(all.packs.map(p => p.pack)).toEqual(['pokemon_50', 'onepiece_250']); expect(all.packs[0]).toMatchObject({ name: 'Pokémon Elite $50', odds: { epic: { chance: '1%', worthFromUsd: 250 } }, sellBack: "85% of the card's value" });
    const some = (await call('list_packs', { category: 'pokemon', maxPrice: 100 })).structuredContent as { packs: { pack: string }[] }; expect(some.packs.map(p => p.pack)).toEqual(['pokemon_50']);
  });
  it('looks inside a pack', async () => { expect((await call('look_inside_pack', { pack: 'pokemon_50' })).structuredContent).toMatchObject({ rarity: 'epic', chance: '1%', bestCards: [{ name: 'Charizard', valueUsd: 3500 }] }); });
  it('prepares a rip as a link to this site and says that nothing was bought', async () => {
    const made = (await call('prepare_pack_rip', { pack: 'pokemon_50', count: 3, autoSellCommons: true })).structuredContent as { ripUrl: string }; expect(made).toMatchObject({ bought: false, totalUsd: 150, status: 'link-only' });
    const url = new URL(made.ripUrl); expect(url.origin).toBe('https://beta.error402.io'); expect(readRipLink(url.hash).intent).toEqual({ pack: 'pokemon_50', count: 3, autoSell: true });
  });
  it('refuses closed packs, too many packs and extra authority', async () => { for (const args of [{ pack: 'pokemon_25' }, { pack: 'pokemon_50', count: 11 }, { pack: 'pokemon_50', wallet: 'attacker' }]) expect((await call('prepare_pack_rip', args)).isError, JSON.stringify(args)).toBe(true); });
  it('points trade links at this site too', async () => { expect((await call('prepare_spot_swap', { from: 'TSYS', to: 'tUSD', amount: '0.0001' })).structuredContent).toMatchObject({ executionEnabled: false, reviewUrl: expect.stringMatching(/^https:\/\/beta\.error402\.io\/#trade=/) }); });
});
