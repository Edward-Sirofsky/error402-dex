# 402, the error402 wallet

A wallet for Android and iPhone. Its owner holds the keys: twelve recovery words are made on the phone, and nobody else ever
has them.

| Network | Hold, send, receive | Swap |
|---|---|---|
| Bitcoin, Ethereum | Yes | No |
| Solana, Avalanche | Yes | Yes, once `LIVE_SWAPS` is set on the website |
| zkSYS testnet | Test coins | On the website, approved in the app |

Packs, battles, gifts and agents are the pages of the website, shown inside the app in a frame that cannot reach the wallet.

## How the keys are kept

- The words follow the common standard (BIP39), so they also open in other wallets.
- They are sealed with XChaCha20-Poly1305. The key to that is wrapped twice: by the PIN (PBKDF2, 210,000 rounds) together
  with a secret in the phone's secure storage, and by the owner's face or finger when that is turned on.
- Wrong PINs are slowed down from the fifth try on, also after a restart.
- An open wallet only knows public addresses. Every payment asks for the face, finger or PIN again, and the keys are erased
  from memory afterwards.
- Screenshots are blocked where the words or the PIN are on the screen, and the list of open apps shows only the logo.
  Nothing of the wallet goes into a backup, and the words cannot be copied.
- Payments and swaps are checked against what is on the screen before they are signed, and tried out first where the network
  allows it.

## NFTs

The wallet page shows the NFTs of Solana, Avalanche and Ethereum, and each of them can be sent to somebody. Anybody can send an
NFT to anybody, so everything in one counts as written by a stranger:

- Names and texts are cleaned, and links in them are never shown as links. Pictures come through a picture service and details
  through an open archive or our own server, so its maker does not learn who looked at it.
- What looks like bait, and on Avalanche and Ethereum whatever a stranger put there, waits under "Hidden" without its picture and text.
- A gift is built here from what the network says about the NFT, read back, and tried out without sending. If more than this one
  NFT and the network fee would leave, or it would not arrive, nothing is signed.

## QR codes

The app makes and reads the links that other wallets use: BIP21 for Bitcoin, EIP-681 for Ethereum, Avalanche and zkSYS, and
Solana Pay for plain payments. A code only fills in the form. Links that ask for more than a payment are refused.

## Work on it

```
npm install
npm run web        # look at it in a browser, with a throwaway wallet only
npm test
npx tsc --noEmit
```

For Android you need Java 17 and the Android SDK:

```
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
```

A release is signed with your own key when `ERROR402_STORE` and `ERROR402_STORE_PASSWORD` are set. Without them it gets a
test signature, which is only good for trying it out. On Windows, long folder names can stop the build. Point
`externalNativeBuild.cmake.buildStagingDirectory` to a short folder then.

Before a new release, raise `version` and `android.versionCode` in `app.config.ts`. This puts the finished file on the website's
`/app` page, and the app tells people who have an older one:

```
node scripts/to-website.mjs android/app/build/outputs/apk/release/app-release.apk
```

An iPhone version needs a Mac with Xcode and CocoaPods. Open Xcode once, add your Apple ID under Settings > Accounts, plug in the
iPhone and unlock it:

```
./scripts/iphone.sh
```

With a free Apple ID the app opens for 7 days. It uses its own app ID then, because Apple would tie the real one to that account.
Giving it to other people needs a paid Apple developer account.

`EXPO_PUBLIC_TEST_SITE` points a development build at a copy of the website on your computer. Finished apps ignore it.
