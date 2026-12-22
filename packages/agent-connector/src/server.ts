import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { pathToFileURL } from 'node:url';
import { createAgentServer } from './agent.js';

export { createAgentServer };
// The local version, started by the agent app itself. The website serves the same tools over HTTP, see http.ts.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // stdout belongs exclusively to MCP. This process exposes no HTTP port and loads no credentials.
  const handle = serveStdio(() => createAgentServer(), { onerror: () => console.error('error402 MCP transport error; no signing capability is present.') });
  process.once('SIGINT', () => void handle.close());
  process.once('SIGTERM', () => void handle.close());
}
