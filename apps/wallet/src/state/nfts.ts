// The NFTs of this wallet, and which of them the owner wants to see. They are only asked for when somebody opens them.
import { SwapError } from '../../../../packages/markets/src/types';
import { avalancheNfts, ethereumNfts, NFT_NETS, solanaNfts, type Look, type Nft, type NftNet } from '../net/nfts';
import type { Hex } from 'viem';
import { addressOn, INFO, isEvm } from '../net/networks';
import { SITE } from '../net/site';
import { evmPay } from './pays';
import { session } from './session';
import { kept, store } from './store';

export type NftSide = { list: Nft[]; /** There are more than this. */ cut: boolean; at: number; error: string | null; busy: boolean };
const empty: NftSide = { list: [], cut: false, at: 0, error: null, busy: false }, none = (): Record<NftNet, NftSide> => ({ solana: empty, avalanche: empty, ethereum: empty }), HIDE = 'nfts', MOST = 400;
/** `choice`: what the owner decided for single NFTs, true to show it and false to hide it. It wins over our own guess. */
export const nfts = store<Record<NftNet, NftSide> & { choice: Record<string, boolean> }>({ ...none(), choice: kept.read<Record<string, boolean>>(HIDE, {}, v => typeof v === 'object' && !Array.isArray(v) && Object.values(v as object).every(x => typeof x === 'boolean')) });
/** Given away a moment ago. The lists need a minute to notice. */
const given = new Map<string, { until: number; was: string }>();
const left = (n: Nft): Nft[] => { const g = given.get(n.key); if (!g || g.until < Date.now() || g.was !== n.amount) return [n]; const rest = BigInt(n.amount) - 1n; return rest > 0n ? [{ ...n, amount: String(rest) }] : []; };
/** Kept apart until the owner says otherwise. */
export const doubtful = (n: Nft): boolean => n.bait || n.stranger;
export const isHidden = (n: Nft, choice: Record<string, boolean>): boolean => !(choice[n.key] ?? !doubtful(n));
export function shelves(s = nfts.get()): { shown: Nft[]; hidden: Nft[] } { const all = NFT_NETS.flatMap(n => s[n].list).flatMap(left), hide = (n: Nft) => isHidden(n, s.choice); return { shown: all.filter(n => !hide(n)), hidden: all.filter(hide) }; }
export function choose(n: Nft, show: boolean): void { const { [n.key]: _, ...rest } = nfts.get().choice, choice = Object.fromEntries([...Object.entries(rest), ...(show === !doubtful(n) ? [] : [[n.key, show] as const])].slice(-MOST)); kept.write(HIDE, choice); nfts.set({ choice });
  // The name and picture of a stranger's NFT were never asked for. Now the owner wants to see them.
  if (show && n.stranger) void Promise.resolve(asked[n.net]).then(() => refreshNfts(n.net)); }
export const gaveAway = (n: Nft): void => { given.set(n.key, { until: Date.now() + 240_000, was: n.amount }); nfts.set({}); };
/** Who signed a transaction never changes, so it is asked only once. */
const signers = (net: 'avalanche' | 'ethereum') => async (hashes: string[]): Promise<Map<string, string>> => {
  const place = `${HIDE}.from`, had = kept.read<Record<string, string>>(place, {}, v => typeof v === 'object' && !Array.isArray(v)), out = new Map(hashes.flatMap(h => typeof had[h] === 'string' ? [[h, had[h]] as const] : [])), open = hashes.filter(h => !out.has(h)); let next = 0; if (!open.length) return out;
  await Promise.all(Array.from({ length: 8 }, async () => { for (let h; (h = open[next++]);) { const t = await evmPay[net].client.getTransaction({ hash: h as Hex }).catch(() => null); if (t) out.set(h, t.from); } })); kept.write(place, Object.fromEntries([...Object.entries(had), ...out].slice(-MOST))); return out;
};
const asked: Partial<Record<NftNet, Promise<void>>> = {};
export function refreshNfts(net: NftNet): Promise<void> {
  return asked[net] ??= (async () => {
    const me = session.get().me; if (!me) return; const owner = addressOn(me, net), still = () => { const now = session.get().me; return !!now && addressOn(now, net) === owner; }; nfts.set({ [net]: { ...nfts.get()[net], busy: true } });
    const put = ({ list, cut }: Look, at: number, busy: boolean) => { if (still()) nfts.set({ [net]: { list: [...new Map(list.map(n => [n.key, n])).values()], cut, at, error: null, busy } }); }, had = nfts.get()[net].at;
    // The first look shows what is known so far. Later ones only replace the list when it is whole, so pictures never blink.
    try { const part = had ? undefined : (look: Look) => put(look, 1, true); put(net === 'solana' ? await solanaNfts(owner, fetch, SITE) : await (net === 'avalanche' ? avalancheNfts : ethereumNfts)(owner, { client: evmPay[net].client, site: SITE, part, signers: signers(net), wanted: key => nfts.get().choice[key] === true, friends: session.get().saved.filter(f => isEvm(f.chain)).map(f => f.address) }), Date.now(), false); }
    catch (error) { if (still()) nfts.set({ [net]: { ...nfts.get()[net], busy: false, error: error instanceof SwapError ? error.message : `Your NFTs on ${INFO[net].name} did not load.` } }); }
  })().finally(() => { delete asked[net]; });
}
/** `old`: how many milliseconds a list may be old before it is asked for again. */
export const lookNfts = (old = 60_000): Promise<unknown> => Promise.all(NFT_NETS.filter(n => Date.now() - nfts.get()[n].at > old).map(refreshNfts));
export const forgetNfts = (all = false): void => { given.clear(); if (all) { kept.drop(HIDE); kept.drop(`${HIDE}.from`); } nfts.set({ ...none(), ...(all ? { choice: {} } : {}) }); };
