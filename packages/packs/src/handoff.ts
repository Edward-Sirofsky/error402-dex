// A rip link opens the Packs page with a pack, a quantity and the auto-sell choice filled in. It is untrusted input: it
// cannot start an opening, name a wallet or spend anything. The person still presses the button.
import { PACK_CODE } from './normalize.js';

/** Most packs in one go on this site. The supplier allows up to 100. */
export const MAX_PACKS = 10;
export type RipIntent = { pack: string; count: number; autoSell: boolean };
const KEYS = ['autoSell', 'count', 'pack'];

export function parseRipIntent(value: unknown): RipIntent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a pack, a quantity and an auto-sell choice.');
  const data = value as Record<string, unknown>;
  if (Object.keys(data).sort().join() !== KEYS.join()) throw new Error('Only pack, count and autoSell are accepted.');
  if (typeof data.pack !== 'string' || !PACK_CODE.test(data.pack)) throw new Error('Unknown pack code.');
  if (!Number.isInteger(data.count) || (data.count as number) < 1 || (data.count as number) > MAX_PACKS) throw new Error(`Choose 1 to ${MAX_PACKS} packs.`);
  if (typeof data.autoSell !== 'boolean') throw new Error('autoSell must be true or false.');
  return { pack: data.pack, count: data.count as number, autoSell: data.autoSell };
}
/** `site` is the website's address, ending in a slash. */
export const ripUrl = (intent: RipIntent, site: string) => `${site}#rip=${encodeURIComponent(JSON.stringify(parseRipIntent(intent)))}`;
export function readRipLink(hash: string): { open: boolean; intent?: RipIntent; error?: string } {
  if (hash === '#packs') return { open: true };
  if (!hash.startsWith('#rip=')) return { open: false };
  try {
    if (hash.length > 500) throw new Error('Too long.');
    return { open: true, intent: parseRipIntent(JSON.parse(decodeURIComponent(hash.slice(5)))) };
  } catch { return { open: true, error: 'That pack link is not valid. Choose a pack here, or ask your agent for a new link.' }; }
}
