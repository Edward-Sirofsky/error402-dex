// The only place where a private key is used. It takes bytes and gives a signature back, and checks its own work.
import { ed25519 } from '@noble/curves/ed25519';
import { secp256k1 } from '@noble/curves/secp256k1';
import { keccak_256 } from '@noble/hashes/sha3';
import { bytesToHex, hexToBytes, recoverAddress, serializeTransaction, toHex, type Address, type Hex } from 'viem';
import { readTransaction, verify, writeTransaction } from '../../../../packages/markets/src/sol-message';
import { WalletError } from './device';
import { solanaAddress } from './keys';

export type EvmTransaction = { chainId: number; to: Address; data: Hex; value: bigint; gas: bigint; nonce: number; maxFeePerGas: bigint; maxPriorityFeePerGas: bigint };
export async function signEvm(tx: EvmTransaction, key: Uint8Array, owner: Address): Promise<{ raw: Hex; hash: Hex }> {
  const body = { type: 'eip1559', chainId: tx.chainId, to: tx.to, data: tx.data, value: tx.value, gas: tx.gas, nonce: tx.nonce, maxFeePerGas: tx.maxFeePerGas, maxPriorityFeePerGas: tx.maxPriorityFeePerGas } as const;
  const digest = keccak_256(hexToBytes(serializeTransaction(body))), s = secp256k1.sign(digest, key, { lowS: true });
  const signature = { r: toHex(s.r, { size: 32 }), s: toHex(s.s, { size: 32 }), yParity: s.recovery };
  if (await recoverAddress({ hash: digest, signature }) !== owner) throw new WalletError('The signature did not match your account, so nothing was sent.');
  const raw = serializeTransaction(body, signature); return { raw, hash: bytesToHex(keccak_256(hexToBytes(raw))) };
}
/** Puts our signature into a Solana transaction and leaves everything else exactly as it was. */
export function signSolana(base64: string, key: Uint8Array, owner: string): string {
  if (solanaAddress(key) !== owner) throw new WalletError('The key did not match your account, so nothing was signed.');
  const t = readTransaction(base64), at = t.parsed.keys.indexOf(owner); if (at < 0 || at >= t.parsed.signers) throw new WalletError('This transaction does not ask for your signature, so nothing was signed.');
  const signature = ed25519.sign(t.message, key); if (!verify(signature, t.message, owner)) throw new WalletError('The signature did not match your account, so nothing was sent.');
  return writeTransaction({ signatures: t.signatures.map((s, i) => i === at ? signature : s), message: t.message });
}
