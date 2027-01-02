import { describe, expect, it } from 'vitest';
import { randomBytes } from 'node:crypto';
import { decodeFunctionData, erc721Abi, parseAbi, type Address } from 'viem';
import { decode58, encode58, toBase64 } from '../../../packages/markets/src/base58';
import { PROGRAM, readTransaction, tokenAccount } from '../../../packages/markets/src/sol-message';
import { evmAddress, solanaAddress } from '../src/core/keys';
import { evmPayments } from '../src/net/evm';
import { askSolana, avalancheNfts, details, ethereumNfts, ipfsPath, looksLikeBait, many, nftPage, pictures, readAsset, solanaNfts, tidy, type Nft } from '../src/net/nfts';
import { buildGive, checkGive, GIVE_FEE, METADATA, papers, readCore, readPapers, solanaGifts, type Give, type Place } from '../src/net/nft-solana';
import { compile } from '../src/net/solana-tx';

const fresh = () => solanaAddress(new Uint8Array(randomBytes(32))), me = fresh(), friend = fresh(), mint = fresh(), rules = fresh(), hash = encode58(new Uint8Array(randomBytes(32))), CARDS = 'CCryptWBYktukHDQ2vHGtVcmtjXxYzvw8XNVY64YN2Yf', CORE = 'CoREENxT6tW1HoK8ypY1SxRMZTcVPm7R94rH4PZNhX7d';
const evm = evmAddress(new Uint8Array(randomBytes(32))), them = evmAddress(new Uint8Array(randomBytes(32))), thief = evmAddress(new Uint8Array(randomBytes(32))), place721 = '0x54C800d2331E10467143911aabCa092d68bF4166';
const plain = { kind: 'plain' as const, name: 'Mad Lad #1', group: 'Mad Lads', about: 'A lad.', traits: [] as Nft['traits'], amount: '1' };

describe('reading what strangers write', () => {
  it('takes out everything that cannot be seen or that turns the text around', () => { expect(tidy('a\u202Egnp.exe\u200b\u0000 b\n\n c', 50)).toBe('agnp.exe b c'); expect(tidy('x'.repeat(900), 90)).toHaveLength(90); expect([...tidy('👩‍🚀'.repeat(50), 10)].length).toBeLessThanOrEqual(10); for (const v of [null, undefined, {}, [], true, () => 1]) expect(tidy(v, 9)).toBe(''); expect(many('1')).toBe('1'); expect(many('1' + '0'.repeat(40))).toBe('999+'); });
  it('keeps bait apart', () => {
    for (const name of ['$5000 USDC', 'claim at evmlab.cc', 'evmentry.com', '𝒆𝒗𝒎𝒆𝒏𝒕𝒓𝒚.𝒄𝒐𝒎', 'evmentry,com', 'evmentry‚com', 'ZKFAIR AIRDROP #9772', 'Exclusive Voucher', 'USDС Reward', 'Сlaim now', 'Congratulations', 'Free mint', '...', '·', 'Gift #12', 'jup-event . com', 'Scan me']) expect(looksLikeBait({ ...plain, name }), name).toBe(true);
    for (const about of ['You were chosen! Connect your wallet to get it', 'Visit our site to unlock 300 JUP', 'Scan the QR on the picture', 'Claim your allocation before it ends']) expect(looksLikeBait({ ...plain, about }), about).toBe(true);
    for (const name of ['Mad Lad #1', 'DeGod #42', '2025 #020 Pikachu PSA 10 Japanese M-P Promo Pokemon', 'vitalik.eth', 'Dokyo', 'Claire de Lune', 'Okay Bear #3', 'CryptoPunk #7804', 'Élodie №4', 'ワンピース #7']) expect(looksLikeBait({ ...plain, name }), name).toBe(false);
    expect(looksLikeBait({ ...plain, kind: 'compressed' })).toBe(true); expect(looksLikeBait({ ...plain, amount: '100000000' })).toBe(true);
  });
  it('shows pictures only through the picture service, never from the maker', () => {
    const cid = 'bafybeiaw2mnp3iqacm3f7wyxuhtrcuhozvxiz52jzzi6dlwt4j7tuxpw2u', all = pictures(['https://evil.example/track.png?me=1', `ipfs://${cid}/1.png`, `https://${cid}.ipfs.nftstorage.link/2.png`, 'ar://' + 'a'.repeat(43)], 420); expect(all.length).toBe(5); for (const u of all) expect(u).toMatch(/^https:\/\/wsrv\.nl\/\?url=https%3A%2F%2F[^&]+&w=420&h=420&fit=inside&we&output=webp$/);
    for (const bad of ['http://a.com/1.png', 'javascript:alert(1)', 'file:///a', 'https://a.com/"onerror=x', 'data:text/html,<script>', 'https://127.0.0.1/a.png', `https://a.com/${'x'.repeat(1500)}`, '']) expect(pictures([bad], 420), bad).toEqual([]); const svg = 'data:image/svg+xml;base64,AAAA'; expect(pictures([svg], 420)).toEqual([svg]); expect(pictures([svg], 420, false)).toEqual([]);
    expect(ipfsPath(`ipfs://ipfs/${cid}/My Cat #3.png`)).toBe(`${cid}/My%20Cat%20%233.png`); expect(pictures(['https://a.com/My Cat.png'], 9)[0]).toContain(encodeURIComponent('https://a.com/My%20Cat.png')); expect(ipfsPath(`https://some.gate/ipfs/${cid}?x=1`)).toBe(cid); expect(ipfsPath('https://a.com/1')).toBeNull();
  });
  it('reads one entry of the Solana list, and only when it is an NFT of this wallet', () => {
    const a = { interface: 'ProgrammableNFT', id: mint, content: { links: { image: 'https://a.com/1.png' }, files: [{ uri: 'https://a.com/2.mp4', mime: 'video/mp4' }], metadata: { name: 'Reward card', attributes: [{ trait_type: 'Year', value: 2025 }, { trait_type: 'Set Url', value: 'https://www.psacard.com/x' }] } }, grouping: [{ group_key: 'collection', group_value: CARDS, verified: true, collection_metadata: { name: 'Collector Crypt' } }], ownership: { owner: me }, token_info: { decimals: 0, supply: 1, token_program: PROGRAM.token } };
    expect(readAsset(a, me)).toMatchObject({ key: `solana:${mint}`, kind: 'guarded', program: PROGRAM.token, name: 'Reward card', group: 'Collector Crypt', traits: [{ name: 'Year', value: '2025' }], art: ['https://a.com/1.png'], bait: false });
    // The name of the real collection helps nobody who does not have its address, and an unproven address does not count either.
    expect(readAsset({ ...a, grouping: [{ ...a.grouping[0]!, group_value: friend }] }, me)!.bait).toBe(true); expect(readAsset({ ...a, grouping: [{ ...a.grouping[0]!, verified: false }] }, me)!.bait).toBe(true); expect(readAsset({ ...a, compression: { compressed: true } } as never, me)).toMatchObject({ kind: 'compressed', bait: true });
    for (const bad of [{ ...a, ownership: { owner: friend } }, { ...a, burnt: true }, { ...a, id: '../x' }, { ...a, interface: 'FungibleToken' }, { ...a, token_info: { decimals: 6 } }, { ...a, token_info: { decimals: 0, supply: 50 } }, null]) expect(readAsset(bad as never, me)).toBeNull();
  });
  it('asks our own server when the list does not answer, and says so when neither does', async () => {
    const calls: string[] = [], get = (async (u: string) => { calls.push(u); if (u.startsWith('https://site')) return Response.json({ result: { items: [] } }); throw new Error('CORS'); }) as typeof fetch; expect(await solanaNfts(me, get, 'https://site', 'https://list')).toEqual({ list: [], cut: false }); expect(calls).toEqual(['https://list', `https://site/api/nft?owner=${me}`]);
    calls.length = 0; await askSolana(me, mint, get, 'https://site', null); expect(calls).toEqual([`https://site/api/nft?owner=${me}&mint=${mint}`]); await expect(solanaNfts(me, (async () => Response.json({ error: 1 })) as never, 'https://site', null)).rejects.toThrow('Solana did not load');
  });
  it('never calls a maker’s website itself', async () => {
    const calls: string[] = [], get = (async (u: string) => { calls.push(u); return Response.json({ name: 'x' }); }) as typeof fetch; await details('https://maker.example/1?w=2', get, 'https://site'); expect(calls).toEqual(['https://site/api/nft?u=https%3A%2F%2Fmaker.example%2F1%3Fw%3D2']); calls.length = 0; for (const bad of ['http://maker.example', 'javascript:1', 'ftp://x', '']) expect(await details(bad, get, 'https://site')).toBeNull(); expect(calls).toEqual([]);
    expect(await details('data:application/json;base64,' + btoa('{"name":"y"}'), get)).toEqual({ name: 'y' }); expect(await details('data:application/json,%7Bbroken', get)).toBeNull(); expect(calls).toEqual([]);
  });
  it('opens the network’s own explorer and nothing an NFT brings along', () => { expect(nftPage({ net: 'solana', contract: mint, id: '' } as Nft)).toBe(`https://solscan.io/token/${mint}`); expect(nftPage({ net: 'avalanche', contract: place721, id: '7' } as Nft)).toMatch(/^https:\/\/snowtrace\.io\//); expect(nftPage({ net: 'ethereum', contract: place721, id: '7' } as Nft)).toMatch(/^https:\/\/etherscan\.io\//); });
});

describe('who sent it', () => {
  const held = (n: number, contract = place721) => ({ address: contract, tokenId: String(n), name: 'Cards', tokenUri: 'https://maker.example/' + n, balance: '1', metadata: { name: `Card ${n}` } }), tx = (n: number) => '0x' + String(n).padStart(64, '0');
  const get = (calls: string[]) => (async (u: string) => { calls.push(u); if (u.includes('balances:listErc721')) return Response.json({ erc721TokenBalances: [1, 2, 3, 4].map(n => held(n)) }); if (u.includes('balances:listErc1155')) return Response.json({ erc1155TokenBalances: [] }); if (u.includes('transactions:listErc721')) return Response.json({ transactions: [1, 2, 3].map(n => ({ txHash: tx(n), from: { address: evm }, to: { address: evm }, erc721Token: { address: place721, tokenId: String(n) } })) }); return Response.json({ name: 'told', image: 'https://maker.example/p.png' }); }) as typeof fetch;
  it('keeps what strangers put here apart, whatever its own history claims', async () => {
    const calls: string[] = [], signers = async (hashes: string[]) => new Map(hashes.map(h => [h, h === tx(1) ? evm : h === tx(2) ? them : thief])), look = await avalancheNfts(evm, { client: {} as never, get: get(calls), site: 'https://site', signers, friends: [them.toLowerCase()] });
    // 1 came by the owner's own hand, 2 from a friend, 3 from a stranger, and nobody knows about 4. Every one of them says it was sent by the owner.
    expect(look.list.map(n => [n.id, n.stranger])).toEqual([['1', false], ['2', false], ['3', true], ['4', false]]); expect(calls.some(u => u.startsWith('https://maker'))).toBe(false); expect(calls.some(u => decodeURIComponent(u).includes('maker.example/3'))).toBe(false);
  });
  it('asks for the details of a stranger’s NFT only after the owner wants to see it', async () => {
    const bare = (calls: string[]) => (async (u: string) => { const r = await get(calls)(u); if (!u.includes('balances:listErc721')) return r; const b = await r.json() as { erc721TokenBalances: object[] }; return Response.json({ erc721TokenBalances: b.erc721TokenBalances.map(x => ({ ...x, metadata: undefined })) }); }) as typeof fetch;
    const look = async (wanted?: (key: string) => boolean) => { const calls: string[] = [], l = await avalancheNfts(evm, { client: {} as never, get: bare(calls), site: 'https://site', signers: async h => new Map(h.map(x => [x, thief])), friends: [], ...(wanted && { wanted }) }); return { asked: calls.map(u => /maker\.example\/(\d)/.exec(decodeURIComponent(u))?.[1]).filter(Boolean), three: l.list.find(n => n.id === '3')! }; };
    const before = await look(); expect(before.asked).toEqual(['4']); expect(before.three.art).toEqual([]); const after = await look(key => key === before.three.key); expect(after.asked.sort()).toEqual(['3', '4']); expect(after.three).toMatchObject({ name: 'told', stranger: true }); expect(after.three.art).toHaveLength(1);
  });
  it('still shows the list when that question fails', async () => { const look = await avalancheNfts(evm, { client: {} as never, get: get([]), site: 'https://site', signers: async () => { throw new Error('x'); } }); expect(look.list).toHaveLength(4); expect(look.list.every(n => !n.stranger)).toBe(true); });
  it('skips entries that are not what they should be', async () => { const odd = (async (u: string) => u.includes('erc721-holdings') ? Response.json({ items: [{ tokenAddress: 'javascript:1', tokenId: '1' }, { tokenAddress: place721, tokenId: '1e9' }, { tokenAddress: place721, tokenId: '5', collectionName: 'Fine' }, null] }) : Response.json({ items: [] })) as typeof fetch, client = { multicall: async ({ contracts }: { contracts: unknown[] }) => contracts.map(() => ({ status: 'failure' })) }; const look = await ethereumNfts(evm, { client: client as never, get: odd }); expect(look.list.map(n => n.id)).toEqual(['5']); expect(look.list[0]!.name).toBe('Fine #5'); });
});

/** The papers of an NFT as the network keeps them. */
function paper({ of = mint, kind = 4 as number | null, rule = rules as string | null, name = 'Card' } = {}) {
  const t = new TextEncoder(), u32 = (n: number) => Uint8Array.of(n & 255, n >> 8 & 255, n >> 16 & 255, n >> 24 & 255), str = (s: string) => [...u32(t.encode(s).length), ...t.encode(s)];
  return Uint8Array.from([4, ...decode58(friend)!, ...decode58(of)!, ...str(name), ...str('C'), ...str('https://a.com'), 0, 0, 1, ...u32(1), ...decode58(friend)!, 1, 100, 0, 1, 1, 255, ...(kind === null ? [0] : [1, kind]), 1, 1, ...decode58(CARDS)!, 0, 0, ...(rule ? [1, 0, 1, ...decode58(rule)!] : [0]), ...new Uint8Array(60)]);
}
const give = (kind: Nft['kind'] = 'plain', program: string | null = PROGRAM.token): Give => ({ from: me, to: friend, nft: { kind, contract: mint, program, name: 'Card' } });
describe('giving an NFT away on Solana', () => {
  const at: Place = { source: tokenAccount(me, mint), rules, collection: null };
  it.each([['plain'], ['guarded'], ['core']] as const)('builds a gift (%s) that reads back as exactly that, and notices every change', kind => {
    const g = give(kind, kind === 'core' ? null : PROGRAM.token), p = kind === 'core' ? { source: mint, rules: null, collection: CARDS } : at, base64 = buildGive(g, p, hash), t = readTransaction(base64); expect(checkGive(base64, g, p).blockhash).toBe(hash); expect(t.parsed.payer).toBe(me); expect(t.signatures).toHaveLength(1);
    for (const [wrong, where] of [[{ ...g, to: me }, p], [{ ...g, from: friend }, p], [{ ...g, nft: { ...g.nft, contract: rules } }, p], [{ ...g, nft: { ...g.nft, kind: kind === 'plain' ? 'guarded' as const : 'plain' as const, program: PROGRAM.token } }, p], [g, { ...p, source: friend, collection: me }]] as [Give, Place][]) expect(() => checkGive(base64, wrong, where)).toThrow('not built correctly');
    const more = compile(me, [...t.parsed.instructions.map(i => ({ program: i.program, keys: i.accounts.map(address => ({ address, signer: address === me, writable: t.parsed.writable.includes(address) })), data: i.data })), { program: PROGRAM.system, keys: [{ address: me, signer: true, writable: true }, { address: friend, writable: true }], data: Uint8Array.of(2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0) }], hash); expect(() => checkGive(more, g, p)).toThrow('not built correctly');
  });
  it('reads the papers of an NFT, and refuses what does not fit', () => {
    const a = (data: Uint8Array, owner = METADATA) => ({ lamports: 1n, owner, data }); expect(readPapers(a(paper()), mint)).toEqual({ guarded: true, rules }); expect(readPapers(a(paper({ rule: null })), mint)).toEqual({ guarded: true, rules: null }); expect(readPapers(a(paper({ kind: 0 })), mint)).toMatchObject({ guarded: false }); expect(readPapers(a(paper({ kind: null })), mint)).toMatchObject({ guarded: false }); expect(readPapers(null, mint)).toEqual({ guarded: false, rules: null });
    for (const bad of [a(paper({ of: friend })), a(paper(), PROGRAM.token), a(Uint8Array.of(4, 1)), a(paper().slice(0, 70)), a(Uint8Array.from([...paper().slice(0, 65), 255, 255, 255, 255]))]) expect(() => readPapers(bad, mint)).toThrow('could not be read'); expect(readCore({ lamports: 1n, owner: PROGRAM.token, data: new Uint8Array(80) })).toBeNull();
  });
  /** A pretend network that hands NFTs over, or cheats when told to. */
  const u64 = (d: Uint8Array, n: bigint, i: number) => new DataView(d.buffer).setBigUint64(i, n, true);
  const network = ({ kind = 'guarded' as 'plain' | 'guarded' | 'core', open = false, error = null as unknown, take = 0n, mine = me, to = friend, arrives = true, takes = 1n, cost = 2_039_280n, supply = 1n, decimals = 0, receiver = PROGRAM.system as string | null, sol = 50_000_000n } = {}) => {
    const token = (who: string, n: bigint) => { const d = new Uint8Array(165); d.set(decode58(mint)!, 0); d.set(decode58(who)!, 32); u64(d, n, 64); d[108] = 1; return { lamports: 2_039_280, owner: PROGRAM.token, data: [toBase64(d), 'base64'] }; }, box = (owner: string, lamports: bigint, d = new Uint8Array()) => ({ lamports: Number(lamports), owner, data: [toBase64(d), 'base64'] }), core = (who: string) => box(CORE, 3n, Uint8Array.from([1, ...decode58(who)!, 2, ...decode58(CARDS)!, ...new Uint8Array(20)]));
    const source = tokenAccount(mine, mint), target = tokenAccount(to, mint), m = new Uint8Array(82); u64(m, supply, 36); m[44] = decimals; m[45] = 1; const calls: string[] = [], state = new Map<string, unknown>([[me, box(PROGRAM.system, sol)], ...(receiver ? [[friend, box(receiver, 5n)] as [string, unknown]] : []), ...(kind === 'core' ? [[mint, core(mine)] as [string, unknown]] : [[source, token(mine, 1n)], [mint, box(PROGRAM.token, 1n, m)], [papers(mint), box(METADATA, 1n, paper(kind === 'plain' ? { kind: 0, rule: null } : {}))], ...(open ? [[target, token(friend, 0n)] as [string, unknown]] : [])] as [string, unknown][])]);
    const get = (async (_: string, init: RequestInit) => { const { method, params } = JSON.parse(init.body as string) as { method: string; params: any[] }; calls.push(method); const say = (result: unknown) => Response.json({ result });
      if (method === 'getLatestBlockhash') return say({ value: { blockhash: hash } }); if (method === 'getMultipleAccounts') return say({ value: (params[0] as string[]).map(a => state.get(a) ?? null) }); if (method === 'getTokenAccountsByOwner') return say({ value: [] });
      if (method === 'simulateTransaction') { const watched = params[1].accounts.addresses as string[], opened = kind === 'core' || open ? 0n : cost; return say({ context: { slot: 1 }, value: { err: error, logs: [], accounts: watched.map((a, i) => i === 0 ? box(PROGRAM.system, sol - GIVE_FEE - opened - take) : i === 1 ? kind === 'core' ? core(arrives ? friend : me) : token(me, 1n - takes) : a === target ? arrives ? token(friend, 1n) : null : null) } }); } throw new Error(method); }) as typeof fetch;
    return { calls, api: solanaGifts('https://node', get, 'https://site', 'https://list') };
  };
  it.each([['plain'], ['guarded'], ['core']] as const)('prepares a gift (%s), says what it costs, and sends nothing', async kind => {
    const n = network({ kind }), r = await n.api.prepare(give(kind === 'core' ? 'core' : 'plain', kind === 'core' ? null : PROGRAM.token)); expect([r.fee, r.opening, r.fresh]).toEqual([GIVE_FEE, kind === 'core' ? 0n : 2_039_280n, false]);
    // The list said "plain". Its papers on the network decide.
    expect(r.give.nft.kind).toBe(kind); expect(r.place.rules).toBe(kind === 'guarded' ? rules : null); expect(() => checkGive(r.base64, r.give, r.place)).not.toThrow(); expect(n.calls).not.toContain('sendTransaction');
  });
  it('stops when the test run shows anything else', async () => {
    const no = (o: Parameters<typeof network>[0], text: string, g = give()) => expect(network(o).api.prepare(g)).rejects.toThrow(text);
    await no({ take: 1n }, 'more would leave'); await no({ cost: 20_000_000n }, 'more would leave'); await no({ arrives: false }, 'more would leave'); await no({ arrives: false, cost: 0n }, 'would not arrive'); await no({ takes: 0n }, 'would not arrive'); await no({ kind: 'core', arrives: false }, 'would not arrive', give('core', null)); await no({ error: { InstructionError: [2, 'x'] } }, 'test run failed');
    await no({ mine: friend }, 'no longer in this wallet'); await no({ kind: 'core', mine: friend }, 'no longer in this wallet', give('core', null)); await no({ supply: 1000n }, 'coin and not an NFT'); await no({ decimals: 6 }, 'coin and not an NFT'); await no({ receiver: PROGRAM.token }, 'not to a wallet'); await no({ sol: 10n }, 'little SOL');
    await no({}, 'own address', { ...give(), to: me }); await no({}, 'cannot send this kind', give('compressed', null)); expect((await network({ receiver: null }).api.prepare(give())).fresh).toBe(true);
  });
});

describe('giving an NFT away on Ethereum and Avalanche', () => {
  const MANY = parseAbi(['function safeTransferFrom(address from, address to, uint256 id, uint256 amount, bytes data)']);
  const api = (over: object = {}) => evmPayments('avalanche', { estimateFeesPerGas: async () => ({ maxFeePerGas: 30_000_000_000n, maxPriorityFeePerGas: 1n }), getBalance: async () => 10n ** 18n, readContract: async ({ functionName }: { functionName: string }) => functionName === 'ownerOf' ? evm : 2n, getCode: async () => undefined, getTransactionCount: async () => 3, call: async () => ({}), estimateGas: async () => 80_000n, ...over } as never);
  const g = { from: evm, to: them, contract: place721.toLowerCase(), id: '42', kind: 'erc721' as const };
  it('asks for exactly this one handover, and never for a payment or a permission', async () => {
    const a = await api().give(g); expect([a.tx.to, a.tx.value, a.tx.chainId, a.tx.gas, a.fee]).toEqual([place721, 0n, 43114, 100_000n, 100_000n * 30_000_000_000n]); expect(decodeFunctionData({ abi: erc721Abi, data: a.tx.data })).toEqual({ functionName: 'safeTransferFrom', args: [evm, them, 42n] });
    const b = await api().give({ ...g, kind: 'erc1155' }); expect(decodeFunctionData({ abi: MANY, data: b.tx.data })).toEqual({ functionName: 'safeTransferFrom', args: [evm, them, 42n, 1n, '0x'] }); expect(b.tx.value).toBe(0n);
  });
  it('stops before signing when something is off', async () => {
    const no = (over: object, text: string, x: Parameters<ReturnType<typeof api>['give']>[0] = g) => expect(api(over).give(x)).rejects.toThrow(text);
    await no({ readContract: async () => thief }, 'no longer in this wallet'); await no({ readContract: async () => 0n }, 'no longer in this wallet', { ...g, kind: 'erc1155' }); await no({ readContract: async () => { throw new Error('execution reverted'); } }, 'no longer in this wallet'); await no({ call: async () => { throw new Error('execution reverted'); } }, 'test run failed'); await no({ estimateGas: async () => 2_000_000n }, 'too much network fee'); await no({ getBalance: async () => 5n }, 'little more AVAX');
    await no({}, 'lost there', { ...g, to: place721 as Address }); await no({}, 'own address', { ...g, to: evm }); await no({ getCode: async () => { throw new Error('down'); } }, 'did not answer'); await no({ estimateFeesPerGas: async () => ({ maxFeePerGas: 10n ** 13n, maxPriorityFeePerGas: 1n }) }, 'more expensive');
    expect(await api({ getCode: async () => '0x60', getTransactionCount: async () => 0 }).give(g)).toMatchObject({ contract: true, fresh: false }); expect(await api({ getTransactionCount: async () => 0 }).give(g)).toMatchObject({ contract: false, fresh: true });
  });
});
