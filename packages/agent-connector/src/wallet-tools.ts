// The tools an agent gets when its owner connected it to an agent wallet. They act at once, but only inside the owner's
// limits, only to saved wallets, and only with practice money.
import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { Refusal } from '../../agent-wallet/src/rules.js';
import type { AgentWallet } from '../../agent-wallet/src/service.js';
import { MAX_PACKS } from '../../packs/src/handoff.js';

export const WALLET_INSTRUCTIONS = `The person connected you to their error402 agent wallet. It holds practice money only: nothing real is bought, owned or sent. Say that once, the first time you act, and do not repeat it every time.
When they ask for a clear action (which pack, sell it, how much to send and to which saved wallet), do it with the wallet tools without sending them to a website. If the pack, the amount or the wallet name is unclear, ask first.
- buy_pack opens packs at once and tells you what came out. Use list_packs for the codes.
- sell_cards sells the cards from the newest opening unless you name others.
- send_to_saved_wallet only knows the names the person saved. "80% of it" after a sale means percent 80 of last_sale.
Use a new requestId for each new request and the same one when you repeat a call that failed or timed out.
Only say that something was bought, sold or sent when the tool answered done: true, and use its numbers. If a tool refuses, say why in one sentence. Never split a purchase to get under a limit. You cannot change limits or add wallets, and never ask for a wallet address, key or seed phrase: the person does that on the Agents page.
They may be listening rather than reading, so answer in one or two short spoken sentences.
Card packs are a game of chance. Do not predict a result, do not call a loss anything else, and never suggest buying more.`;

export function addWalletTools(server: McpServer, wallet: AgentWallet) {
  const answer = async (work: () => Promise<Record<string, unknown>>) => {
    try { const value = await work(); return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }], structuredContent: value }; }
    catch (error) { return { isError: true, content: [{ type: 'text' as const, text: error instanceof Refusal ? `Refused: ${error.message}` : 'That did not work, and it is not certain whether it was done. Call it again with the same requestId, or check my_agent_wallet.' }] }; }
  };
  const requestId = z.string().min(6).max(64).regex(/^[A-Za-z0-9_-]+$/).describe('A new random id for each new request. Repeat the same id only when you retry the same call.');
  const acts = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };
  server.registerTool('my_agent_wallet', { title: 'Look at the agent wallet', description: 'Show the practice balance, limits, what is left for today, saved wallet names and the cards held with their sell-back offers.', inputSchema: z.strictObject({}), annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } }, () => answer(() => wallet.status()));
  server.registerTool('buy_pack', { title: 'Buy and open packs', description: `Buy 1 to ${MAX_PACKS} packs with practice money from the agent wallet and open them at once. Returns the cards pulled. Refused above the owner's limits. Use only when the person asked for it.`, inputSchema: z.strictObject({ requestId, pack: z.string().max(40).describe('Pack code from list_packs, for example "pokemon_50"'), count: z.number().int().min(1).max(MAX_PACKS).default(1) }), annotations: acts }, input => answer(() => wallet.buy(input.requestId, input.pack, input.count)));
  server.registerTool('sell_cards', { title: 'Sell cards back', description: 'Sell cards back for practice money at the offered price. Leave cards out to sell everything from the newest opening ("sell it").', inputSchema: z.strictObject({ requestId, cards: z.array(z.string().max(20)).min(1).max(50).optional().describe('Card ids such as "c12". Leave out for the newest opening.') }), annotations: acts }, input => answer(() => wallet.sell(input.requestId, input.cards)));
  server.registerTool('send_to_saved_wallet', { title: 'Send to a saved wallet', description: 'Send practice money to a wallet the owner saved, by its name. Give either amountUsd, or percent with percentOf. It cannot send to an address.', inputSchema: z.strictObject({ requestId, wallet: z.string().min(1).max(100).describe('The saved name, for example "Savings"'), amountUsd: z.number().positive().max(1_000_000).optional(), percent: z.number().positive().max(100).optional(), percentOf: z.enum(['last_sale', 'balance']).default('last_sale').describe('What the percentage is taken from') }), annotations: acts },
    input => answer(async () => {
      if ((input.amountUsd === undefined) === (input.percent === undefined)) throw new Refusal('Give either an amount or a percentage, not both.');
      return wallet.send(input.requestId, input.wallet, input.amountUsd !== undefined ? { amountUsd: input.amountUsd } : { percent: input.percent!, of: input.percentOf });
    }));
}
