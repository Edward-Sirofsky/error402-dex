// A personal connection address, used by the real MCP client.
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { approvalText } from '../../agent-wallet/src/approval.js';
import { nodeSqlite } from '../../agent-wallet/src/node-sqlite.js';
import { createWallets } from '../../agent-wallet/src/service.js';
import { createStore } from '../../agent-wallet/src/store.js';
import type { Change, WalletView } from '../../agent-wallet/src/types.js';
import { createAgentEndpoint } from '../src/http.js';

const pack = { code: 'pokemon_50', category: 'Pokémon', edition: 'Elite', price: 50, buyback: 85, average: 54.8, open: true, odds: { common: 1, uncommon: 0, rare: 0, epic: 0 }, stock: {}, ranges: Object.fromEntries(['common', 'uncommon', 'rare', 'epic'].map(t => [t, { from: 1, to: 2 }])) };
const packs = async (request: Request) => Response.json({ data: request.url.endsWith('/list') ? [pack] : [{ id: 'p1', name: 'Charizard', grade: 'PSA 10', value: 100, tier: 'epic', front: 'f', back: null, at: '', wallet: '' }], at: 0, stale: false });
const me = privateKeyToAccount(generatePrivateKey()); let clock = Date.now();
const wallets = createWallets({ store: createStore(() => nodeSqlite(), () => clock), packs, prices: async () => ({ USDC: 1, USDT: 1, AVAX: 6, SOL: 120 }), now: () => clock }), endpoint = createAgentEndpoint({ hosts: ['beta.error402.io'], packs, agent: wallets.agent });
let session = '', key = ''; const client = new Client({ name: 'wallet-test', version: '1.0.0' });
const change = async (c: Change) => { const at = ++clock; return await (await wallets.api(new Request('https://beta.error402.io/api/wallet', { method: 'POST', headers: { authorization: `Bearer ${session}` }, body: JSON.stringify({ change: c, owner: me.address, at, signature: await me.signMessage({ message: approvalText('beta.error402.io', me.address, c, at) }) }) })))!.json() as { wallet: WalletView; session: string; connection: string }; };
const call = async (name: string, args: Record<string, unknown>) => { const r = await client.callTool({ name, arguments: args }); return { error: r.isError === true, text: (r.content as { text: string }[])[0]!.text, data: r.structuredContent as Record<string, unknown> }; };
beforeAll(async () => {
  session = (await change({ do: 'open' })).session; key = (await change({ do: 'connect', name: 'Claude' })).connection; await change({ do: 'save-wallet', name: 'Savings', address: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU' }); clock += 60_001;
  await client.connect(new StreamableHTTPClientTransport(new URL(`https://beta.error402.io/mcp/${key}`), { fetch: async (url, init) => { const request = new Request(url, init); request.headers.set('host', 'beta.error402.io'); return (await endpoint(request))!; } }));
});
afterAll(() => client.close());

it('adds the six wallet tools and marks the ones that act', async () => {
  const { tools } = await client.listTools(); expect(tools).toHaveLength(16); expect(tools.find(t => t.name === 'owner_answer')?.annotations).toMatchObject({ readOnlyHint: true });
  for (const name of ['swap_coins', 'buy_pack', 'sell_cards', 'send_to_saved_wallet']) expect(tools.find(t => t.name === name)?.annotations, name).toMatchObject({ readOnlyHint: false, destructiveHint: true, idempotentHint: true });
  expect(client.getInstructions()).toMatch(/practice money only/); expect(client.getInstructions()).not.toMatch(/Nothing is bought\.|You prepare/);
});
it('buys, sells and sends by voice-sized requests', async () => {
  expect((await call('buy_pack', { requestId: 'buy-0001', pack: 'pokemon_50' })).data).toMatchObject({ done: true, paid: '$50', pulled: [{ name: 'Charizard' }] }); expect((await call('sell_cards', { requestId: 'sell-001' })).data).toMatchObject({ received: '$85' });
  expect((await call('send_to_saved_wallet', { requestId: 'send-001', wallet: 'savings', percent: 80 })).data).toMatchObject({ sent: '$68', to: 'Savings' }); expect((await call('my_agent_wallet', {})).data).toMatchObject({ balance: '$9,967', practiceMoney: true });
});
it('swaps coins when told to, and only with one clear amount', async () => {
  expect((await call('swap_coins', { requestId: 'swap-001', from: 'AVAX', to: 'USDT', amount: 10 })).data).toMatchObject({ done: true, paid: '10 AVAX', received: '59.82 USDT' }); expect((await call('my_agent_wallet', {})).data).toMatchObject({ coins: expect.arrayContaining([{ amount: '30 AVAX', worth: '$180' }, { amount: '59.82 USDT', worth: '$59.82' }]) });
  expect((await call('send_to_saved_wallet', { requestId: 'send-sol', wallet: 'Savings', coin: 'SOL', amount: 1 })).data).toMatchObject({ sent: '1 SOL', left: '4 SOL' });
  expect((await call('swap_coins', { requestId: 'swap-002', from: 'AVAX', to: 'USDT' })).text).toMatch(/exactly one of/); expect((await call('swap_coins', { requestId: 'swap-003', from: 'AVAX', to: 'USDT', amount: 1, percent: 5 })).text).toMatch(/exactly one of/); expect((await call('swap_coins', { requestId: 'swap-004', from: 'AVAX', to: 'TSYS', amount: 1 })).error).toBe(true);
});
it('asks the owner above a limit, and brings back the answer', async () => {
  const waiting = (await call('swap_coins', { requestId: 'swap-big', from: 'USDC', to: 'SOL', amountUsd: 900 })); expect(waiting).toMatchObject({ error: false, data: { done: false, waitingForOwner: true, wanted: 'Swap 900 USDC for SOL, worth about $900', approveAt: 'https://beta.error402.io/#agents' } });
  const { asks } = (await change({ do: 'pause' })).wallet; expect(asks).toHaveLength(1); await change({ do: 'resume' }); await change({ do: 'approve', id: asks[0]!.id, text: asks[0]!.text });
  expect((await call('owner_answer', { ask: waiting.data.ask })).data).toMatchObject({ done: true, approvedByOwner: true, paid: '900 USDC', received: '7.4775 SOL' }); expect((await call('owner_answer', { ask: 'q999' })).text).toMatch(/^Refused: There is no such request/);
});
it('explains a refusal and accepts neither addresses nor both kinds of amount', async () => {
  expect((await call('send_to_saved_wallet', { requestId: 'send-005', wallet: '0x233440C6155E0aD350Ebcf33013BC9b52aD37793', amountUsd: 5 })).text).toMatch(/^Refused: There is no saved wallet/);
  expect(await call('send_to_saved_wallet', { requestId: 'send-002', wallet: 'Mallory', amountUsd: 5 })).toMatchObject({ error: true, text: expect.stringMatching(/^Refused: There is no saved wallet/) });
  expect((await call('send_to_saved_wallet', { requestId: 'send-003', wallet: 'Savings', amountUsd: 5, percent: 5 })).text).toMatch(/not both/); expect((await call('send_to_saved_wallet', { requestId: 'send-004', wallet: 'Savings', amountUsd: 5, address: '0x1' })).error).toBe(true);
});
it('gives the public address no wallet, and a wrong or foreign call nothing', async () => {
  const ask = async (path: string, host = 'beta.error402.io', headers = {}) => endpoint(new Request(`https://${host}${path}`, { method: 'POST', body: '{}', headers: { host, ...headers } }));
  expect((await ask(`/mcp/e402_${'a'.repeat(43)}`))!.status).toBe(404); expect((await ask(`/mcp/${key}`, 'evil.example'))!.status).toBe(403); expect((await ask(`/mcp/${key}`, undefined, { origin: 'https://evil.example' }))!.status).toBe(403);
  const list = await (await endpoint(new Request('https://beta.error402.io/mcp', { method: 'POST', headers: { host: 'beta.error402.io', 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' })))!.text(); expect(list).toContain('list_packs'); expect(list).not.toContain('buy_pack');
});
