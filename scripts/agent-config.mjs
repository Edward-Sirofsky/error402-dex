import { fileURLToPath } from 'node:url';

// Print only this connector's configuration; never read existing client settings.
const server = fileURLToPath(new URL('../packages/agent-connector/src/server.ts', import.meta.url));
const args = ['--import', new URL('../node_modules/tsx/dist/loader.mjs', import.meta.url).href, server];
const entry = { type: 'stdio', command: process.execPath, args };
const target = process.argv[2];
if (target === 'codex') {
  console.log('[mcp_servers.error402_testnet]\ncommand = ' + JSON.stringify(entry.command) + '\nargs = ' + JSON.stringify(args));
} else if (target === 'claude') {
  console.log(JSON.stringify({mcpServers:{error402_testnet:entry}}, null, 2));
} else if (target === 'commands') {
  const command = [entry.command, ...args].map(value => '"' + value.replaceAll('"', '\\"') + '"').join(' ');
  console.log('codex mcp add error402_testnet -- ' + command);
  console.log('claude mcp add --scope user --transport stdio error402_testnet -- ' + command);
} else {
  console.error('Usage: node scripts/agent-config.mjs codex|claude|commands');
  process.exitCode = 1;
}
