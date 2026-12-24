// Turns the supplier's responses into the small, validated shapes the website uses.
// Anything malformed is dropped rather than shown with a guessed value.
import { TIERS, type Card, type Pack, type PayChain, type PerTier, type Pull, type Tier } from './types.js';

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value);
const text = (value: unknown): string => typeof value === 'string' ? value.trim() : '';
const amount = (value: unknown): number | null => {
  const number = typeof value === 'string' && value.trim() ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) && number >= 0 ? number : null;
};

/** Pictures come from one CDN and are addressed by an opaque id, so the site never proxies an arbitrary address. */
export const IMAGE_ID = /^[A-Za-z0-9_-]{43}$/;
export const IMAGE_ORIGIN = 'https://d1xpxki1g4htqu.cloudfront.net/';
export const PACK_CODE = /^[a-z0-9_]{2,40}$/i;

const CATEGORIES: [RegExp, string][] = [
  [/^(pokemon|e10_10)/, 'Pokémon'], [/^onepiece/, 'One Piece'],
  [/^(sports|basketball|baseball|football|soccer)/, 'Sports'], [/^ewatch/, 'Watches'],
  [/^dragonball/, 'Dragon Ball'], [/^lorcana/, 'Lorcana'], [/^riftbound/, 'Riftbound'],
];
export const CATEGORY_ORDER = CATEGORIES.map(([, name]) => name);
const categoryOf = (code: string) => CATEGORIES.find(([pattern]) => pattern.test(code))?.[1] ?? null;

/** "Elite Pokémon Gacha Pack" -> "Elite"; "Basketball 250 Pack" -> "Basketball"; "Lorcana 50" -> "$50". */
export function edition(name: string, category: string, price: number): string {
  if (/PSA 10/i.test(name)) return 'PSA 10';
  const words = name.replace(/\$?\b\d[\d,]*\b/g, ' ').replace(/\$/g, ' ')
    .replace(/\b(gacha|pack|only)\b/gi, ' ')
    .replace(category === 'Dragon Ball' ? /dragon ?ball/gi : new RegExp(`${category}|pok[eé]mon|watch(es)?`, 'gi'), ' ')
    .replace(/\s+/g, ' ').trim();
  return words || `$${price.toLocaleString('en-US')}`;
}

function perTier(value: unknown): PerTier | null {
  if (!isObject(value)) return null;
  const out = {} as PerTier;
  for (const tier of TIERS) { const n = amount(value[tier]); if (n === null) return null; out[tier] = n; }
  return out;
}

export function packs(machines: unknown, status: unknown): Pack[] {
  const list = isObject(machines) && Array.isArray(machines.machines) ? machines.machines : null;
  if (!list) throw new Error('The pack list was not in the expected format.');
  const gachas = isObject(status) && Array.isArray(status.gachas) ? status.gachas.filter(isObject) : [];
  const running = isObject(status) && status.machineStatus === 'running';
  const openCodes = new Set(gachas.filter(g => g.isOpen === true).map(g => text(g.code)));
  const out: Pack[] = [];
  for (const machine of list) {
    if (!isObject(machine) || machine.public !== true || machine.isPartner === true) continue;
    const code = text(machine.code), category = categoryOf(code), price = amount(machine.price), buyback = amount(machine.instantBuyback);
    const odds = perTier(machine.odds), stock = perTier(machine.stock);
    if (!PACK_CODE.test(code) || !category || !price || buyback === null || buyback > 100 || !odds || !stock || !isObject(machine.tierRanges)) continue;
    if (Math.abs(TIERS.reduce((sum, tier) => sum + odds[tier], 0) - 1) > 0.001) continue;
    const ranges = {} as Pack['ranges'];
    let complete = true;
    for (const tier of TIERS) {
      const range = machine.tierRanges[tier];
      const from = isObject(range) ? amount(range.start) : null, to = isObject(range) ? amount(range.end) : null;
      if (from === null || to === null || to <= from) { complete = false; break; }
      ranges[tier] = { from, to };
    }
    if (!complete) continue;
    out.push({ code, category, edition: edition(text(machine.name), category, price), price, odds, ranges, stock,
      average: amount(machine.ev) || null, buyback, open: running && openCodes.has(code), turbo: machine.turboMode === true });
  }
  return out.sort((a, b) => CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) || a.price - b.price || a.code.localeCompare(b.code));
}

const imageId = (file: unknown): string | null => {
  const url = isObject(file) ? text(file.cc_cdn) : '';
  const id = url.startsWith(IMAGE_ORIGIN) ? url.slice(IMAGE_ORIGIN.length) : '';
  return IMAGE_ID.test(id) ? id : null;
};
function card(nft: unknown, id: string, value: number | null, tier: Tier | undefined, bare = false): Card | null {
  if (!isObject(nft) || !isObject(nft.content) || value === null || !tier || !id) return null;
  const files = Array.isArray(nft.content.files) ? nft.content.files : [];
  const front = imageId(files[0]);
  const metadata = isObject(nft.content.metadata) ? nft.content.metadata : {};
  const attributes = Array.isArray(metadata.attributes) ? metadata.attributes.filter(isObject) : [];
  const attribute = (name: string) => text(attributes.find(a => a.trait_type === name)?.value);
  // `name` is cut to 32 characters by the token standard; the full title is in json_name.
  const name = text(metadata.json_name) || text(metadata.name);
  if ((!front && !bare) || !name) return null;
  return { id, name, grade: [attribute('Grading Company'), attribute('The Grade')].filter(Boolean).join(' '), value, tier, front: front ?? '', back: imageId(files[1]) };
}
/** The card out of a pack that was really bought. It counts even without a picture, because somebody owns it now. */
export function wonCard(answer: unknown): Card | null {
  if (!isObject(answer)) return null;
  const won = isObject(answer.nftWon) ? answer.nftWon : {}, field = (name: string) => answer[name] ?? won[name] ?? (isObject(won.content) ? won.content[name] : undefined);
  return card(won, text(answer.nft_address), amount(field('insuredValue')) ?? 0, TIERS.find(t => t === text(field('rarity')).toLowerCase()) ?? 'common', true);
}

const PRIZE_TIER: Record<number, Tier> = { 1: 'epic', 2: 'rare', 3: 'uncommon', 4: 'common' };
const shorten = (address: string) => address.length > 10 ? `${address.slice(0, 4)}…${address.slice(-4)}` : '';
export function pulls(response: unknown): Pull[] {
  if (!isObject(response) || !Array.isArray(response.data)) throw new Error('The pull history was not in the expected format.');
  const out: Pull[] = [];
  for (const row of response.data) {
    if (!isObject(row)) continue;
    const at = text(row.created_at) || text(row.timestamp);
    const item = card(row.nft, text(row.nft_address), amount(row.insuredValue), PRIZE_TIER[Number(row.prize_tier)]);
    if (item && Number.isFinite(Date.parse(at))) out.push({ ...item, at, wallet: shorten(text(row.winner)) });
  }
  return out;
}
export function cards(response: unknown): Card[] {
  if (!isObject(response) || !Array.isArray(response.nfts)) throw new Error('The card list was not in the expected format.');
  return response.nfts.map(nft => isObject(nft) ? card(nft, text(nft.nft_address), amount(nft.insured_value), TIERS.find(t => t === nft.rarity)) : null).filter(c => c !== null);
}

export function chains(response: unknown): PayChain[] {
  // Solana is always served by the main API; the EVM chains say themselves whether they can sell.
  const out: PayChain[] = [{ id: 'solana', name: 'Solana', token: 'USDC' }];
  if (!isObject(response) || !Array.isArray(response.chains)) return out;
  for (const chain of response.chains) {
    if (!isObject(chain) || chain.ready !== true || chain.paused !== false || !chain.mintGuardContract) continue;
    const scopes = isObject(chain.scopesPaused) ? chain.scopesPaused : {};
    if (scopes.generatePack === true || scopes.openPack === true) continue;
    const lanes = Array.isArray(chain.tokens) ? chain.tokens.filter(isObject) : [];
    const lane = lanes.find(t => t.default === true) ?? lanes[0];
    const id = Number(chain.chainId), name = text(chain.name), token = text(lane?.symbol);
    if (Number.isSafeInteger(id) && name && token) out.push({ id, name, token });
  }
  return out;
}
