// Checks an address somebody typed, pasted or scanned, before any money can go there.
import { ed25519 } from '@noble/curves/ed25519';
import { getAddress, isAddress } from 'viem';
import { decode58, isSolanaAddress } from '../../../../packages/markets/src/base58';
import { isBitcoin } from './bitcoin';
import { INFO, isEvm, type Net } from './networks';

export type Saved = { name: string; address: string; chain: Net };
export type Read = { address: string; problem: null } | { address: null; problem: string };
const no = (problem: string): Read => ({ address: null, problem });
export const isWallet = (address: string): boolean => { const raw = decode58(address); if (raw?.length !== 32) return false; try { ed25519.ExtendedPoint.fromHex(raw); return true; } catch { return false; } };
/** A plain address. Payment links are read in request.ts, which knows where in a link the receiver is. */
export function readAddress(text: string, net: Net): Read {
  const bare = text.trim(), { name } = INFO[net]; if (/^[a-z]+:/i.test(bare)) return no('This is a payment link, not an address.');
  if (!bare) return no('Enter an address.'); const evm = /^0x/i.test(bare), btc = !evm && isBitcoin(bare);
  if (isEvm(net)) {
    if (btc) return no(`This is a Bitcoin address, and this coin is on ${name}.`); if (isSolanaAddress(bare as unknown)) return no(`This is a Solana address, and this coin is on ${name}.`); if (/^[XP]-/i.test(bare)) return no('This is an address of another part of Avalanche. You need one that starts with 0x.');
    if (!/^0x[0-9a-fA-F]{40}$/.test(bare)) return no(`An address on ${name} starts with 0x and has 42 characters.`);
    // Mixed upper and lower case is a built-in check against typing mistakes.
    if (/[a-f]/.test(bare.slice(2)) && /[A-F]/.test(bare.slice(2)) && !isAddress(bare, { strict: true })) return no('There is a typing mistake in this address.');
    const address = getAddress(bare); return /^0x0{36}/.test(address) ? no('Nobody owns this address. Coins sent there are lost.') : { address, problem: null };
  }
  if (evm) return no(`This is an address for Ethereum or Avalanche, and this coin is on ${name}.`);
  if (net === 'bitcoin') {
    if (btc) return { address: /^bc1/i.test(bare) ? bare.toLowerCase() : bare, problem: null }; if (/^(tb1|bcrt1)/i.test(bare)) return no('This address is for the Bitcoin test network.');
    return no(isSolanaAddress(bare) ? 'This is a Solana address, and this coin is on Bitcoin.' : /^(bc1|[13])/i.test(bare) ? 'There is a typing mistake in this address, or a part of it is missing.' : 'This is not a Bitcoin address. Most of them start with bc1.');
  }
  if (btc) return no('This is a Bitcoin address, and this coin is on Solana.'); if (!isSolanaAddress(bare)) return no('This is not a complete Solana address.');
  return isWallet(bare) ? { address: bare, problem: null } : no('This address belongs to a program or a coin, not to a wallet. Ask for the wallet address.');
}
/** Splits an address into groups of four, so two of them can be compared by eye. */
export const groups = (address: string): string[] => { const head = address.startsWith('0x') ? ['0x'] : [], rest = address.slice(head.length * 2); return [...head, ...(rest.match(/.{1,4}/g) ?? [])]; };
export const short = (address: string): string => /^(0x|bc1)/.test(address) ? `${address.slice(0, 6)}…${address.slice(-4)}` : `${address.slice(0, 4)}…${address.slice(-4)}`;
/**
 * Thieves send tiny payments from addresses that look like one you use, hoping you copy theirs next time. This finds an
 * address that starts and ends like a known one without being it.
 */
export function lookalike(address: string, known: readonly string[]): string | null {
  const ends = (a: string) => { const body = a.startsWith('0x') ? a.slice(2).toLowerCase() : a.startsWith('bc1') ? a.slice(4) : a; return [body.slice(0, 4), body.slice(-4)] as const; }, [head, tail] = ends(address), same = (a: string) => a.startsWith('0x') ? a.toLowerCase() === address.toLowerCase() : a === address;
  if (known.some(same)) return null; return known.find(k => { const [h, t] = ends(k); return h === head && t === tail || h === head && t.slice(-3) === tail.slice(-3) || h.slice(0, 3) === head.slice(0, 3) && t === tail; }) ?? null;
}
