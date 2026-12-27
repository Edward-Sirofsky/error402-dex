# Agent connections

Claude, Codex and other MCP clients can read error402 and prepare links. At the public address they cannot sign, buy, sell or move anything. At a personal address they can also use one person's agent wallet, which holds practice money only (see [Agent wallets](#agent-wallets)). The public tools are offered in two ways:

- **Over the web:** `packages/agent-connector/src/http.ts` is a plain `(Request) => Response` handler for `/mcp`, with `/mcp/status` for the Agents page. It keeps no accounts, cookies or sessions. `npm run dev` and `vite preview` serve it next to the website. Phones and claude.ai need it on a public address.
- **As a local program:** `packages/agent-connector/src/server.ts` over stdio. `node scripts/agent-config.mjs commands` prints the registration commands. Earlier registrations keep working.

The Agents page shows the steps for each app. `/agent-setup.html` is the longer guide.

## Hosting the web version

The public site is static files on Cloudflare Pages. `/mcp`, `/api/packs`, `/api/coins`, `/api/wallet`, `/api/battles` and `/api/overload` run in a small Worker next to them, `packages/wallet-check/hosting/worker.ts`, which `npm run build` bundles into `dist/_worker.js`. `public/_routes.json` sends only those addresses to it. It needs no key, secret or environment variable. Agent wallets, private battles and Overload rooms also need a D1 database bound as `DB`; without it `/api/wallet`, `/api/battles` and `/api/overload` answer 503 and everything else works. The tables are created on first use.

`HOSTS` in that file is the list of names the agent endpoint answers to. Requests for another host, or from another website, get 403. One visitor can make 90 agent calls a minute in each copy of the Worker; for a public launch, add a Cloudflare rate-limiting rule as well. Review links always lead to the beta address, or to a loopback address when run locally.

## Tools

1. `get_dex_capabilities`: networks, what is switched on, our fee and what no agent can do.
2. `find_coin`: look a coin on Avalanche up by name, symbol or address. Says whether KyberSwap lists it as checked. The names of unchecked coins are left out, because strangers write them.
3. `quote_swap`: live KyberSwap price on Avalanche with the error402 fee included, by amount or by dollar value.
4. `prepare_swap`: the same price plus `swapUrl`, which opens the Trade page on Avalanche with the swap filled in. **These are real coins.** The person approves in their own wallet.

The next three are for the zkSYS testnet only:

5. `list_spot_markets`: configured TSYS/ZKSYS and TSYS/tUSD pools; not a current liquidity guarantee.
6. `quote_spot_swap`: read chain 57057, verify deployment, pin reads to the newest block (see [Testnet availability](#testnet-availability)), calculate output/minimum and reject excessive price difference.
7. `prepare_spot_swap`: validate an unsigned intent and return `reviewUrl` plus `intentJson`. It may create an unquoted draft while the RPC is unavailable; this must not be represented as an executable quote.

Card packs:

8. `list_packs`: open card packs with price, exact odds, value ranges and sell-back rate.
9. `look_inside_pack`: the most valuable cards of one rarity that are in a pack now.
10. `prepare_pack_rip`: return `ripUrl`, which opens the Packs page with a pack, 1 to 10 packs and the auto-sell choice filled in. It does not open or buy anything. Pack openings are demos.

An Avalanche link is `/#swap=avalanche&from=<address>&to=<address>&amount=<number>` (`packages/markets/src/swap-link.ts`). It has no field for a receiver, a slippage or call data, and a link with anything else in it is refused. The page takes it out of the address bar, says that the swap was filled in from a link, warns about unchecked coins and asks for its own fresh price. A symbol only ever stands for a checked coin; any other coin has to be named by its address.

A testnet link contains the strict intent in a URL fragment, not a query string. The frontend removes that fragment from the address bar after reading it, displays the draft in Agents, and requires a user action to load the swap form. It cannot import a recipient, calldata, approval transaction or altered slippage. Existing wallet, pending-request, cross-tab and quote-floor controls still apply. Opening a link never calls a wallet signing method.

The default review destination is `https://beta.error402.io/`. For the local program, developers can set `ERROR402_REVIEW_URL=http://127.0.0.1:4030/` for a local preview. Only that beta origin and HTTP loopback roots are accepted. Client configuration does not provide blanket execution permission.

## Agent wallets

A person opens an agent wallet on the Agents page, sets limits, saves their own wallets by name and connects an agent. The agent gets a personal address, `/mcp/e402_…`, with six more tools:

- `my_agent_wallet`: balance, limits, saved names, cards held.
- `swap_coins`: swap one coin for another (USDC, USDT, BTC, ETH, SOL, AVAX, BNB, XRP, DOGE, LINK, ADA, LTC) by amount, dollar value or percentage.
- `buy_pack`: buy and open 1 to 10 packs at once.
- `sell_cards`: sell cards back at the offered price; without a list, those from the newest opening.
- `send_to_saved_wallet`: an amount, or a percentage of the last sale or the balance, or an amount of one coin, to a saved name.
- `owner_answer`: what the owner said to something above a limit. Waits up to 20 seconds.

**The money is practice money.** It is a number in a database, not a token. Openings replay real past pulls. Nothing is bought, owned or sent.

Swaps are booked at live prices with a 0.2% fee, and none between USDC and USDT; no order reaches any market. Prices come from Coinbase and DefiLlama. A coin is refused while the two differ by more than 5%, and a price older than two minutes is not used.

The rules are enforced by the server (`packages/agent-wallet/src/rules.ts`), not by the agent:

- A limit per pack, a limit for packs of all agents together over 24 hours, a limit per swap and at most 50 swaps in 24 hours.
- Above a limit nothing happens, but the owner is asked on the Agents page: allow once, raise the limit, or decline. A yes needs the owner's signature over exactly that request, and the server then does it at the price of that moment. If a swap became worth over 5% more meanwhile, the yes does not count. A request ends after 15 minutes, and at most three can wait.
- Money can only go to a saved name. No tool accepts an address, and no tool changes limits or saved wallets.
- A new saved wallet waits one minute before it can be used. With real money this should be a day.
- Opening a wallet, connecting an agent, saving a wallet, raising a limit and resuming need the owner's signature over a readable text that names the site, the change and the time. It is valid once, for five minutes. Lowering a limit, pausing, removing and disconnecting work at once.
- Every action carries a request id, so a repeated call acts once. Two calls at the same moment cannot spend the same money.
- Refusals are recorded and shown to the owner next to purchases, sales and transfers.

The owner is a connected wallet, or a practice key that stays in the browser so that anyone can try it. Sessions and personal addresses are random keys of which only a SHA-256 fingerprint is stored. A personal address works like a password: anyone who has it can act within the limits until it is disconnected.

Before real money: replace the practice balance with an on-chain account whose program enforces the same limits, replace the key in the address with OAuth, drop the browser key, and have it audited.

## Reconnection

The public connector keeps no state, so a client needs no pairing or secret and can reconnect at any time. The status on the Agents page is the endpoint's own; the website cannot see whether your app is connected.

## Testnet availability

Since 21 November 2026 zkSYS testnet makes a block only when somebody sends a transaction, followed by one of its own a few seconds or minutes later. Hours without a block are normal: up to 22 December the longest pause was 24 hours, and every long one ended with an ordinary transaction. The state cannot change without a block, so on a quiet network an old block still holds the current price. Before that date the network made a block of its own about every 5 minutes, and a long pause was an outage. If it returns to that, a shorter limit than 72 hours makes sense.

Quotes and imported agent trades therefore need a block that is proven to be the newest, not one that is recent (`packages/dex/src/chain-head.ts`, used by the agent tools and the website):

- The RPC must report chain 57057, and the block time may be at most 30 seconds in the future.
- A block up to 120 seconds old is accepted as it is.
- An older block is accepted only if the RPC says that it is not syncing and the explorer, which keeps its own index, shows the same newest block. If the explorer shows a newer one, the RPC is stuck or behind. If the explorer does not answer or is behind itself, nothing is proven. Both mean no price.
- After 72 hours without a block the network is treated as stopped.

A quote at such an older block carries a `blockNote` that says so. When an agent swap has no price, the website shows the reason in the swap form and tries again every 10 seconds. The explorer address must stay in `connect-src` in `packages/wallet-check/public/_headers`, or the browser cannot ask it.

The Trade page follows the same idea. It warns that the network may have stopped only when a submitted transaction has waited 5 minutes without any block after it, or after 72 hours without a block.

What this cannot see: a network that stopped less than 72 hours ago looks like a quiet one, and the RPC and the explorer have the same operator, so both could fail together. The price is then still only an estimate. The minimum received is enforced on-chain, the transaction expires after 20 minutes, and nothing is sent without the wallet. A live signed swap must be checked separately. No new contracts are deployed by this integration.

## Sources

- [Claude desktop shared configuration](https://code.claude.com/docs/en/desktop#shared-configuration)
- [Claude Code MCP](https://code.claude.com/docs/en/mcp)
- [Codex MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)
