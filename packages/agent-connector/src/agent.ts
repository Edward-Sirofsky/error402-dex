// The error402 agent tools. Every tool reads public data or fills in a link. None can sign, buy, sell or move anything:
// the person opens the link, checks it and approves in their own wallet.
import { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { parseAgentIntent } from '../../dex/src/agent-intent.js';
import { MAX_PACKS } from '../../packs/src/handoff.js';
import { TIERS } from '../../packs/src/types.js';
import { listPacks, lookInside, PackReadError, preparePackRip, type PacksData } from './pack-tools.js';
import { addWalletTools, WALLET_INSTRUCTIONS } from './wallet-tools.js';
import type { AgentWallet } from '../../agent-wallet/src/service.js';
import { AgentReadError, capabilities, markets, prepare, quoteSwap, reviewBase } from './tools.js';

const INSTRUCTIONS = `error402 is a testnet exchange with a Packs page for graded card packs.
Trading: quote_spot_swap gives a fresh price, prepare_spot_swap returns a review link. zkSYS testnet only.
Packs: list_packs shows prices and odds, look_inside_pack shows the best cards still in a pack, prepare_pack_rip returns a link that opens the Packs page filled in. Packs are demo openings for now: nothing is bought.
You prepare, the person approves. Always give them the link and say what it will do. Never ask for keys or seed phrases, and never say that a trade or a purchase happened.
Card packs are a game of chance. State the odds plainly, do not predict a result and do not encourage anyone to spend more.`;

/** `site`: where review links point. `packs`: the pack data service, shared with the website so both use one cache.
 *  `wallet`: only for a personal connection address. Adds the tools that act with practice money. */
export function createAgentServer({ site = reviewBase(), packs, wallet }: { site?: string; packs?: PacksData; wallet?: AgentWallet } = {}) {
  const server = new McpServer({ name: 'error402', version: '0.3.0' }, { instructions: wallet ? `${INSTRUCTIONS.split('\n').slice(0, 2).join('\n')}\n${WALLET_INSTRUCTIONS}` : INSTRUCTIONS });
  if (wallet) addWalletTools(server, wallet);
  const noArgs = z.strictObject({}), read = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }, live = { ...read, openWorldHint: true };
  const swap = z.strictObject({ from: z.enum(['TSYS', 'ZKSYS', 'tUSD']), to: z.enum(['TSYS', 'ZKSYS', 'tUSD']), amount: z.string().max(80).describe('Decimal amount of the asset you pay with, for example "0.0001"') });
  const result = (value: object) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }], structuredContent: value as Record<string, unknown> });
  const failed = (text: string) => ({ isError: true, content: [{ type: 'text' as const, text }] });
  const packAnswer = async (work: () => Promise<object>) => { try { return result(await work()); } catch (error) { return failed(error instanceof PackReadError ? error.message : 'The pack data did not load. Try again in a moment. Nothing was bought.'); } };

  server.registerTool('get_dex_capabilities', { title: 'What error402 can do', description: 'Report supported networks, the Packs demo and the absence of signing or autonomous execution.', inputSchema: noArgs, annotations: read }, async () => result(capabilities(site)));
  server.registerTool('list_spot_markets', { title: 'List markets', description: 'List the configured zkSYS testnet pools. Does not verify current liquidity.', inputSchema: noArgs, annotations: read }, async () => result(markets()));
  server.registerTool('quote_spot_swap', { title: 'Get a swap price', description: 'Read an indicative zkSYS testnet spot quote. Rejects a wrong chain, a network connection that is stuck or behind, and excessive price difference. An old block is normal on this testnet; blockNote says when that is the case. No wallet access.', inputSchema: swap, annotations: live }, async input => {
    try { return result(await quoteSwap(parseAgentIntent({ version: 1, chainId: 57057, kind: 'spot-swap', ...input, slippageBps: 50 }))); }
    catch (error) { return failed(error instanceof AgentReadError ? error.message : 'Quote unavailable or input invalid. Check the amount and testnet RPC. Nothing was sent.'); }
  });
  server.registerTool('prepare_spot_swap', { title: 'Prepare a swap', description: 'Create an unsigned, unquoted spot-trade draft and a clickable reviewUrl that opens it in error402. Return the link to the person; they review a fresh quote and approve with their wallet. Does not sign, submit, reserve funds or authorize trading.', inputSchema: swap, annotations: read }, async input => {
    try { return result(prepare(input, site)); }
    catch { return failed('Invalid trade intent. Use different supported assets and a positive decimal amount within token precision.'); }
  });
  server.registerTool('list_packs', { title: 'List card packs', description: 'List the card packs that are open now, with price, exact odds, card value ranges and the sell-back rate. Optionally filter by category or highest price.', inputSchema: z.strictObject({ category: z.string().max(40).optional().describe('For example "Pokémon", "One Piece", "Sports" or "Watches"'), maxPrice: z.number().positive().max(1_000_000).optional().describe('Highest price per pack in dollars') }), annotations: live }, input => packAnswer(() => listPacks(input, packs)));
  server.registerTool('look_inside_pack', { title: 'Look inside a pack', description: 'Show the most valuable cards that are in a pack right now, for one rarity. Use a pack code from list_packs.', inputSchema: z.strictObject({ pack: z.string().max(40), rarity: z.enum(TIERS as [string, ...string[]]).default('epic') }), annotations: live }, input => packAnswer(() => lookInside(input, packs)));
  server.registerTool('prepare_pack_rip', { title: 'Prepare a pack rip', description: `Create a clickable ripUrl that opens error402 Packs with the pack, the quantity (1 to ${MAX_PACKS}) and the auto-sell choice filled in. Return the link to the person; they press the button themselves. Does not buy, open or reserve anything.`, inputSchema: z.strictObject({ pack: z.string().max(40), count: z.number().int().min(1).max(MAX_PACKS).default(1), autoSellCommons: z.boolean().default(false).describe('Sell common cards back at once; the person decides about all others') }), annotations: live }, input => packAnswer(() => preparePackRip(input, site, packs)));
  return server;
}
