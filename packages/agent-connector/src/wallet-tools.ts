// The tools an agent gets when its owner connected it to an agent wallet. They act at once, but only inside the owner's
// limits, only to saved wallets, and only with practice money.
import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { Refusal } from '../../agent-wallet/src/rules.js';
import { COIN_LIST, type Coin } from '../../agent-wallet/src/coins.js';
import type { AgentWallet } from '../../agent-wallet/src/service.js';
import { MAX_PACKS } from '../../packs/src/handoff.js';

export const WALLET_INSTRUCTIONS = `The person connected you to their error402 agent wallet. It holds practice money only: nothing real is bought, owned or sent. Say that once, the first time you act, and do not repeat it every time.
There are two ways to swap. swap_coins does it at once in this practice wallet. prepare_swap sets up a swap of real coins on Avalanche as a link that they approve in their own wallet. Use swap_coins, unless they say real, real money or my own wallet; then use prepare_swap. The first time, add in half a sentence that you can also set it up for real.
When they ask for a clear action (swap this coin for that one, which pack, sell it, how much to send and to which saved wallet), do it with the wallet tools without sending them to a website. If the pack, the amount or the wallet name is unclear, ask first.
- swap_coins trades one coin for another at live prices, for example 10 AVAX to USDT. "All my AVAX" means percent 100, "$50 of SOL" means amountUsd 50. USDC is the dollar balance.
- buy_pack opens packs at once and tells you what came out. Use list_packs for the codes.
- sell_cards sells the cards from the newest opening unless you name others.
- send_to_saved_wallet only knows the names the person saved. "80% of it" after a sale means percent 80 of last_sale. Name a coin to send that coin instead of dollars.
Use a new requestId for each new request and the same one when you repeat a call that failed or timed out.
Do not use quote_spot_swap or prepare_spot_swap for a trade in this wallet: those are for the zkSYS testnet pools (TSYS, ZKSYS, tUSD) and only make a link.
Only say that something was swapped, bought, sold or sent when the tool answered done: true, and use its numbers. If a tool refuses, say why in one sentence.
If a tool answers waitingForOwner, something is over a limit and waits for their yes. Say what is waiting and why, tell them to open the Agents page at approveAt, and call owner_answer with the ask. It waits up to 20 seconds; call it again up to three times while they decide, then stop and let them tell you. Never split a purchase or a swap to get under a limit. Do not advise what to trade or predict prices. You cannot change limits or add wallets, and never ask for a wallet address, key or seed phrase: the person does that on the Agents page.
They may be listening rather than reading, so answer in one or two short spoken sentences.
Card packs are a game of chance. Do not predict a result, do not call a loss anything else, and never suggest buying more.`;

export function addWalletTools(server: McpServer, wallet: AgentWallet, site: string) {
  const answer = async (work: () => Promise<Record<string, unknown>>) => {
    try { const got = await work(), value = got.waitingForOwner ? { ...got, approveAt: `${new URL(site).origin}/#agents` } : got; return { content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }], structuredContent: value }; }
    catch (error) { return { isError: true, content: [{ type: 'text' as const, text: error instanceof Refusal ? `Refused: ${error.message}` : 'That did not work, and it is not certain whether it was done. Call it again with the same requestId, or check my_agent_wallet.' }] }; }
  };
  const requestId = z.string().min(6).max(64).regex(/^[A-Za-z0-9_-]+$/).describe('A new random id for each new request. Repeat the same id only when you retry the same call.');
  const acts = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false };
  server.registerTool('my_agent_wallet', { title: 'Look at the agent wallet', description: 'Show the practice balance, the coins held and what they are worth, limits, what is left for today, saved wallet names and the cards held with their sell-back offers.', inputSchema: z.strictObject({}), annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } }, () => answer(() => wallet.status()));
  const part = { amount: z.number().positive().max(1e9).optional().describe('Amount of the coin, for example 10'), percent: z.number().positive().max(100).optional().describe('Share of what the wallet holds of the coin; 100 for all of it'), amountUsd: z.number().positive().max(1_000_000).optional().describe('As much of the coin as is worth this many dollars') };
  const one = (i: { amount?: number; percent?: number; amountUsd?: number }) => { if ([i.amount, i.percent, i.amountUsd].filter(v => v !== undefined).length !== 1) throw new Refusal('Give exactly one of amount, percent or amountUsd.'); return i.amount !== undefined ? { amount: i.amount } : i.percent !== undefined ? { percent: i.percent } : { amountUsd: i.amountUsd! }; };
  const coin = z.enum(COIN_LIST as [Coin, ...Coin[]]);
  server.registerTool('swap_coins', { title: 'Swap coins', description: `Swap one coin for another at live prices with practice money, at once. Coins: ${COIN_LIST.join(', ')}. A 0.2% fee is included, and none between USDC and USDT. Above the owner's trade limit it asks the owner first. Use only when the person asked for it.`, inputSchema: z.strictObject({ requestId, from: coin.describe('The coin to give'), to: coin.describe('The coin to get'), ...part }), annotations: { ...acts, openWorldHint: true } }, input => answer(async () => wallet.swap(input.requestId, input.from, input.to, one(input))));
  server.registerTool('buy_pack', { title: 'Buy and open packs', description: `Buy 1 to ${MAX_PACKS} packs with practice money from the agent wallet and open them at once. Returns the cards pulled. Above the owner's limits it asks the owner first. Use only when the person asked for it.`, inputSchema: z.strictObject({ requestId, pack: z.string().max(40).describe('Pack code from list_packs, for example "pokemon_50"'), count: z.number().int().min(1).max(MAX_PACKS).default(1) }), annotations: acts }, input => answer(() => wallet.buy(input.requestId, input.pack, input.count)));
  server.registerTool('owner_answer', { title: 'Wait for the owner', description: 'After a tool answered waitingForOwner: find out whether the owner approved or declined on the Agents page. Waits up to 20 seconds. When approved, the action has already been done and this returns its result.', inputSchema: z.strictObject({ ask: z.string().regex(/^q\d{1,9}$/).describe('The ask from that answer, for example "q12"') }), annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } }, input => answer(() => wallet.answer(input.ask)));
  server.registerTool('sell_cards', { title: 'Sell cards back', description: 'Sell cards back for practice money at the offered price. Leave cards out to sell everything from the newest opening ("sell it").', inputSchema: z.strictObject({ requestId, cards: z.array(z.string().max(20)).min(1).max(50).optional().describe('Card ids such as "c12". Leave out for the newest opening.') }), annotations: acts }, input => answer(() => wallet.sell(input.requestId, input.cards)));
  server.registerTool('send_to_saved_wallet', { title: 'Send to a saved wallet', description: 'Send practice money to a wallet the owner saved, by its name. For dollars give amountUsd, or percent with percentOf. For another coin give coin with amount, percent or amountUsd. It cannot send to an address.', inputSchema: z.strictObject({ requestId, wallet: z.string().min(1).max(100).describe('The saved name, for example "Savings"'), coin: coin.default('USDC').describe('Leave out for dollars'), amount: part.amount, amountUsd: z.number().positive().max(1_000_000).optional(), percent: z.number().positive().max(100).optional(), percentOf: z.enum(['last_sale', 'balance']).default('last_sale').describe('What the percentage is taken from') }), annotations: acts },
    input => answer(async () => {
      if (input.coin !== 'USDC') return wallet.sendCoin(input.requestId, input.wallet, input.coin, one(input));
      if (input.amount !== undefined) { one(input); return wallet.send(input.requestId, input.wallet, { amountUsd: input.amount }); }
      if ((input.amountUsd === undefined) === (input.percent === undefined)) throw new Refusal('Give either an amount or a percentage, not both.');
      return wallet.send(input.requestId, input.wallet, input.amountUsd !== undefined ? { amountUsd: input.amountUsd } : { percent: input.percent!, of: input.percentOf });
    }));
}
