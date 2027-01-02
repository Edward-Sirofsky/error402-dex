// The launch switch. What can be done with real money is decided by settings on the server, so nothing opens by accident
// with an ordinary release, and it can be opened or closed again without building the website anew.
import { isAddress } from 'viem';
import { isSolanaAddress } from './base58.js';
import { MAX_FEE_BPS, type ChainId, type Fee, type Rates } from './types.js';
export const LIVE_API = '/api/live';
export type PackNetwork = 'mainnet' | 'devnet';
export type Live = { swaps: Record<ChainId, boolean>; packs: Record<PackNetwork, boolean>; fees: { solana: Rates | null; avalanche: Rates | null }; /** Our server passes questions on to KyberSwap with a partner key. */ relay: boolean; /** Swaps are on, but KyberSwap does not want them used where this visitor is. */ barred: boolean; /** The 402 app can be had, so the website offers to connect it. */ app: boolean };
export type LiveSettings = {
  /** Which chains can be swapped on: "solana,avalanche". */
  LIVE_SWAPS?: string;
  /** Where real packs can be bought: "mainnet" costs real money, "devnet" uses test money. */
  LIVE_PACKS?: string;
  /** Our own fee, as "receiver:big coins:other coins". With one number it counts for both. Two stablecoins are always free. Off when not set. */
  AVALANCHE_FEE?: string;
  /** The same for Solana. The receiver is an ordinary wallet that holds an account for each coin in FEE_COINS; the page #fee-accounts opens them. */
  SOLANA_FEE?: string;
  /** "avalanche" lets projects pay our fee for the swaps of their coin. Only works together with AVALANCHE_FEE, whose wallet also receives their payments and approves them. */
  LIVE_SPONSORS?: string;
  /** "on" shows the 402 app in the list of wallets. Only set it once people can really get the app. */
  LIVE_APP?: string;
  /** Another server that lists the NFTs of a Solana wallet, in case Jupiter's stops answering. It may hold a key and never leaves the server. */
  SOLANA_NFTS?: string;
  /** Dollars somebody has to spend with real money before the Ember look opens. 10000 when not set. */
  EMBER_GOAL?: string;
  /** Country codes in which packs cannot be bought, such as "GB,NL". */
  PACKS_BLOCKED?: string;
  /** KyberSwap partner key. Only ever used on the server; pages just learn that there is one. */
  KYBERSWAP_KEY?: string;
  /** Collector Crypt partner key. Only ever used on the server. */
  COLLECTOR_CRYPT_KEY?: string;
};
export const CLOSED: Live = { swaps: { solana: false, avalanche: false }, packs: { mainnet: false, devnet: false }, fees: { solana: null, avalanche: null }, relay: false, barred: false, app: false };
/** Where KyberSwap does not offer its swaps, as its own help page says. It leaves out parts of some Ukrainian regions. An internet address
 * cannot tell those parts from the rest, so the whole region counts. */
const BARRED = new Set(['IR', 'KP', 'MM', 'CU', 'VE', 'BY', 'RU', 'VN', 'VG']), REGIONS = new Set(['43', '40', '14', '09', '65', '23']);
export type Place = { country: string | null; region: string | null };
/** Where a visitor is, as Cloudflare says. On another server nothing is known. */
export function placeOf(request: Request): Place { const cf = (request as { cf?: { regionCode?: unknown } }).cf, region = cf?.regionCode; return { country: request.headers.get('cf-ipcountry')?.toUpperCase() ?? null, region: typeof region === 'string' ? region.toUpperCase().replace(/^UA-/, '') : null }; }
export const isBarred = ({ country, region }: Place): boolean => !!country && (BARRED.has(country) || country === 'UA' && !!region && REGIONS.has(region));
const has = (list: string | undefined, word: string) => (list ?? '').toLowerCase().split(/[\s,]+/).includes(word);
function fee(text: string | undefined, valid: (address: string) => boolean): Fee | null {
  const [receiver = '', bps = ''] = (text ?? '').split(':').map(part => part.trim());
  return valid(receiver) && /^\d{1,3}$/.test(bps) && Number(bps) > 0 && Number(bps) <= MAX_FEE_BPS ? { receiver, bps: Number(bps) } : null;
}
const avalanche = (address: string) => isAddress(address);
function rates(text: string | undefined, valid: (address: string) => boolean): Rates | null {
  const [receiver = '', top = '', other = top, ...more] = (text ?? '').split(':'), one = (bps: string) => fee(`${receiver}:${bps}`, valid), low = one(top), high = one(other);
  return low && high && high.bps >= low.bps && !more.length ? { receiver: low.receiver, top: low.bps, other: high.bps } : null;
}
export const readLive = (set: LiveSettings): Live => ({
  swaps: { solana: has(set.LIVE_SWAPS, 'solana'), avalanche: has(set.LIVE_SWAPS, 'avalanche') }, packs: { mainnet: has(set.LIVE_PACKS, 'mainnet'), devnet: has(set.LIVE_PACKS, 'devnet') },
  fees: { solana: rates(set.SOLANA_FEE, isSolanaAddress), avalanche: rates(set.AVALANCHE_FEE, avalanche) }, relay: !!set.KYBERSWAP_KEY?.trim(), barred: false, app: has(set.LIVE_APP, 'on'),
});
export const sponsorsOpen = (set: LiveSettings): boolean => { const live = readLive(set); return has(set.LIVE_SPONSORS, 'avalanche') && live.swaps.avalanche && live.fees.avalanche !== null; };
/** What the website makes of the answer. Anything unexpected means closed. */
export function parseLive(raw: unknown): Live {
  const r = raw as Partial<Live> | null, on = (v: unknown) => v === true;
  const both = (f: Rates | null | undefined, valid: (address: string) => boolean): Rates | null => f && Number.isInteger(f.top) && Number.isInteger(f.other) ? rates(`${f.receiver}:${f.top}:${f.other}`, valid) : null;
  return { swaps: { solana: on(r?.swaps?.solana), avalanche: on(r?.swaps?.avalanche) }, packs: { mainnet: on(r?.packs?.mainnet), devnet: on(r?.packs?.devnet) },
    fees: { solana: both(r?.fees?.solana, isSolanaAddress), avalanche: both(r?.fees?.avalanche, avalanche) }, relay: on(r?.relay), barred: on(r?.barred), app: on(r?.app) };
}
/** The same switches for one visitor. */
export function liveFor(set: LiveSettings, place: Place): Live { const live = readLive(set); return live.swaps.avalanche && isBarred(place) ? { ...live, swaps: { ...live.swaps, avalanche: false }, barred: true } : live; }
export const liveApi = (settings: () => LiveSettings) => async (request: Request): Promise<Response | null> => new URL(request.url).pathname !== LIVE_API ? null
  : Response.json(liveFor(settings(), placeOf(request)), { headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
export const blockedIn = (settings: LiveSettings, country: string | null): boolean => !!country && has(settings.PACKS_BLOCKED, country.toLowerCase());
