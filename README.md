# error402 DEX

Your agentic DEX, in open beta at [beta.error402.io](https://beta.error402.io). Swap on Solana, open demo card
packs, battle, send gifts, and keep your coins in the 402 wallet for Android. Claude and Codex can prepare trades for you to
approve, and trade by themselves with a practice wallet inside your limits.

**Swaps on Solana and Avalanche use real money and have not been audited by an outside party.** Real card packs and sponsored
swaps are built and stay switched off until the operator turns them on. The zkSYS testnet part (chain ID 57057)
runs on unmodified Uniswap V2 contracts and a wrapped native test token, with test assets only.

## What is in this repository

| Path | Contents |
|---|---|
| `packages/dex` | Contract artifacts and compilation (`src/contracts.ts`), protocol-fee configuration (`src/fees.ts`), shared chain/ABI constants (`src/shared.ts`), `WrappedTestSYS.sol`, the local test token `TestUSD.sol`, the testnet deployment record, and tests that deploy everything on a local in-process EVM (Hardhat's EDR) |
| `packages/dex/deployments/zksys-testnet.json` | Addresses and transaction hashes of the live testnet deployment |
| `packages/wallet-check` | The website (React + viem): swaps with automatic quotes, liquidity, price chart, transaction-status recovery |
| `packages/markets` | Solana and Avalanche: prices, routes, the checks on every transaction, real packs, the launch switch |
| `packages/sponsors` | Sponsored swaps on Avalanche: budgets, limits and the checks on payments and swaps |
| `packages/spending` | Adds up what a wallet spent on real swaps and packs, which unlocks the third look |
| `packages/packs`, `packages/battles` | Card pack data and demo openings; the rules and server of pack battles |
| `packages/rumble` | Rumble: rooms for up to 32 players with a live chat, and its word filter |
| `packages/gifts` | Gift links, shared pulls and their link previews |
| `packages/agent-connector`, `packages/agent-wallet` | The tools for Claude and Codex; the practice wallet and its limits |
| `packages/pair` | The connection between the website and the 402 wallet, on a phone or in the browser |
| `apps/wallet` | The 402 wallet for Android and iPhone |
| `apps/extension` | The 402 wallet for Chrome |
| `licenses/` | Licences of third-party components (see `THIRD_PARTY_NOTICES.md`) |

The Factory, Pair and Router02 are the published Uniswap V2 build artifacts, loaded unchanged from
`@uniswap/v2-core` 1.0.1 and `@uniswap/v2-periphery` 1.1.0-beta.0; `assertPairHash()` checks that the router's
built-in pair hash matches the pair bytecode.

Not included: the operator scripts that sign live testnet transactions and any key material. The deployment can be
verified independently on the explorer from the addresses below.

## Requirements

- Node.js 22 or newer (developed with Node 24) and npm.
- No wallet, key, account or environment variable is needed to install, test or build.

## Install, test, build

```bash
npm ci --ignore-scripts
npm run typecheck
npm test
npm run build
```

- `npm test` runs every test in `packages/*/test`. The DEX tests compile `WrappedTestSYS.sol` and `TestUSD.sol` with
  solc 0.8.28 and deploy the Uniswap V2 artifacts on Hardhat's in-process EVM with chain ID 57057 and Hardhat's public
  test accounts; nothing touches a network (Hardhat's usage analytics are switched off in the test fixture).
  Website tests use simulated wallets and a simulated chain.
- `npm run build` writes the website to `packages/wallet-check/dist/`.
- `npm run dev` serves the website at http://127.0.0.1:4020 (it reads the live testnet through the public RPC;
  connecting Pali or MetaMask is optional).
- `npm run demo` runs a scripted swap on the local in-memory EVM.

## Connect Claude Code or Codex

Claude and Codex can connect to error402 at `/mcp` and prepare trades and pack openings. They return a link; the person opens it, checks it and approves in their own wallet. The connector needs no key and cannot sign or spend.

An agent can also get its own **agent wallet**: it swaps coins, buys packs, sells cards and sends money to wallets the owner saved by name, inside limits the owner set. Above a limit it asks: the owner allows it once, raises the limit or declines, on the Agents page. It holds practice money only. Its rules are in `packages/agent-wallet`.

The steps are on the **Agents** page. See [the agent integration guide](docs/AGENT_INTEGRATION.md) for the tools, for hosting `/mcp`, and for running the connector as a local program instead.

## Solana and Avalanche

Swaps use other people's liquidity: Jupiter finds the route on Solana and KyberSwap on Avalanche, so no pool of our own is
needed. Real card packs on Solana are sold, drawn and paid out by Collector Crypt. The website never holds a key or a coin.
Visitors sign in their own wallet, and before it opens the page checks the transaction itself:

- **Swaps:** the coins, the amount, the least that has to arrive and who receives it are exactly what is on screen. On
  Solana the network runs the transaction first, and it is refused if anything else in the wallet would get less or
  somebody else would gain control over it. On Avalanche only the known router is called and only the exact amount is
  approved.
- **Packs:** the payment is exactly the price and can only reach the card shop. A paid pack that did not open, for example
  after a lost connection, stays on the page until it is opened or refunded.
- **Sales:** the same trial run has to show the offered USDC arriving before the card may leave the wallet.

KyberSwap does not offer its swaps in some countries, so Avalanche swaps stay closed there (`packages/markets/src/live.ts`).

Nothing is on sale until the operator sets these. Without them the hosted website shows prices and demo packs only:

| Setting | Meaning |
|---|---|
| `LIVE_SWAPS` | `solana`, `avalanche` or `solana,avalanche` |
| `LIVE_PACKS` | `devnet`, `mainnet` or both |
| `PACKS_BLOCKED` | Country codes where packs are not sold, such as `GB,NL` |
| `AVALANCHE_FEE` | The same with two levels, such as `<address>:20:40`: 0.2% for the largest coins and 0.4% for all others. Swaps between two stablecoins never have a fee. `packages/markets/src/fees.ts` lists the coins. |
| `SOLANA_FEE` | The same for Solana. The receiver is an ordinary Solana wallet, and the whole fee goes to it. It needs an account for USDC, USDT and SOL first: open `#fee-accounts` on the dev server and approve once. Pairs without one of those three coins have no fee. |
| `LIVE_SPONSORS` | `avalanche` opens sponsored swaps. It needs `LIVE_SWAPS`, `AVALANCHE_FEE` and the database. |
| `SOLANA_NFTS` | Optional address of another server that lists the NFTs of a Solana wallet. It stays on the server. |
| `KYBERSWAP_KEY` | Optional partner key for prices on Avalanche. It stays on the server, and pages then ask the server for prices. |
| `EMBER_GOAL` | Dollars that unlock the third look. 10000 when it is not set. |
| `COLLECTOR_CRYPT_KEY` | Optional partner key. It stays on the server. |
| `LIVE_APP` | `on` shows "Get the app" at the top and "402 on your phone" in the wallet lists. It needs the database. |

They are read on every request, so clearing one stops sales at once, also on pages that are already open. Packs that were
paid for can still be opened and cards can still be sold back. The dev server switches everything on, **with real money on
the main networks**. `npx tsx packages/markets/live/check.ts` checks real routes on both networks without signing anything.

## The Ember look

The third look opens after $10,000 of real swaps, card packs or both, counted over every wallet that was connected in that
browser. The page only reports a transaction. The server reads it from the network, or a pack from the card shop, and
counts it once: it must have worked, belong to that wallet and be less than a week old. A coin only has a price when it is
on a list of checked coins. Stablecoin swaps, practice money, demo packs and test networks never count. The lock is decoration, so nothing of
value may ever depend on it.

## The 402 app

`apps/wallet` is a wallet for Android and iPhone in which people hold their own keys. See its
[README](apps/wallet/README.md).

The app connects to the website by scanning a QR code. Both sides agree on a key with the code on the screen, and the server
only passes on sealed messages that it cannot read (`packages/pair`). The website learns the public addresses and can ask for
a swap. The app then gets its own price, makes its own checks and asks its owner. It never signs something the website made
on a network with real money, and it never signs plain messages. A connection lasts 12 hours at most.

People get the Android app from `/app` on the website. After a build, this puts it there:

```sh
node apps/wallet/scripts/to-website.mjs apps/wallet/android/app/build/outputs/apk/release/app-release.apk
```

It writes the file and `android.json`, with its version and SHA-256, to `packages/wallet-check/public/app`. Git ignores that
folder. Without it the page says "coming soon". The app reads `android.json` too, and tells its owner when there is a newer version.

`apps/extension` is the same wallet for Chrome, without packs and agents. The website finds it by itself and offers it first under
"Connect wallet". See its [README](apps/extension/README.md).

## Sponsored swaps

A project can pay the error402 fee for swaps of its own coin on Avalanche. Its name and logo are then on the swap button, and
people pay only the network fee. A sponsor asks on the Trade page, the wallet in `AVALANCHE_FEE` approves the request by
signing a message, and the sponsor pays the whole budget to that wallet in USDC or USDT. A paid budget stays until it is
spent and is not refunded. The server holds no key and no money:

- **Payments** are read from the network. They must come from the wallet that signed the request, cover the whole budget, be
  newer than the request, and count once.
- **Swaps** are covered in full or not at all, up to a daily limit for each wallet and only while budget is left. The fee is
  set aside before the wallet opens, and taken from the budget once the network shows exactly that swap without a fee in it.
- **Coins** must be marked as checked in KyberSwap's own list. The server takes names, prices and amounts from there, from
  public price data and from the network, never from the browser.

Without a fee wallet the dev server shows one made-up sponsor called "Example project". It never appears on a hosted website.

## Gifts and shared pulls

One link or QR code stands for 1 to 100 packs, and every browser that opens it gets one. The cards are shuffled when the gift is made and kept by the server, so nobody can see what is coming and a gift still opens when the card supplier cannot be reached. The giver sees a card only after its owner has turned it over. A gift lasts 60 days.

Every pull can be shared as a picture with its own page, `/rip/…`, for 90 days. The server only makes that page for a pull it can check. Gifts and pulls are demos: no wallet, no account and no payment.

### Did this wallet rip a pack?

Campaign sites can check a quest from their own server:

```
GET https://beta.error402.io/api/rips?wallet=0x…&since=<unix time in seconds>
{ "done": true, "count": 2, "links": ["https://beta.error402.io/rip/…"] }
```

`count` is the number of packs opened since then with that wallet connected, and `links` are up to 20 pages of shared pulls it made since then, newest first. A wallet that never ripped gets `false`, `0` and an empty list; something that is not an address gets status 400. Replays of past pulls and battles do not count. Records are kept for 180 days, apart from the shared pages.

Cards are drawn in the browser, so this is what a browser reported, and it does not prove who owns the wallet: ask for a signature yourself. It suits demo packs that are worth nothing, not rewards worth cheating for.

## Pack battles

Two to four players open the same packs, up to ten rounds; the highest total takes every card. Against bots everything happens in the browser. A private battle is joined by link and kept by the server for a week. Both are demos with cards that other people really pulled.

Before anyone sits down, the server publishes a SHA-256 seal over its secret, the rounds and the full deck. The deal follows from that secret and a random number from each player's browser; a bot's number follows from the secret. “Check that it was fair” repeats the deal and compares, so a changed deck, secret or bot shows. It cannot show a server that shares its secret with one of the players, which has to be solved before real money. Players get a name automatically. The rules are in `packages/battles`.

## Rumble

One link or QR code opens a room for up to 32 players. Everybody rips the same pack at the same second, the better half stays in, and it goes on until one is left. Everybody keeps the cards they open. Each player enters with two packs, and a game opens exactly as many as its players brought: what is left at the end belongs to the winner. Whoever goes out in round 1 has opened one pack, and their second one stays in the game. Bots can fill the empty places, and whoever comes late or finds every seat taken watches.

A room is open or private. In an open one everybody with the link plays. In a private one they wait at the door until the host lets them in, one by one or all at once, and can watch in the meantime. The host can also take somebody out: they can still watch, but no longer play or chat. In a running game they keep their place and their cards, and are out from the next one on.

The host sees everyone's packs while playing, like a streamer. Everybody else starts with their own pack and can change over at any time. A full room looks at thousands of card pictures, so there they come straight from the supplier's picture server.

The rules and the server are in `packages/rumble`. The deck is sealed before the first player comes in and dealt the same way as in a private battle, so everybody can check it afterwards. Rounds are handed out only seconds before they are shown. A room is deleted after a day.

Once a game is over, everybody who played can share how it ended as a picture with a page of its own. The server looks up the result for itself, so nobody can post a win they did not have, and bots are always called bots.

Every room has a live chat. The server cleans each message before anyone sees it: swear words become dots, and hate, threats, links, wallet addresses and recovery phrases are not posted at all. The host can delete messages, mute people and take them out. Nobody types a name; the room gives everyone one.

## Live testnet deployment

| Contract | Address |
|---|---|
| UniswapV2Router02 | `0x41c6eb669e90c8233a574c23c5bfcb72d8c5acff` |
| UniswapV2Factory | `0x06a9d6b2c3e9fa11a77ce80bfb35406525ddd022` |
| WrappedTestSYS (WTSYS) | `0xed563f8c2fbef9b6e95b0dce4f85f9b5787804e9` |
| Pair TSYS / ZKSYS | `0xdA55024740502eEDAF9b10f33bEd4eB562C3E8ba` |
| Pair TSYS / tUSD | `0xB8ED4ee2938Fe9cFa4268A3A23dE7733B912eeaB` |
| Protocol-fee recipient | `0xabFD88449fD3D789c578A66Af5A64a239253572B` |
| ZKSYS (existing token) | `0x6EBb170f69D886916D9ee9E585CE39E626CbC35d` |
| tUSD (existing test token) | `0x233440C6155E0aD350Ebcf33013BC9b52aD37793` |

RPC `https://rpc-zk.tanenbaum.io` · explorer `https://explorer-zk.tanenbaum.io`. Trading fee 0.30% per pool, of
which 0.05% goes to the protocol through Uniswap V2's `feeTo` mechanism.

## Where to look when reviewing

- `packages/wallet-check/src/tx-lock.ts` — the persisted lock around every wallet request and `recover()`, which
  settles interrupted requests from read-only chain data (cancel, speed-up, replacement, expiry by block time).
- `packages/wallet-check/src/wallet.ts` — network checks, sending (one call of the wallet's send method per request),
  wallet-error classification, replacement handling, amount parsing.
- `packages/wallet-check/src/position.ts` — pool and position figures read at one block, and the withdrawal minimums.
- `packages/wallet-check/src/quote-flow.ts` and `SwapDetails.tsx` — slippage floor and what is displayed versus sent.
- `packages/wallet-check/src/refresh.ts` and `market.ts` — polling, ordering and chart history.
- `packages/dex/src/fees.ts`, `contracts.ts` and `test/` — fee configuration and the local end-to-end tests.

See `SECURITY.md` for known limitations and how to report a problem.

## Deployments

There is one website package. The public beta (beta.error402.io) and the future main site are separate
deployments of builds from this repository (`npm run build` → `packages/wallet-check/dist/`), not separate code
folders.

## Licence

- Original code and documentation: MIT, see `LICENSE`.
- The error402 name and logo, and the brand asset files listed in `TRADEMARKS.md`, are **not** covered by MIT.
- Third-party components keep their own licences and notices: see `THIRD_PARTY_NOTICES.md` and `licenses/`. The
  Uniswap V2 contracts used by this project are GPL-3.0-or-later.
