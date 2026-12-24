import { describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { fileURLToPath } from 'node:url';
describe('real MCP stdio connection', () => {
  it('discovers and calls tools, rejects extra authority, and offers no send tool', async () => {
    const transport = new StdioClientTransport({command:process.execPath,args:['--import',new URL('../../../node_modules/tsx/dist/loader.mjs',import.meta.url).href,fileURLToPath(new URL('../src/server.ts',import.meta.url))],stderr:'pipe'});
    const client = new Client({name:'error402-integration-test',version:'1.0.0'});
    try {
      await client.connect(transport);
      const listed = await client.listTools();
      expect(listed.tools.map(tool=>tool.name).sort()).toEqual(['find_coin','get_dex_capabilities','list_packs','list_spot_markets','look_inside_pack','prepare_pack_rip','prepare_spot_swap','prepare_swap','quote_spot_swap','quote_swap']);
      const prepared = await client.callTool({name:'prepare_spot_swap',arguments:{from:'TSYS',to:'tUSD',amount:'0.0001'}});
      expect(prepared.isError).not.toBe(true);
      expect(prepared.structuredContent).toMatchObject({status:'unsigned-unquoted-draft',executionEnabled:false,intent:{chainId:57057,slippageBps:50}});
      expect(prepared.structuredContent).toMatchObject({reviewUrl:expect.stringMatching(/^https:\/\/beta\.error402\.io\/#trade=/)});
      const rejected = await client.callTool({name:'prepare_spot_swap',arguments:{from:'TSYS',to:'tUSD',amount:'1',recipient:'attacker'}});
      expect(rejected.isError).toBe(true);
      const capabilities = await client.callTool({name:'get_dex_capabilities',arguments:{}});
      expect(capabilities.structuredContent).toMatchObject({signingEnabled:false,autonomousExecution:false});
    } finally { await client.close(); await transport.close(); }
  },20_000);
});
