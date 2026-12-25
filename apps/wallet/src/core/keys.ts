// From the seed to one account on each network, along the same paths as MetaMask, Core, Phantom and most Bitcoin wallets. So the phrase also opens
// the same accounts there, and nobody depends on this app to reach their coins.
import { ed25519 } from '@noble/curves/ed25519';
import { secp256k1 } from '@noble/curves/secp256k1';
import { hmac } from '@noble/hashes/hmac';
import { sha512 } from '@noble/hashes/sha2';
import { keccak_256 } from '@noble/hashes/sha3';
import { HDKey } from '@scure/bip32';
import { p2wpkh } from '@scure/btc-signer';
import { getAddress, type Address } from 'viem';
import { encode58 } from '../../../../packages/markets/src/base58';
import { wipe } from './device';

/** Ethereum, Avalanche and zkSYS share one account, as in every other wallet. */
export const PATHS = { evm: "m/44'/60'/0'/0/0", solana: "m/44'/501'/0'/0'", bitcoin: "m/84'/0'/0'/0/0" } as const;
export type Addresses = { evm: Address; solana: string; bitcoin: string };
export type Keys = { evm: Uint8Array; solana: Uint8Array; bitcoin: Uint8Array; addresses: Addresses; wipe: () => void };

/** SLIP-0010 for Ed25519, where every step is a hardened one. */
export function solanaKey(seed: Uint8Array, path: string = PATHS.solana): Uint8Array {
  let node = hmac(sha512, Uint8Array.from('ed25519 seed', c => c.charCodeAt(0)), seed);
  for (const step of path.split('/').slice(1)) {
    if (!/^\d+'$/.test(step)) throw new Error('Only hardened steps are possible here.');
    const index = (parseInt(step, 10) | 0x80000000) >>> 0, data = new Uint8Array(37); data.set(node.subarray(0, 32), 1); new DataView(data.buffer).setUint32(33, index);
    const next = hmac(sha512, node.subarray(32), data); wipe(node, data); node = next;
  }
  const key = node.slice(0, 32); wipe(node); return key;
}
export function evmAddress(key: Uint8Array): Address { const point = secp256k1.getPublicKey(key, false).subarray(1); return getAddress(`0x${Array.from(keccak_256(point).subarray(12), b => b.toString(16).padStart(2, '0')).join('')}`); }
/** The modern kind that starts with bc1q. It has the lowest fees and a check against typing mistakes. */
export const bitcoinAddress = (key: Uint8Array): string => p2wpkh(secp256k1.getPublicKey(key, true)).address!;
export const solanaAddress = (key: Uint8Array): string => encode58(ed25519.getPublicKey(key));
/** Makes the keys and wipes the seed. The keys must be wiped by whoever asked for them. */
export function keysFrom(seed: Uint8Array): Keys {
  const root = HDKey.fromMasterSeed(seed), one = root.derive(PATHS.evm), two = root.derive(PATHS.bitcoin), evm = one.privateKey!.slice(), bitcoin = two.privateKey!.slice(), solana = solanaKey(seed);
  root.wipePrivateData(); one.wipePrivateData(); two.wipePrivateData(); wipe(seed);
  return { evm, solana, bitcoin, addresses: { evm: evmAddress(evm), solana: solanaAddress(solana), bitcoin: bitcoinAddress(bitcoin) }, wipe: () => wipe(evm, solana, bitcoin) };
}
