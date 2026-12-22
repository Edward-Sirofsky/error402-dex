import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { runBillingPreview } from './preview.js';
import { makeShortMarketReader, type ShortSnapshot } from './shortMarkets.js';

function send(response: ServerResponse, status: number, payload: unknown) {
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(payload));
}
async function body(request: IncomingMessage): Promise<unknown> {
  const parts: Buffer[] = []; let size = 0;
  for await (const part of request) {
    const bytes = Buffer.from(part); size += bytes.length;
    if (size > 4096) throw new Error('Request too large');
    parts.push(bytes);
  }
  return JSON.parse(Buffer.concat(parts).toString('utf8'));
}
const localHosts = new Set(['127.0.0.1:4022', 'localhost:4022', '127.0.0.1:4020', 'localhost:4020']);
const localOrigins = new Set(['http://127.0.0.1:4020', 'http://localhost:4020']);
export function createPreviewServer(options: { loadShortMarkets?: () => Promise<ShortSnapshot> } = {}) { const loadShortMarkets = options.loadShortMarkets ?? makeShortMarketReader();
  return createServer(async (request, response) => {
    // Loopback binding plus Host/Origin checks. No CORS, no signing, no paid requests.
    if (!localHosts.has(request.headers.host ?? '') || (request.headers.origin && !localOrigins.has(request.headers.origin))) {
      send(response, 403, { error: 'Local preview requests only' }); return;
    }
    let url: URL;
    try { url = new URL(request.url ?? '/', 'http://127.0.0.1:4022'); } catch { send(response, 400, { error: 'Invalid URL' }); return; }
    if (url.pathname === '/api/shorts/markets') {
      if (request.method !== 'GET') { send(response, 405, { error: 'Public discovery is read-only' }); return; }
      if (url.searchParams.get('network') !== 'solana-mainnet') { send(response, 400, { error: 'Public market discovery requires Solana mainnet. No assets are bridged.' }); return; }
      try { send(response, 200, await loadShortMarkets()); }
      catch { send(response, 502, { error: 'Public venue data unavailable. No trading route assumed.' }); }
      return;
    }
    if (request.method === 'GET' && url.pathname === '/api/ai/status') {
      send(response, 200, { mode: 'simulation', executionEnabled: false, providerConnected: false, persistentLedger: false,
        networks: ['solana-devnet', 'solana-mainnet'], fundingMode: 'manual-provider-credits', blockers: ['Token and pool configuration', 'Verified deposits and wallet authentication', 'Persistent ledger', 'Funded provider account'] }); return;
    }
    if (request.method === 'POST' && url.pathname === '/api/ai/preview') {
      if (!request.headers['content-type']?.startsWith('application/json')) { send(response, 415, { error: 'JSON required' }); return; }
      try {
        const input = await body(request);
        if (!input || typeof input !== 'object') throw new Error('Invalid request');
        const { network, amount } = input as Record<string, unknown>;
        send(response, 200, runBillingPreview(network, amount));
      } catch { send(response, 400, { error: 'Use Solana devnet and an amount from 1 to 1,000 USDC with at most six decimal places.' }); }
      return;
    }
    if (url.pathname === '/v1/chat/completions' || url.pathname.startsWith('/api/ai/')) {
      send(response, 503, { error: 'Live payments and AI requests are not enabled.' }); return;
    }
    send(response, 404, { error: 'Not found' });
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const server = createPreviewServer();
  server.listen(4022, '127.0.0.1', () => console.log('error402 billing preview: http://127.0.0.1:4022 — simulation only'));
}

