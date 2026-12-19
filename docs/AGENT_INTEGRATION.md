# Saved testnet agent connections

error402 provides a local stdio MCP connector for Codex desktop/CLI, Claude Code desktop/CLI, and compatible clients. Registration persists in client configuration; the client starts the process for sessions. There is no public HTTP service, signing endpoint, wallet key storage or background trading daemon.

The website's Agents page links to `/agent-setup.html`. Install with `npm ci --ignore-scripts`, then run `node scripts/agent-config.mjs commands` for computer-specific registration commands. Use `codex` or `claude` instead of `commands` to print configuration snippets. Do not overwrite unrelated client settings. Keep the checkout and Node at the configured paths.

## Tool flow

1. `get_dex_capabilities`: supported chain and connection limitations.
2. `list_spot_markets`: configured TSYS/ZKSYS and TSYS/tUSD pools; not a current liquidity guarantee.
3. `quote_spot_swap`: read chain 57057, verify deployment, pin reads to one fresh block, calculate output/minimum and reject excessive price difference.
4. `prepare_spot_swap`: validate an unsigned intent and return `reviewUrl` plus `intentJson` for compatibility. It may create an unquoted draft while the RPC is unavailable; this must not be represented as an executable quote.

The link contains the strict intent in a URL fragment, not a query string. The frontend removes that fragment from the address bar after reading it, displays the draft in Agents, and requires a user action to load the swap form. It cannot import a recipient, calldata, approval transaction or altered slippage. Existing wallet, pending-request, cross-tab and quote-floor controls still apply. Opening a link never calls a wallet signing method.

The default review destination is `https://beta.error402.io/`. Developers can set `ERROR402_REVIEW_URL=http://127.0.0.1:4030/` for a local preview. Only that beta origin and HTTP loopback roots are accepted. Client configuration does not provide blanket execution permission.

## Reconnection

The connector keeps no account state. A new process discovers the same tools and needs no re-pairing, secret or session token. Client restart/reconnect is the recovery path if a process or client fails. This does not promise uninterrupted operation while the PC sleeps, apps are closed, the client disables the connector or the RPC stops producing blocks. The website cannot inspect local client registration and does not claim a live connection.

## Testnet availability

Quotes and imported agent trades reject block timestamps more than 120 seconds old or over 30 seconds in the future. A stale RPC can still return reserves and historical data; neither is proof a trade can execute. A live signed swap must be checked separately when the chain is producing blocks. No new contracts are deployed by this integration.

## Sources

- [Claude desktop shared configuration](https://code.claude.com/docs/en/desktop#shared-configuration)
- [Claude Code MCP](https://code.claude.com/docs/en/mcp)
- [Codex MCP](https://learn.chatgpt.com/docs/extend/mcp?surface=cli)
