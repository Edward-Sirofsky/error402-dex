import { afterEach, describe, expect, it } from 'vitest';
import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createPreviewServer } from '../src/server.js';
const servers: ReturnType<typeof createPreviewServer>[] = [];
afterEach(async () => { await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => server.close(() => resolve())))); });
async function call(path: string, method = 'GET', body?: unknown, origin?: string, host = '127.0.0.1:4022', loadShortMarkets?: Parameters<typeof createPreviewServer>[0]) {
  const server = createPreviewServer(loadShortMarkets); servers.push(server);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  return new Promise<{ status: number; data: any }>((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port: (server.address() as AddressInfo).port, path, method, headers: { Host: host, 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}) } }, response => {
      let output = ''; response.on('data', chunk => { output += chunk; });
      response.on('end', () => resolve({ status: response.statusCode!, data: JSON.parse(output) }));
    });
    req.on('error', reject); req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}
describe('local-only billing service', () => {
  it('reports readiness honestly', async () => {
    const response = await call('/api/ai/status');
    expect(response.status).toBe(200);
    expect(response.data).toMatchObject({ mode: 'simulation', executionEnabled: false, providerConnected: false, persistentLedger: false });
  });
  it('runs the shared ledger through the HTTP boundary', async () => {
    const response = await call('/api/ai/preview', 'POST', { network: 'solana-devnet', amount: '100' }, 'http://127.0.0.1:4020');
    expect(response.status).toBe(200); expect(response.data.remainingErr).toBe('8997.980000');
  });
  it('rejects mainnet and malformed amount requests', async () => {
    expect((await call('/api/ai/preview', 'POST', { network: 'solana-mainnet', amount: '100' })).status).toBe(400);
    expect((await call('/api/ai/preview', 'POST', { network: 'solana-devnet', amount: '1e100' })).status).toBe(400);
  });
  it('rejects foreign origins and hostnames', async () => {
    expect((await call('/api/ai/status', 'GET', undefined, 'https://other.invalid')).status).toBe(403);
    expect((await call('/api/ai/status', 'GET', undefined, undefined, 'other.invalid')).status).toBe(403);
  });
  it('does not expose a paid completion endpoint', async () => {
    expect((await call('/v1/chat/completions', 'POST', {})).status).toBe(503);
  });
});

describe('read-only market discovery boundary', () => {
  it('rejects devnet and order submissions before reaching any venue', async () => {
    expect((await call('/api/shorts/markets?network=solana-devnet')).status).toBe(400);
    expect((await call('/api/shorts/markets?network=solana-mainnet', 'POST', {})).status).toBe(405);
  });
  it('fails closed when the venue cannot be read', async () => {
    const result = await call('/api/shorts/markets?network=solana-mainnet', 'GET', undefined, undefined, '127.0.0.1:4022', {loadShortMarkets: async () => { throw new Error('offline'); }});
    expect(result.status).toBe(502); expect(result.data).not.toHaveProperty('markets');
  });
});
