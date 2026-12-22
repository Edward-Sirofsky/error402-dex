// Checks a pasted address, and recognises a pasted secret so that it is never stored or sent.
import { isAddress } from 'viem';
import type { Network } from './types.js';

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
/** Length in bytes of a base58 text, or -1 when it is not base58. */
function base58Length(text: string): number {
  if (!text || text.length > 100) return -1;
  const bytes: number[] = [];
  for (const letter of text) {
    let carry = ALPHABET.indexOf(letter); if (carry < 0) return -1;
    for (let i = 0; i < bytes.length; i++) { carry += bytes[i]! * 58; bytes[i] = carry & 255; carry >>= 8; }
    for (; carry; carry >>= 8) bytes.push(carry & 255);
  }
  return bytes.length + (text.match(/^1*/)![0].length);
}
export function looksSecret(value: string): boolean {
  const text = value.trim();
  return /^(0x)?[0-9a-f]{64}$/i.test(text) || /^\[[\d\s,]{60,}\]?$/.test(text) || text.split(/\s+/).length >= 12 || (/^\S{80,100}$/.test(text) && base58Length(text) === 64);
}
export function readAddress(value: string): { address: string; network: Network } | null {
  const text = value.trim();
  if (/^0x/i.test(text)) return isAddress(text) && !/^0x0{40}$/.test(text) ? { address: text, network: 'evm' } : null;
  return text.length >= 32 && text.length <= 44 && base58Length(text) === 32 && !/^1+$/.test(text) ? { address: text, network: 'solana' } : null;
}
export const shortAddress = (address: string) => `${address.slice(0, address.startsWith('0x') ? 6 : 4)}…${address.slice(-4)}`;
