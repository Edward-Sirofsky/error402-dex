// The extension shares its rules, networks and payments with the phone wallet and its swap engine with the website. This puts
// the browser's own parts where the phone's were, and makes sure every library comes from this folder's own list, so there is
// never a second copy of the cryptography.
import path from 'node:path'; import { fileURLToPath } from 'node:url';
export const here = path.dirname(fileURLToPath(import.meta.url));
const at = (...p) => path.resolve(here, ...p).replaceAll('\\', '/'), PARTS = new Map([
  [at('../wallet/src/state/session'), at('src/wallet/session.ts')],
  [at('../wallet/src/state/phone'), at('src/wallet/device.ts')],
  [at('../../packages/wallet-check/src/live/switch'), at('../wallet/src/net/switch.ts')],
]);
export const swapParts = () => ({ name: '402-parts', enforce: 'pre', resolveId(source, importer) { return importer && source.startsWith('.') ? PARTS.get(path.resolve(path.dirname(importer.split('?')[0]), source).replaceAll('\\', '/').replace(/\.(js|ts|tsx)$/, '')) ?? null : null; } });
export const LIBRARIES = ['react', 'react-dom', 'viem', 'qrcode-generator', '@noble/ciphers', '@noble/curves', '@noble/hashes', '@scure/base', '@scure/bip32', '@scure/bip39', '@scure/btc-signer'];
/** `test`: talks to a copy of the website on this computer, and is never packed for the store. */
export const constants = test => ({ __DEV__: JSON.stringify(test), 'process.env.EXPO_PUBLIC_TEST_SITE': JSON.stringify(test ? 'http://localhost:4020' : ''), 'process.env.EXPO_PUBLIC_TEST_SWAPS': '""', 'process.env.EXPO_PUBLIC_TEST_FEE': '""', 'import.meta.env.DEV': JSON.stringify(test) });
