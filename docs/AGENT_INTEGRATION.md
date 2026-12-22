# Agent connections

Claude, Codex and other MCP clients can read error402 and prepare links. At the public address they cannot sign, buy, sell or move anything. At a personal address they can also use one person's agent wallet, which holds practice money only (see [Agent wallets](#agent-wallets)). The public tools are offered in two ways:

- **Over the web:** `packages/agent-connector/src/http.ts` is a plain `(Request) => Response` handler for `/mcp`, with `/mcp/status` for the Agents page. It keeps no accounts, cookies or sessions. `npm run dev` and `vite preview` serve it next to the website. Phones and claude.ai need it on a public address.
- **As a local program:** `packages/agent-connector/src/server.ts` over stdio. `node scripts/agent-config.mjs commands` prints the registration commands. Earlier registrations keep working.

The Agents page shows the steps for each app. `/agent-setup.html` is the longer guide.

## Hosting the web version

The public site is static files on Cloudflare Pages. `/mcp` and `/api/packs` run in a small Worker next to them, `packages/wallet-check/hosting/worker.ts`, which `npm run build` bundles into `dist/_worker.js`. `public/_routes.json` sends only those addresses to it. It needs no key, secret or environment variable. Agent wallets also need a D1 database bound as `DB`; without it `/api/wallet` answers 503 and everything else works. The tables are created on first use.

`HOSTS` in that file is the list of names the agent endpoint answers to. Requests for another host, or from another website, get 403. One visitor can make 90 agent calls a minute in each copy of the Worker; for a public launch, add a Cloudflare rate-limiting rule as well. Review links always lead to the beta address, or to a loopback address when run locally.

## Tools

1. `get_dex_capabilities`: supported chain and limits.
2. `list_spot_markets`: configured TSYS/ZKSYS and TSYS/tUSD pools; not a current liquidity guarantee.
3. `quote_spot_swap`: read chain 57057, verify deployment, pin reads to the newest block (see [Testnet availability](#testnet-availability)), calculate output/minimum and reject excessive price difference.
4. `prepare_spot_swap`: validate an unsigned intent and return `reviewUrl` plus `intentJson`. It may create an unquoted draft while the RPC is unavailable; this must not be represented as an executable quote.
5. `list_packs`: open card packs with price, exact odds, value ranges and sell-back rate.
6. `look_inside_pack`: the most valuable cards of one rarity that are in a pack now.
7. `prepare_pack_rip`: return `ripUrl`, which opens the Packs page with a pack, 1 to 10 packs and the auto-sell choice filled in. It does not open or buy anything. Pack openings are demos.

The link contains the strict intent in a URL fragment, not a query string. The frontend removes that fragment from the address bar after reading it, displays the draft in Agents, and requires a user action to load the swap form. It cannot import a recipient, calldata, approval transaction or altered slippage. Existing wallet, pending-request, cross-tab and quote-floor controls still apply. Opening a link never calls a wallet signing method.

The default review destination is `https://beta.error402.io/`. For the local program, developers can set `ERROR402_REVIEW_URL=http://127.0.0.1:4030/` for a local preview. Only that beta origin and HTTP loopback roots are accepted. Client configuration does not provide blanket execution permission.

## Agent wallets

A person opens an agent wallet on the Agents page, sets limits, saves their own wallets by name and connects an agent. The agent gets a personal address, `/mcp/e402_…`, with four more tools:

- `my_agent_wallet`: balance, limits, saved names, cards held.
- `buy_pack`: buy and open 1 to 10 packs at once.
- `sell_cards`: sell cards back at the offered price; without a list, those from the newest opening.
- `send_to_saved_wallet`: an amount, or a percentage of the last sale or the balance, to a saved name.

**The money is practice money.** It is a number in a database, not a token. Openings replay real past pulls. Nothing is bought, owned or sent.

The rules are enforced by the server (`packages/agent-wallet/src/rules.ts`), not by the agent:

- A limit per pack, and a limit for all agents together over 24 hours.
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

Quotes and imported agent trades reject block timestamps more than 120 seconds old or over 30 seconds in the future. A stale RPC can still return reserves and historical data; neither is proof a trade can execute. A live signed swap must be checked separately when the chain is producing blocks. No new contracts are deployed by this integration.

## Sources

- [Claude desktop shared configuration](https://code.claude.com/docs/en/desktop#shared-configuration)
- [Claude Code MCP](https://code.claude.com/docs/en/mcp)
- [Codex MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)
