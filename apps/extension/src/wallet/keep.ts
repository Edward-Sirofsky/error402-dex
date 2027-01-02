// Names and shapes that the wallet's page and the service worker share. No secrets and no cryptography in here.
import type { Addresses } from '../../../wallet/src/core/keys';
export const OPEN = 'open', LOCK_ALARM = 'lock', SITES_KEY = '402.sites';
/** In the browser's memory while the wallet is open. */
export type Open = { /** Null when every payment asks for the password. */ key: string | null; me: Addresses; until: number };
export const clean = (v: unknown, now = Date.now()): Open | null => { const o = v as Open | undefined; return o && (o.key === null || typeof o.key === 'string' && /^[0-9a-f]{64}$/.test(o.key)) && typeof o.until === 'number' && o.until > now && typeof o.me?.evm === 'string' && typeof o.me.solana === 'string' && typeof o.me.bitcoin === 'string' ? o : null; };
/** Websites that may see the addresses, with the addresses they were shown. */
export type Sites = Record<string, { evm: string; solana: string; at: number }>;
