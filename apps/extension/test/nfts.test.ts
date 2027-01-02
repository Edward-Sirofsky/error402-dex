import { beforeEach, expect, it, vi } from 'vitest';
import { fromWords } from '../../wallet/src/core/phrase';
import type { Nft } from '../../wallet/src/net/nfts';
import { settle, wipeAll } from './browser';
// @ts-expect-error plain JavaScript, shared with build.mjs
import { manifest } from '../manifest.mjs';
const WORDS = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'.split(' '), ME = 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk', TO = 'DRpbCBMxVnDK7maPM5tGv6MvB3v1sRMC86PZ8okm21hy', MINT = '8K6CmU7u8JnQ6qSZcezpTuMXjoRA2W7bvSSERAkgs7HE';
const nft = (over: Partial<Nft> = {}): Nft => ({ key: `solana:${MINT}`, net: 'solana', kind: 'guarded', contract: MINT, id: '', program: null, amount: '1', name: 'Pikachu', group: 'Collector Crypt', about: null, traits: [], art: [], bait: false, stranger: false, ...over });
const open = async () => { vi.resetModules(); const p = await import('../src/wallet/password'); p.BY_PASSWORD.rounds = 50; const s = await import('../src/wallet/session'); await s.start(); await s.make(fromWords(WORDS), 'green Kettle 47 runs!', true); return { s, n: await import('../../wallet/src/state/nfts') }; };
const real = globalThis.fetch;
beforeEach(() => { vi.stubGlobal('fetch', real); vi.restoreAllMocks(); wipeAll(); });

it('hides junk and strangers’ gifts, and follows what the owner says about single ones', async () => {
  const asked: string[] = []; vi.stubGlobal('fetch', async (u: unknown) => { asked.push(String(u)); throw new Error('no network'); });
  const { n } = await open(), junk = nft({ key: 'solana:b', bait: true }), odd = nft({ key: 'avalanche:c', net: 'avalanche', stranger: true }), good = nft(); n.nfts.set({ solana: { list: [good, junk], cut: false, at: 1, error: null, busy: false }, avalanche: { list: [odd], cut: false, at: 1, error: null, busy: false } });
  const see = () => { const { shown, hidden } = n.shelves(); return [shown.map(x => x.key), hidden.map(x => x.key)]; }; expect(see()).toEqual([[good.key], ['solana:b', 'avalanche:c']]); n.choose(odd, true); n.choose(good, false); expect(see()).toEqual([['avalanche:c'], [good.key, 'solana:b']]);
  // Showing a stranger's NFT asks for its details at once.
  await vi.waitFor(() => expect(asked.some(u => u.includes('glacier'))).toBe(true));
  n.choose(good, true); n.choose(odd, false); expect(see()).toEqual([[good.key], ['solana:b', 'avalanche:c']]); expect(n.nfts.get().choice).toEqual({});
  n.gaveAway(good); expect(see()[0]).toEqual([]); const many = nft({ key: 'solana:m', amount: '3' }); n.nfts.set({ solana: { list: [many], cut: false, at: 1, error: null, busy: false } }); n.gaveAway(many); expect(n.shelves().shown[0]!.amount).toBe('2');
}, 20_000);
it('leaves nothing about the NFTs behind when the wallet is removed', async () => { const { s, n } = await open(); n.choose(nft(), false); expect(localStorage.getItem('402.nfts')).toContain(MINT); n.forgetNfts(); expect(n.nfts.get().choice).not.toEqual({}); await s.remove(); await settle(); n.forgetNfts(true); expect(localStorage.getItem('402.nfts')).toBeNull(); expect(localStorage.getItem('402.nfts.from')).toBeNull(); expect(n.nfts.get().choice).toEqual({}); });
it('never mixes up the lists of two wallets', async () => {
  const { s, n } = await open(); let answer: (r: Response) => void = () => {}; vi.stubGlobal('fetch', () => new Promise<Response>(ok => { answer = ok; })); const asked = n.refreshNfts('solana'); await settle(); s.session.set({ me: { ...s.session.get().me!, solana: TO } });
  answer(Response.json({ result: { items: [{ interface: 'V1_NFT', id: MINT, ownership: { owner: ME }, content: { metadata: { name: 'Old' } }, token_info: { decimals: 0 } }] } })); await asked; expect(n.nfts.get().solana.list).toEqual([]);
});
it('prepares a gift again after the owner said yes, and signs nothing when it changed', async () => {
  const { s } = await open(), pays = await import('../../wallet/src/state/pays'), { give } = await import('../../wallet/src/state/give'), way = { chain: 'solana' as const, give: { from: ME, to: TO, nft: nft() }, place: { source: MINT, rules: null, collection: null }, base64: '', blockhash: '', fee: 20_000n, opening: 5n, fresh: false }, ready = { nft: nft(), to: TO, fee: 20_005n, opening: 5n, most: false, warn: null, way };
  const send = vi.spyOn(pays.solanaPay, 'send').mockResolvedValue(undefined as never), prepare = vi.spyOn(pays.solanaGift, 'prepare'), keys = vi.fn();
  // What is prepared after the yes is built for real and read back, so a wrong one cannot get through. These are all wrong.
  const { buildGive } = await import('../../wallet/src/net/nft-solana'), HASH = MINT, built = (g: typeof way.give) => ({ ...way, give: g, base64: buildGive(g, way.place, HASH), blockhash: HASH });
  prepare.mockResolvedValue({ ...built(way.give), opening: 6n }); await expect(give(ready, null, keys)).rejects.toThrow('cost of this changed'); prepare.mockResolvedValue(built({ ...way.give, to: ME })); await expect(give(ready, null, keys)).rejects.toThrow('changed'); prepare.mockResolvedValue({ ...built({ ...way.give, to: ME }), give: way.give }); await expect(give(ready, null, keys)).rejects.toThrow('not built correctly'); expect(send).not.toHaveBeenCalled();
  prepare.mockResolvedValue(built(way.give)); const id = await give(ready, 'Sam', keys); expect(send).toHaveBeenCalledTimes(1); expect(send.mock.calls[0]![1]).toBe(id); const { log } = await import('../../wallet/src/state/log'); expect(log.get().list[0]).toMatchObject({ kind: 'send', title: 'Sent Pikachu', detail: 'To Sam', id, chain: 'solana' });
  // Asked for the password every time, and the owner closes the question: nothing is signed or sent.
  await s.setStrict(true); const again = give(ready, null, keys); await settle(); s.session.get().ask!.closed(); await expect(again).rejects.toMatchObject({ kind: 'closed' }); expect(send).toHaveBeenCalledTimes(1);
});
it('asks for no more than one website, and lists every server by name', () => {
  const m = manifest({ version: '1.0.0', test: false }) as { permissions: string[]; host_permissions: string[]; content_security_policy: { extension_pages: string } }, csp = m.content_security_policy.extension_pages; expect(m.permissions.sort()).toEqual(['alarms', 'storage']); expect(m.host_permissions).toEqual(['https://beta.error402.io/*']);
  for (const host of ['https://glacier-api.avax.network', 'https://api.routescan.io', 'https://ipfs.filebase.io', 'https://arweave.net', 'https://wsrv.nl']) expect(csp).toContain(host); expect(csp).toMatch(/script-src 'self'(?: 'wasm-unsafe-eval')?;/); expect(csp).not.toMatch(/unsafe-inline'[^;]*;[^]*script|'unsafe-eval'|\shttps:(?:\s|;)|\*(?!\.arweave\.net)/); expect(csp).not.toContain('localhost');
});
