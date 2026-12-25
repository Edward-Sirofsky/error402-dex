// What the website and its server both need to know about gifted packs and shared pulls.
import type { Card, Pack, Pull } from '../../packs/src/types.js';

export const GIFT_API = '/api/gifts', RIP_API = '/api/rips', OPENED_API = `${RIP_API}/opened`;
/** Openings in one report, and how much later than the opening itself a report may still arrive. */
export const MAX_REPORT = 10, LATE_MS = 7 * 86_400_000;
/** Most packs behind one link, and the longest message on it. */
export const MAX_GIFT = 100, MAX_NOTE = 40;
/** Most packs in one present for a single friend. They can be sent as many presents as you like. */
export const MAX_FRIEND = 25;
/** Packs in this present that this visitor can still open. */
export const freeLeft = (g: Gift): number => g.friend && g.state === 'open' ? g.size - g.opened : 0;
/** The size of the picture of a shared pull. X, Telegram, WhatsApp and Discord all show this shape in full. */
export const PICTURE = { width: 1200, height: 630 } as const;
export const SHARE_ID = /^[A-Za-z0-9_-]{12}$/;
/** The account every shared pull tags. */
export const ACCOUNT = '@Error402dex';

export type Gift = {
  id: string;
  /** `gone`: every pack has been taken. `closed`: the giver stopped it, or it is too old. `taken`: it was for one friend, and that is somebody else. */
  state: 'open' | 'gone' | 'closed' | 'taken';
  pack: Pack; note: string; size: number; opened: number; made: number; ends: number;
  /** The card this visitor got from it. */
  mine?: Pull;
  /** All packs are for one friend, who opens them one after another. Whoever opens the first one is that friend. */
  friend?: true;
  /** Only for that friend: the cards so far, the first one first. */
  got?: Pull[];
  /** Only for the giver: the cards their owners have already turned over. */
  pulls?: GiftPull[];
};
export type GiftPull = { card: Pull; at: number };
/** A pull somebody shared. The server only takes cards it can look up itself, so nobody can invent one. */
export type Shared = { id: string; made: number; pack: Pack; card: Pull; gift: boolean; note: string; /** The pack was paid for, and the shop confirmed that this card came out of it. */ real?: boolean };

export const giftUrl = (id: string, site: string) => `${site}gift/${id}`;
export const pullUrl = (id: string, site: string) => `${site}rip/${id}`;
/** Reads /gift/<id> and /rip/<id>. Real addresses instead of a # link, because apps that show a preview only see those. */
export function readSharePath(path: string): { gift?: string; pull?: string; broken?: boolean } | null {
  const found = /^\/(gift|rip)\/([^/]*)\/?$/.exec(path); if (!found) return null;
  if (!SHARE_ID.test(found[2]!)) return { broken: true };
  return found[1] === 'gift' ? { gift: found[2] } : { pull: found[2] };
}

export const money = (value: number) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: value % 1 ? 2 : 0, maximumFractionDigits: 2 });
/** "a $50" but "an $80". */
const an = (price: number) => /^(8|1[18](?!\d)|1[18],)/.test(price.toLocaleString('en-US')) ? 'an' : 'a';
/** The supplier's names are catalogue lines, "2021 #025 Full Art/Mew PSA 9 Celebrations". People say "Mew PSA 9". */
export function shortName(card: Pick<Card, 'name'>, most = 60): string {
  const found = /\b(PSA|BGS|CGC|SGC|TAG|ACE)\s?(\d{1,2}(?:\.5)?)\b/i.exec(card.name), grade = found?.index ? found : null;
  let name = (grade ? card.name.slice(0, grade.index) : card.name).replace(/^\s*(19|20)\d\d(-\d\d)?\s+/, '').replace(/#\S+\s*/g, '').replace(/\b(full art|fa)\//gi, '').replace(/[-/]?\b(reverse )?holo\b/gi, '').replace(/\s+/g, ' ').trim();
  if (!/[a-z]/i.test(name)) return cut(card.name.trim(), most);
  if (grade && name === name.toUpperCase()) name = name.toLowerCase().replace(/(^|[\s/&.(-])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()).replace(/\b(Ex|Gx|V|Vmax|Vstar|Sir|Sar|Ur)\b/g, w => w.toUpperCase());
  const end = grade ? ` ${grade[1]!.toUpperCase()} ${grade[2]}` : '';
  return cut(name, most - end.length) + end;
}
const cut = (text: string, most: number) => text.length <= most ? text : `${text.slice(0, most - 1).replace(/\s+\S*$/, '')}…`;
/** What is already written when somebody presses "Post on X". It says demo unless the pack was really bought. */
export function postText({ pack, card, real }: { pack: Pick<Pack, 'price' | 'category'>; card: Pick<Card, 'name' | 'value' | 'tier'>; real?: boolean }): string {
  const lead = card.tier === 'epic' ? 'EPIC PULL 🔥 ' : card.tier === 'rare' ? 'Rare pull 🔥 ' : '';
  return `${lead}I just ripped ${an(pack.price)} ${money(pack.price)} ${pack.category}${real ? '' : ' demo'} pack on ${ACCOUNT} and got ${shortName(card)}, worth ${money(card.value)}`;
}
export const postUrl = (text: string, link: string) => `https://x.com/intent/post?${new URLSearchParams({ text, url: link })}`;

/** Letters, numbers and everyday punctuation. No dots, slashes or @, so a gift can never carry a link or tag anybody. */
export const cleanNote = (value: unknown) => typeof value === 'string' ? value.replace(/[^\p{L}\p{N}\p{Extended_Pictographic}\u200d\ufe0f !?,'’&+()-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE) : '';
