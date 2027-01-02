// The NFTs of a wallet. Anybody can send an NFT to anybody, with any name, text and picture, and thieves do so every day.
// Everything here therefore counts as written by a stranger: texts are cleaned, links are never shown as links, pictures
// only come through one picture service, and what looks like bait is kept apart.
import { erc721Abi, parseAbi, type PublicClient } from 'viem';
import { AVALANCHE } from '../../../../packages/markets/src/kyber';
import { assetsOf, NFT_API, placesOf } from '../../../../packages/markets/src/nft-info';
import { PROGRAM } from '../../../../packages/markets/src/sol-message';
import { SOLANA_FAST } from '../../../../packages/markets/src/sol-rpc';
import { SwapError } from '../../../../packages/markets/src/types';
import { isSolanaAddress } from '../../../../packages/markets/src/base58';

export type NftNet = 'solana' | 'ethereum' | 'avalanche';
/** How many there are, short enough for the corner of a picture. */
export const many = (amount: string): string => amount.length > 3 ? '999+' : amount;
export const NFT_NETS: NftNet[] = ['solana', 'avalanche', 'ethereum'];
/** How it is made, which decides how it is sent. `guarded` ones have rules of their maker, as the cards of Collector Crypt do. */
export type NftKind = 'plain' | 'guarded' | 'core' | 'compressed' | 'erc721' | 'erc1155';
export type Nft = { key: string; net: NftNet; kind: NftKind; /** The mint, the asset or the contract. */ contract: string; /** Its number in an Ethereum-style contract. */ id: string; /** Which of Solana's token programs it belongs to. */ program: string | null; amount: string; name: string; group: string | null; about: string | null; traits: { name: string; value: string }[]; /** Where its maker keeps the picture, best first. */ art: string[]; /** Looks like something a thief would send. */ bait: boolean; /** Somebody the owner does not know put it here. */ stranger: boolean };
type Get = typeof fetch;
/** `cut`: there are more than one look brings. */
export type Look = { list: Nft[]; cut: boolean };
/** Called with everything that is known so far, because some details take a while. */
type Part = (look: Look) => void;
export type Ask = { client: PublicClient; get?: Get; site?: string; part?: Part | undefined; /** Who signed these transactions. This cannot be faked, unlike everything an NFT says itself. */ signers?: (hashes: string[]) => Promise<Map<string, string>>; /** The owner, and the people in their saved addresses. */ friends?: string[]; /** The owner looked at this stranger's NFT and wants to see it, so its details are asked for after all. */ wanted?: (key: string) => boolean };
const MOST = 200, PAGE = 100;
export const keyOf = (net: NftNet, contract: string, id = ''): string => `${net}:${contract}${id && `:${id}`}`;

// Signs that cannot be seen, or that turn the writing direction around.
const UNSEEN = /[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff0-\ufffb]/g;
/** A stranger's text, short and without tricks. */
export const tidy = (v: unknown, most: number): string => typeof v === 'string' || typeof v === 'number' || typeof v === 'bigint' ? [...String(v).slice(0, most * 8).replace(/\s+/g, ' ').replace(UNSEEN, '').trim()].slice(0, most).join('') : '';
const rows = (v: unknown): { name: string; value: string }[] => { let list = v; if (typeof v === 'string' && v.length < 60_000) try { list = JSON.parse(v); } catch { return []; } return Array.isArray(list) ? list.slice(0, 40).map(t => ({ name: tidy((t as { trait_type?: unknown } | null)?.trait_type, 40), value: tidy((t as { value?: unknown } | null)?.value, 90) })).filter(t => t.name && t.value && !/^(?:https?|ipfs|ar):/i.test(t.value)).slice(0, 24) : []; };

// Letters of other alphabets that look like ours, mixed into one word, are only ever there to get past a filter.
const MIXED = /[A-Za-z][\u0250-\u02af\u0370-\u058f\u13a0-\u13ff\u1d00-\u1dbf\ua4d0-\ua4ff]|[\u0250-\u02af\u0370-\u058f\u13a0-\u13ff\u1d00-\u1dbf\ua4d0-\ua4ff][A-Za-z]/;
const WEBSITE = /\b[a-z0-9-]{2,}\s?\.(?:com|org|net|io|xyz|app|fi|gg|site|online|top|vip|pro|club|live|link|cv|me|co|info|cc|lol|fun|click|finance|claims?|events?|gift|win|ws|ru|cn|sh|to|so|us|pw|icu|shop|store|today|world)\b|\b[a-z0-9-]{3,}\s?(?:\.|\(?dot\)?)\s(?:com|xyz|io|app|net|org)\b|https?:|\bwww\./i;
const TITLE = /\b(?:claim(?:s|ed|able)?|rewards?|air ?drop(?:s|ped)?|vouchers?|bount(?:y|ies)|eligib\w*|redeem\w*|give ?away|free mint|unlock|congrat\w*|scan|gift ?#?\d*)\b|\$\s?\d|\d\s?\$/i;
const PUSH = /special offer|bonus multiplier|time left|\bconnect (?:your |the )?wallet|congrat|\bscan (?:the |this )?(?:box|code|qr)|\b(?:your|token) allocation|\bclaim (?:your|now|it|here|at|on)\b|\bvisit (?:our |the )?(?:https?|www|web|site|[a-z0-9-]+\s?\.[a-z])|\bunlock \d|\b(?:reward|voucher|air ?drop) (?:at|on|from) [a-z0-9-]+\s?\.[a-z]/i;
/** Collections whose cards may use any words, such as a "Prize Pack" or a "Reward" card. The address is proven by the network. */
const KNOWN_GROUPS = new Set(['CCryptWBYktukHDQ2vHGtVcmtjXxYzvw8XNVY64YN2Yf']);
export function looksLikeBait(n: Pick<Nft, 'kind' | 'name' | 'group' | 'about' | 'traits' | 'amount'>): boolean {
  // Compressed ones cost next to nothing, so nearly all of them are junk that was sent to thousands of wallets at once.
  if (n.kind === 'compressed' || n.amount.length > 7) return true;
  const same = (t: string) => t.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/([a-z0-9])[,\u00b7\u201a\u2022\u2024\u2027\u2219\u22c5\u2e33\u3002\ua4f8](?=[a-z]{2})/gi, '$1.'), title = same(`${n.name} ${n.group ?? ''}`), rest = same(`${n.about ?? ''} ${n.traits.map(t => `${t.name} ${t.value}`).join(' ')}`);
  // A name of only dots or commas is there to be overlooked.
  if (!/[A-Za-z0-9\u00aa\u00b5\u00ba\u00c0-\u1fff\u2600-\u27bf\u2c00-\udfff\uf900-\uffdc]/.test(n.name)) return true; return MIXED.test(title) || WEBSITE.test(title) || TITLE.test(title) || PUSH.test(`${title} ${rest}`);
}

/* ---- Pictures ---- */
const GATES = ['https://ipfs.filebase.io/ipfs/', 'https://magic.decentralized-content.com/ipfs/'], HTTPS = /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}(?::\d{2,5})?(?:\/[^\s"'<>\\]*)?$/i;
/** Many makers leave spaces and number signs in their file names. */
const clean = (uri: string) => { const u = uri.slice(0, 1600).trim().replace(/ /g, '%20'); return /^ipfs:/i.test(u) ? u.replace(/#/g, '%23') : u; };
/** The part of an IPFS address that is the same at every gateway. */
export function ipfsPath(raw: string): string | null { const uri = clean(raw), m = /^ipfs:\/\/(?:ipfs\/)?([a-z0-9]{40,}(?:\/[^?#\s"'<>\\]*)?)/i.exec(uri) ?? /^https?:\/\/[^/]+\/ipfs\/([a-z0-9]{40,}(?:\/[^?#\s"'<>\\]*)?)/i.exec(uri); if (m) return m[1]!; const sub = /^https?:\/\/([a-z0-9]{40,})\.ipfs\.[^/]+(\/[^?#\s"'<>\\]*)?/i.exec(uri); return sub ? sub[1]! + (sub[2] ?? '') : null; }
const web = (raw: string): string[] => { const uri = clean(raw), path = ipfsPath(uri); if (path) return GATES.map(g => g + path); const ar = /^ar:\/\/([a-z0-9_-]{43}(?:\/[^\s"'<>\\]*)?)$/i.exec(uri); if (ar) return [`https://arweave.net/${ar[1]}`]; return uri.length < 1500 && HTTPS.test(uri) ? [uri] : []; };
/**
 * What to show for it, to be tried in this order. The picture service fetches the file and hands over a plain picture, so
 * whoever made the NFT never learns who looked at it, and nothing but pixels ever arrives. `drawings`: the screen can show
 * drawings that are kept in the contract itself.
 */
export const pictures = (art: string[], size: number, drawings = true): string[] => [...new Set(art.flatMap(uri => /^data:image\/(?:png|jpe?g|gif|webp|svg\+xml)[;,]/i.test(uri) ? uri.length < 400_000 && (drawings || !/^data:image\/svg/i.test(uri)) ? [uri] : [] : web(uri).map(u => `https://wsrv.nl/?url=${encodeURIComponent(u)}&w=${size}&h=${size}&fit=inside&we&output=webp`)))].slice(0, 5);

/* ---- Lists ---- */
async function json(get: Get, url: string, init: RequestInit = {}, wait = 15_000, most = 4_000_000): Promise<unknown> { const r = await get(url, { ...init, signal: AbortSignal.timeout(wait) }); if (!r.ok) throw new Error(String(r.status)); const text = await r.text(); if (text.length > most) throw new Error('Too long.'); return JSON.parse(text); }
const quiet = (name: string) => new SwapError(`Your NFTs on ${name} did not load.`);
const finish = (n: Omit<Nft, 'bait' | 'stranger'>, known = false, stranger = false): Nft => ({ ...n, about: n.about === n.name ? null : n.about, bait: !known && looksLikeBait(n), stranger });

type Asset = { interface?: string; id?: string; burnt?: boolean; content?: { files?: { uri?: unknown; mime?: unknown }[]; links?: { image?: unknown }; metadata?: { name?: unknown; json_name?: unknown; description?: unknown; attributes?: unknown } }; grouping?: { group_key?: string; group_value?: string; verified?: boolean; collection_metadata?: { name?: unknown } }[]; compression?: { compressed?: boolean }; ownership?: { owner?: string }; token_info?: { token_program?: unknown; decimals?: number; supply?: number } };
const MADE = new Set(['V1_NFT', 'V2_NFT', 'V1_PRINT', 'LEGACY_NFT', 'Custom', 'ProgrammableNFT', 'MplCoreAsset']);
/** One entry of Solana's list of assets, or null when it is not an NFT of this wallet. */
export function readAsset(a: Asset, owner: string): Nft | null {
  if (!a || typeof a !== 'object' || a.burnt || typeof a.id !== 'string' || !isSolanaAddress(a.id) || a.ownership?.owner !== owner || !MADE.has(a.interface ?? '') || (a.token_info?.decimals ?? 0) !== 0 || (a.token_info?.supply ?? 1) > 1) return null;
  const meta = a.content?.metadata, group = a.grouping?.find(g => g?.group_key === 'collection'), kind: NftKind = a.compression?.compressed ? 'compressed' : a.interface === 'MplCoreAsset' ? 'core' : a.interface === 'ProgrammableNFT' ? 'guarded' : 'plain', program = a.token_info?.token_program;
  const art = [a.content?.links?.image, ...(a.content?.files ?? []).filter(f => typeof f?.mime !== 'string' || f.mime.startsWith('image/')).map(f => f?.uri)].filter((u): u is string => typeof u === 'string' && !!u);
  return finish({ key: keyOf('solana', a.id), net: 'solana', kind, contract: a.id, id: '', program: kind === 'core' || kind === 'compressed' ? null : program === PROGRAM.token2022 ? PROGRAM.token2022 : PROGRAM.token, amount: '1', name: tidy(meta?.json_name, 90) || tidy(meta?.name, 90) || 'NFT without a name', group: tidy(group?.collection_metadata?.name, 60) || null, about: tidy(meta?.description, 700) || null, traits: rows(meta?.attributes), art: [...new Set(art)].slice(0, 3) }, group?.verified !== false && a.interface !== 'V2_NFT' && !a.compression?.compressed && KNOWN_GROUPS.has(group?.group_value ?? ''));
}
/** Jupiter's server answers this, but browsers may not read its answers. There, and when it does not answer, our own server asks for us. */
export async function askSolana(owner: string, mint: string | null, get: Get, site: string, url: string | null = typeof document === 'undefined' ? SOLANA_FAST : null): Promise<{ result?: unknown }> {
  if (url) try { const body = await json(get, url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(mint ? placesOf(owner, mint) : assetsOf(owner)) }) as { result?: unknown }; if (body?.result) return body; } catch { /* Then our own. */ }
  return await json(get, `${site}${NFT_API}?owner=${owner}${mint ? `&mint=${mint}` : ''}`) as { result?: unknown };
}
export async function solanaNfts(owner: string, get: Get = fetch, site = 'https://beta.error402.io', url?: string | null): Promise<Look> {
  const body = await askSolana(owner, null, get, site, url).catch(() => null), items = (body?.result as { items?: Asset[] } | undefined)?.items;
  if (!Array.isArray(items)) throw quiet('Solana'); return { list: items.flatMap(a => readAsset(a, owner) ?? []), cut: items.length >= MOST };
}

const ADDRESS = /^0x[0-9a-f]{40}$/i, NUMBER = /^\d{1,78}$/;
type Held = { address?: unknown; tokenId?: unknown; name?: unknown; tokenUri?: unknown; balance?: unknown; metadata?: { name?: unknown; imageUri?: unknown; description?: unknown; attributes?: unknown } };
const numbered = (group: string | null, id: string): string => `${group ?? 'NFT'} #${id.length > 12 ? `${id.slice(0, 5)}…${id.slice(-4)}` : id}`;
const MANY = parseAbi(['function uri(uint256) view returns (string)', 'function name() view returns (string)']);
export type Told = { name?: unknown; image?: unknown; image_url?: unknown; image_data?: unknown; description?: unknown; attributes?: unknown };
/** What an NFT says about itself. A place that belongs to its maker is never called from here: our own server asks there. */
export async function details(uri: string, get: Get = fetch, site = 'https://beta.error402.io'): Promise<Told | null> {
  const told = (v: unknown) => v && typeof v === 'object' ? v as Told : null;
  try {
    const data = /^data:application\/json[^,]*,/i.exec(uri); if (data) { if (uri.length > 600_000) return null; const body = uri.slice(data[0].length); if (/;base64,$/i.test(data[0])) return told(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body), c => c.charCodeAt(0))))); try { return told(JSON.parse(decodeURIComponent(body))); } catch { return told(JSON.parse(body)); } }
    const open = ipfsPath(uri) || /^ar:\/\//i.test(uri) || /^https:\/\/arweave\.net\//i.test(uri), places = web(uri), from = [...(open ? places.slice(0, 1) : []), ...places.slice(open ? 1 : 0).map(u => `${site}${NFT_API}?u=${encodeURIComponent(u)}`)];
    for (const at of from) try { return told(await json(get, at, {}, 7000, 400_000)); } catch { /* The next gateway. */ }
  } catch { /* Shown without details. */ } return null;
}
type Raw = { net: 'avalanche' | 'ethereum'; kind: 'erc721' | 'erc1155'; contract: string; id: string; group: string | null; amount: string; /** Where its details are, when they are not known yet. */ uri: string | null; told: Told | null; stranger?: boolean };
const ready = (n: Raw): Nft => { const { told } = n, image = told?.image ?? told?.image_url, drawn = typeof told?.image_data === 'string' && told.image_data.startsWith('<svg') ? `data:image/svg+xml,${encodeURIComponent(told.image_data)}` : null, art = typeof image === 'string' && image ? image : drawn; return finish({ key: keyOf(n.net, n.contract, n.id), net: n.net, kind: n.kind, contract: n.contract, id: n.id, program: null, amount: n.amount, name: tidy(told?.name, 90) || numbered(n.group, n.id), group: n.group, about: tidy(told?.description, 700) || null, traits: rows(told?.attributes), art: art ? [art] : [] }, false, !!n.stranger); };
type Came = { contract: string; id: string; to: string; hash: string };
const spot = (contract: string, id: string) => `${contract.toLowerCase()}:${id}`;
/** Finds out who brought each NFT here. `page` gives the newest arrivals first. What is not found counts as unknown, not as bad. */
async function origins(raw: Raw[], owner: string, { signers, friends = [] }: Ask, pages: ((next: string | null) => Promise<{ list: Came[]; next: string | null }>)[]): Promise<void> {
  if (!signers || !raw.length) return; const came = new Map<string, string>(), me = owner.toLowerCase(), want = new Set(raw.map(n => spot(n.contract, n.id)));
  await Promise.all(pages.map(async page => { let next: string | null = null; for (let i = 0; i < 3; i++) { const p: { list: Came[]; next: string | null } | null = await page(next).catch(() => null); if (!p) return; for (const c of p.list) { const k = spot(c.contract, c.id); if (c.to.toLowerCase() === me && want.has(k) && !came.has(k)) came.set(k, c.hash); } next = p.next; if (!next || raw.every(n => came.has(spot(n.contract, n.id)))) return; } }));
  const who = await signers([...new Set(came.values())].slice(0, 120)).catch(() => new Map<string, string>()), good = new Set([me, ...friends.map(f => f.toLowerCase())]);
  for (const n of raw) { const hash = came.get(spot(n.contract, n.id)), by = hash && who.get(hash); if (by) n.stranger = !good.has(by.toLowerCase()); }
}
const HASH = /^0x[0-9a-f]{64}$/i, arrival = (contract: unknown, id: unknown, to: unknown, hash: unknown): Came[] => typeof contract === 'string' && ADDRESS.test(contract) && NUMBER.test(String(id)) && typeof to === 'string' && typeof hash === 'string' && HASH.test(hash) ? [{ contract, id: String(id), to, hash }] : [];
/** Shows what is known at once, and asks for the missing details a few at a time. Nothing is asked for junk. */
async function fill(raw: Raw[], cut: boolean, { get = fetch, site, part, wanted }: Ask): Promise<Look> {
  const look = (): Look => ({ list: raw.map(ready), cut }), open = raw.filter(n => n.uri && (!n.stranger || wanted?.(keyOf(n.net, n.contract, n.id)))); if (open.length) part?.(look()); let next = 0, told = Date.now();
  await Promise.all(Array.from({ length: 10 }, async () => { for (let n; (n = open[next++]);) { const more = await details(n.uri!.replace(/\{id\}/g, BigInt(n.id).toString(16).padStart(64, '0')), get, site); if (more) n.told = { ...more, name: more.name ?? n.told?.name }; if (more && Date.now() - told > 700) { told = Date.now(); part?.(look()); } } })); return look();
}
export async function avalancheNfts(owner: string, ask: Ask): Promise<Look> {
  const { get = fetch } = ask, home = `https://glacier-api.avax.network/v1/chains/${AVALANCHE.id}/addresses/${owner}`, at = `${home}/balances:list`, read = async (what: 'Erc721' | 'Erc1155') => { const b = await json(get, `${at}${what}?pageSize=${PAGE}`) as Record<string, unknown>, list = b[what === 'Erc721' ? 'erc721TokenBalances' : 'erc1155TokenBalances']; if (!Array.isArray(list)) throw new Error('No list.'); return list as Held[]; };
  let one: Held[], many: Held[]; try { [one, many] = await Promise.all([read('Erc721'), read('Erc1155')]); } catch { throw quiet('Avalanche'); }
  const turn = (h: Held, kind: 'erc721' | 'erc1155'): Raw[] => { const { address, tokenId } = h ?? {}, amount = kind === 'erc721' ? '1' : String(h?.balance); if (typeof address !== 'string' || !ADDRESS.test(address) || !NUMBER.test(String(tokenId)) || !NUMBER.test(amount) || BigInt(amount) < 1n) return []; const m = h.metadata, known = typeof m?.imageUri === 'string' && m.imageUri; return [{ net: 'avalanche', kind, contract: address, id: String(tokenId), group: tidy(h.name, 60) || null, amount, uri: !known && typeof h.tokenUri === 'string' ? h.tokenUri : null, told: m ? { name: m.name, image: m.imageUri, description: m.description, attributes: m.attributes } : null }]; };
  type Move = { txHash?: unknown; to?: { address?: unknown }; erc721Token?: Held; erc1155Token?: Held }; const raw = [...one.flatMap(h => turn(h, 'erc721')), ...many.flatMap(h => turn(h, 'erc1155'))];
  const moves = (what: 'Erc721' | 'Erc1155') => async (next: string | null) => { const b = await json(get, `${home}/transactions:list${what}?pageSize=${PAGE}${next ? `&pageToken=${encodeURIComponent(next)}` : ''}`) as { transactions?: Move[]; nextPageToken?: unknown }; return { list: (b.transactions ?? []).flatMap(t => { const n = t?.erc721Token ?? t?.erc1155Token; return arrival(n?.address, n?.tokenId, t?.to?.address, t?.txHash); }), next: typeof b.nextPageToken === 'string' && b.nextPageToken ? b.nextPageToken : null }; };
  await origins(raw, owner, ask, [...(one.length ? [moves('Erc721')] : []), ...(many.length ? [moves('Erc1155')] : [])]); return fill(raw, one.length >= PAGE || many.length >= PAGE, ask);
}
export async function ethereumNfts(owner: string, ask: Ask): Promise<Look> {
  const { client, get = fetch } = ask;
  type Item = { tokenAddress?: unknown; tokenId?: unknown; collectionName?: unknown; balance?: unknown };
  const at = `https://api.routescan.io/v2/network/mainnet/evm/1/address/${owner}/`, read = async (what: 'erc721' | 'erc1155') => { const b = await json(get, `${at}${what}-holdings?limit=${PAGE}`) as { items?: Item[] }; if (!Array.isArray(b.items)) throw new Error('No list.'); return b.items; };
  let lists: [Item[], Item[]]; try { lists = await Promise.all([read('erc721'), read('erc1155')]); } catch { throw quiet('Ethereum'); }
  const all = lists.flatMap((l, i): Raw[] => l.flatMap(t => { const one = i === 0, amount = one ? '1' : String(t?.balance), id = String(t?.tokenId); return typeof t?.tokenAddress === 'string' && ADDRESS.test(t.tokenAddress) && NUMBER.test(id) && NUMBER.test(amount) && BigInt(amount) > 0n ? [{ net: 'ethereum' as const, kind: one ? 'erc721' as const : 'erc1155' as const, contract: t.tokenAddress, id, group: tidy(t.collectionName, 60) || null, amount, uri: null, told: null }] : []; })), cut = lists.some(l => l.length >= PAGE); if (!all.length) return { list: [], cut: false };
  // Where the details are, and what a collection is called when the list does not say. An NFT that does not answer is shown by its number.
  const calls = (contracts: unknown[]) => contracts.length ? client.multicall({ contracts: contracts as never, allowFailure: true }).catch(() => []) as Promise<{ result?: unknown }[]> : Promise.resolve([]), nameless = all.filter(n => !n.group);
  type Move = { tokenAddress?: unknown; tokenId?: unknown; to?: unknown; txHash?: unknown }; const moves = (what: string) => async (next: string | null) => { const b = await json(get, `${at}${what}-transfers?limit=${PAGE}${next ? `&next=${encodeURIComponent(next)}` : ''}`) as { items?: Move[]; link?: { nextToken?: unknown } }; return { list: (b.items ?? []).flatMap(t => arrival(t?.tokenAddress, t?.tokenId, t?.to, t?.txHash)), next: typeof b.link?.nextToken === 'string' ? b.link.nextToken : null }; };
  const [uris, names] = await Promise.all([calls(all.map(n => n.kind === 'erc721' ? { address: n.contract, abi: erc721Abi, functionName: 'tokenURI', args: [BigInt(n.id)] } : { address: n.contract, abi: MANY, functionName: 'uri', args: [BigInt(n.id)] })), calls(nameless.map(n => ({ address: n.contract, abi: MANY, functionName: 'name' }))), origins(all, owner, ask, [...(lists[0].length ? [moves('erc721')] : []), ...(lists[1].length ? [moves('erc1155')] : [])])]);
  all.forEach((n, i) => { const uri = uris[i]?.result; n.uri = typeof uri === 'string' && uri ? uri : null; }); nameless.forEach((n, i) => { n.group = tidy(names[i]?.result, 60) || null; }); return fill(all, cut, ask);
}
/** Where to look it up. Always an explorer we know, never an address the NFT brings along. */
export const nftPage = (n: Nft): string => n.net === 'solana' ? `https://solscan.io/token/${n.contract}` : n.net === 'ethereum' ? `https://etherscan.io/nft/${n.contract}/${n.id}` : `${AVALANCHE.explorer}/address/${n.contract}`;
