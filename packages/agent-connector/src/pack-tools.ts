import { averageReturn } from '../../packs/src/demo.js';
import { parseRipIntent, ripUrl } from '../../packs/src/handoff.js';
import { createPacksService } from '../../packs/src/service.js';
import { TIERS, type Card, type Pack } from '../../packs/src/types.js';

export type PacksData = (request: Request) => Promise<Response | null>;
export class PackReadError extends Error {}
let own: PacksData | undefined;
async function load<T>(path: string, service: PacksData = own ??= createPacksService()): Promise<{ data: T; at: number; stale: boolean }> {
  const response = await service(new Request(`http://packs.local/api/packs/${path}`));
  const body = await response?.json() as { data: T; at: number; stale: boolean; error?: string } | undefined;
  if (!response?.ok || !body || !('data' in body)) throw new PackReadError(body?.error ?? 'The pack data did not load.');
  return body;
}
const share = (value: number) => `${Number((value * 100).toFixed(2))}%`;
const plain = (text: string) => text.normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();
const nameOf = (pack: Pack) => `${pack.category} ${pack.edition.startsWith('$') ? '' : `${pack.edition} `}$${pack.price}`;
const openPacks = async (service?: PacksData) => { const { data, ...rest } = await load<Pack[]>('list', service); return { packs: data.filter(p => p.open), ...rest }; };
async function find(code: string, service?: PacksData) {
  const pack = (await openPacks(service)).packs.find(p => p.code === code);
  if (!pack) throw new PackReadError('That pack is not open. Use list_packs for the codes that are.'); return pack;
}

export async function listPacks({ category, maxPrice }: { category?: string; maxPrice?: number }, service?: PacksData) {
  const { packs, at, stale } = await openPacks(service);
  const found = packs.filter(p => (!category || plain(p.category).includes(plain(category))) && (!maxPrice || p.price <= maxPrice));
  return { packs: found.map(p => { const back = averageReturn(p.average, p.price, p.buyback); return { pack: p.code, name: nameOf(p), priceUsd: p.price,
      odds: Object.fromEntries(TIERS.map(t => [t, { chance: share(p.odds[t]), worthFromUsd: p.ranges[t].from, ...(t === 'epic' ? {} : { worthToUsd: p.ranges[t].to }) }])),
      sellBack: `${p.buyback}% of the card's value`, averageReturnIfSoldBack: back === null ? 'not published' : `${back.toFixed(1)}% of the price` }; }),
    categories: [...new Set(packs.map(p => p.category))], updated: new Date(at).toISOString(), ...(stale ? { note: 'The supplier is not answering; these figures may be a few minutes old.' } : {}),
    mode: 'Demo openings. Nothing can be bought yet.' };
}
export async function lookInside({ pack: code, rarity }: { pack: string; rarity: string }, service?: PacksData) {
  const pack = await find(code, service), cards = await load<Card[]>(`cards?pack=${pack.code}&tier=${rarity}`, service), tier = TIERS.find(t => t === rarity)!;
  return { pack: pack.code, name: nameOf(pack), rarity, chance: share(pack.odds[tier]), inStock: pack.stock[tier], bestCards: cards.data.slice(0, 10).map(c => ({ name: c.name, grade: c.grade || 'not listed', valueUsd: c.value })), updated: new Date(cards.at).toISOString() };
}
export async function preparePackRip({ pack: code, count, autoSellCommons }: { pack: string; count: number; autoSellCommons: boolean }, site: string, service?: PacksData) {
  const pack = await find(code, service), intent = parseRipIntent({ pack: pack.code, count, autoSell: autoSellCommons });
  return { status: 'link-only', bought: false, name: nameOf(pack), count, totalUsd: pack.price * count, autoSellCommons, ripUrl: ripUrl(intent, site),
    next: 'Give the person ripUrl as a clickable "Open packs" link. It fills in the Packs page; they press the button themselves. These are demo openings that replay real past pulls: nothing is bought or owned.' };
}
