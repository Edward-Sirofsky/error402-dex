# 402, the wallet in the browser

The [402 wallet](../wallet/README.md) as a Chrome extension. Its owner holds the keys: twelve recovery words are made in the
browser, and nobody else ever has them. The same words open the same wallet in the phone app.

| Network | Hold, send, receive | Swap |
|---|---|---|
| Bitcoin, Ethereum | Yes | No |
| Solana, Avalanche | Yes | Yes, when the website has them switched on |
| zkSYS testnet | Test coins | On the website, approved in the wallet |

There are no card packs and no agents in it. It connects to beta.error402.io and to no other website.

## How the keys are kept

- The words are sealed with XChaCha20-Poly1305 in the extension's own storage. The key comes from the password with PBKDF2-SHA512
  and 1,000,000 rounds. A browser has no security chip, so passwords that are easy to guess are refused.
- While the wallet is open, its key is in the browser's memory only, never on the disk. It is gone after 5, 15 or 60 minutes
  without use, when the wallet is locked, and when the browser closes. With "Ask every time" it is never kept at all.
- The recovery words, a new password and removing the wallet always ask for the password.
- Wrong passwords are slowed down from the fifth try on.
- Only the extension's own pages sign. They load no code from outside, and may only talk to the servers listed in `manifest.mjs`.

## The website and the wallet

`src/site.ts` runs on our website only and passes messages on, in the words of `packages/pair/src/near.ts`. The website can ask for
the public addresses, a swap, or a step on the test network. Every question opens the wallet's own window. For a swap the website
only names the coins and the amount: the wallet gets its own price, makes its own checks and asks its owner. It never signs something
the website made on a network with real money, and it never signs plain messages.

The window opens by itself, so a yes only counts after a moment in which nobody clicked. Fast clicking on the website can never
approve something that appears under the mouse.

NFTs work as in the phone app, see [there](../wallet/README.md#nfts).

## Where things are

The rules, networks and payments are those of the phone wallet (`apps/wallet/src/core`, `net` and `state`). `swap.mjs` puts the
browser's storage in the place of the phone's. Only the pages in `src/screens` are written for the browser.

## Work on it

```sh
npm ci --ignore-scripts
npm test
npx tsc --noEmit
npm run build          # dist: the version for the store
npm run build:test     # dist-test: also connects to a copy of the website on localhost:4020
```

To try it, open `chrome://extensions`, switch on Developer mode, choose "Load unpacked" and pick the folder.
