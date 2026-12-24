// Sponsored swaps: a project pays error402's fee for everybody who swaps its coin, until its budget is used up.
// It pays for that fee and nothing else: the price in the pools and the network fee stay with the person who swaps, and
// nobody is ever paid out. So this service holds no wallet key, and there is nothing in it to run off with.
// Page and server share this file, so what a sponsor reads is what the server does. Money is in millionths of a dollar.
import { AVALANCHE_COINS } from '../../markets/src/kyber.js';
import { isFree } from '../../markets/src/fees.js';
import { label, type Coin } from '../../markets/src/types.js';

export const SPONSOR_API = '/api/sponsors', LOGO_API = `${SPONSOR_API}/logo`;
export const DOLLAR = 1_000_000;
/** What error402 keeps of a payment for running it, in basis points. The rest covers fees. */
export const CUT_BPS = 1000;
export const MIN_BUDGET = 100, MAX_BUDGET = 100_000, DAILY = [250, 500, 1000, 5000] as const, LOGO_SIZE = 96, MAX_LOGO = 40_000;
/** A fee is set aside this long while somebody confirms in their wallet. */
export const HOLD_MS = 5 * 60_000, DAY_MS = 86_400_000, SIGNED_MS = 10 * 60_000, REVIEW_MS = 30 * 60_000;
export const STABLES = { USDC: AVALANCHE_COINS.find(c => c.symbol === 'USDC')!.id, USDT: AVALANCHE_COINS.find(c => c.symbol === 'USDT')!.id } as const;
export type Stable = keyof typeof STABLES;
export type State = 'asked' | 'approved' | 'live' | 'paused' | 'refused';

/** What everybody may see. `left` is the fee money that is still there, `room` what this wallet can still swap today. */
export type Sponsor = { id: string; name: string; link: string; logo: string | null; coin: Coin; daily: number; left: number; room: number; example: boolean };
/** `top` and `other` are our normal fees, see markets/src/fees.ts. A sponsor pays the one that the swap would have had. */
export type Offer = { on: boolean; top: number; other: number; receiver: string | null; sponsors: Sponsor[] };
export const NO_OFFER: Offer = { on: false, top: 0, other: 0, receiver: null, sponsors: [] };
export type Wish = { coin: string; name: string; link: string; contact: string; logo: string | null; budget: number; daily: number; stable: Stable };
/** What the sponsor sees with its private link. */
export type Status = Omit<Sponsor, 'left' | 'room'> & { state: State; budget: number; stable: Stable; pool: number; used: number; volume: number; swaps: number; wallets: number; made: number; paid: string | null; receiver: string | null; wallet: string };
export type Request = Status & { key: string; contact: string };

export const feeOn = (value: number, bps: number): number => Math.max(1, Math.round(value * bps / 10_000));
export const poolOf = (paid: number): number => Math.floor(paid * (10_000 - CUT_BPS) / 10_000);
/** How much can be swapped with a budget in dollars. */
export const reach = (budget: number, bps: number): number => bps > 0 ? poolOf(budget * DOLLAR) / DOLLAR * 10_000 / bps : 0;
export const isKnown = (id: string): boolean => AVALANCHE_COINS.some(c => c.id === id);
/** The side whose price is certain. The sponsor's own coin only counts when it is one of the well-known ones itself. */
export const measured = (from: string, to: string): 'from' | 'to' | null => isKnown(from) ? 'from' : isKnown(to) ? 'to' : null;
/** Both directions count, so nobody is pushed to buy. The other coin has to be a well-known one, so a price exists. A swap that is free anyway uses no budget. */
export const covers = (s: Pick<Sponsor, 'coin'>, from: string, to: string): boolean => from !== to && !isFree(from, to) && (s.coin.id === from ? isKnown(to) : s.coin.id === to && isKnown(from));
export const sponsorFor = (list: Sponsor[], from: string, to: string): Sponsor | null => list.find(s => covers(s, from, to) && s.left > 0 && s.room > 0) ?? null;
/** The most this wallet can swap right now with the fee covered, in millionths of a dollar. */
export const most = (s: Pick<Sponsor, 'left' | 'room'>, bps: number): number => Math.min(s.room, bps > 0 ? Math.floor(s.left * 10_000 / bps) : 0);

export const cleanLink = (value: unknown): string | null => {
  if (typeof value !== 'string' || value.length > 120) return null;
  const text = value.trim(); let url: URL; try { url = new URL(/^[a-z]+:/i.test(text) ? text : `https://${text}`); } catch { return null; }
  return url.protocol === 'https:' && !url.username && !url.password && !url.port && /^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z][a-z0-9-]+$/i.test(url.hostname) ? url.origin + (url.pathname === '/' ? '' : url.pathname) : null;
};
/** Null when everything is fine, otherwise what is still missing, in plain words. */
export function wrongWish(w: Wish): string | null {
  if (!w.coin) return 'Choose the coin you want to sponsor.';
  if (label(w.name, 24).length < 2) return 'Enter the name people should see.';
  if (!cleanLink(w.link)) return 'Enter your website, for example yourproject.com.';
  if (label(w.contact, 80).length < 4) return 'Enter an email, Telegram or X name so we can reach you.';
  if (!Number.isInteger(w.budget) || w.budget < MIN_BUDGET || w.budget > MAX_BUDGET) return `Choose a budget from $${MIN_BUDGET} to $${MAX_BUDGET.toLocaleString('en-US')}, in whole dollars.`;
  if (!(DAILY as readonly number[]).includes(w.daily)) return 'Choose a daily limit.';
  return w.stable in STABLES ? null : 'Choose USDC or USDT.';
}

const signed = (site: string, wallet: string, at: number) => `This signature cannot move anything from your wallet.\n\nSite: ${site}\nWallet: ${wallet.toLowerCase()}\nTime: ${new Date(at).toISOString()}`;
/** The exact text the sponsor signs. The payment has to come from this same wallet, so nobody can claim someone else's. */
export const wishText = (site: string, wallet: string, w: Wish, symbol: string, at: number): string =>
  `error402 sponsored swaps\n\nPay the swap fee for everybody who swaps ${symbol}\nName: ${label(w.name, 24)}\nWebsite: ${cleanLink(w.link)}\nBudget: $${w.budget.toLocaleString('en-US')} in ${w.stable}, paid after approval, no refunds\nEach wallet: up to $${w.daily.toLocaleString('en-US')} of swaps a day\n\n${signed(site, wallet, at)}`;
export const reviewText = (site: string, wallet: string, at: number): string =>
  `error402 sponsored swaps\n\nShow me the sponsor requests and let me approve, refuse or pause them for ${REVIEW_MS / 60_000} minutes.\n\n${signed(site, wallet, at)}`;
