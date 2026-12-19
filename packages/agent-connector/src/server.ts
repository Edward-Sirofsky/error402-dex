import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { capabilities, markets, prepare, quoteSwap, AgentReadError } from './tools.js';
import { parseAgentIntent } from '../../dex/src/agent-intent.js';

export function createAgentServer() {
  const server = new McpServer({ name: 'error402-testnet', version: '0.1.0' }, { instructions: 'Testnet spot-market reads and unsigned drafts only. Never request keys or claim a trade executed. Use quote_spot_swap for fresh data. prepare_spot_swap returns an unquoted intent; the person must review it on error402 and approve the wallet transaction. Solana, automatic signing and shorting are not supported.' });
  const noArgs = z.strictObject({});
  const swap = z.strictObject({ from: z.enum(['TSYS', 'ZKSYS', 'tUSD']), to: z.enum(['TSYS', 'ZKSYS', 'tUSD']), amount: z.string().max(80) });
  const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  const result = (value: object) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }], structuredContent: value as Record<string, unknown> });
  server.registerTool('get_dex_capabilities', { description: 'Report supported networks and the absence of signing or autonomous execution.', inputSchema: noArgs, annotations }, async () => result(capabilities()));
  server.registerTool('list_spot_markets', { description: 'List the configured zkSYS testnet pools. Does not verify current liquidity.', inputSchema: noArgs, annotations }, async () => result(markets()));
  server.registerTool('quote_spot_swap', { description: 'Read an indicative zkSYS testnet spot quote. Rejects stale blocks, wrong chains and excessive price difference. No wallet access.', inputSchema: swap, annotations: { ...annotations, openWorldHint: true } }, async input => {
    try { return result(await quoteSwap(parseAgentIntent({ version: 1, chainId: 57057, kind: 'spot-swap', ...input, slippageBps: 50 }))); }
    catch (error) { return { isError: true, content: [{ type: 'text' as const, text: error instanceof AgentReadError ? error.message : 'Quote unavailable or input invalid. Check the amount and testnet RPC. Nothing was sent.' }] }; }
  });
  server.registerTool('prepare_spot_swap', { description: 'Create an unsigned, unquoted spot-trade draft and a clickable reviewUrl that opens it in error402. Return the link to the person; they review a fresh quote and approve with their wallet. Does not sign, submit, reserve funds or authorize trading.', inputSchema: swap, annotations }, async input => {
    try { return result(prepare(input)); }
    catch { return { isError: true, content: [{ type: 'text' as const, text: 'Invalid trade intent. Use different supported assets and a positive decimal amount within token precision.' }] }; }
  });
  return server;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // stdout belongs exclusively to MCP. This process exposes no HTTP port and loads no credentials.
  const handle = serveStdio(createAgentServer, { onerror: () => console.error('error402 MCP transport error; no signing capability is present.') });
  process.once('SIGINT', () => void handle.close());
  process.once('SIGTERM', () => void handle.close());
}
