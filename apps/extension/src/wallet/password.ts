// What a password has to be. Somebody who steals a copy of the files can guess as often as they like, so a short or common one
// is refused, and every single guess takes a million rounds.
import type { Opener } from '../../../wallet/src/core/vault';
export const LEAST = 10, MOST = 200;
const COMMON = ['password', 'passwort', 'qwerty', 'azerty', 'letmein', 'welcome', 'iloveyou', 'bitcoin', 'ethereum', 'solana', 'avalanche', 'crypto', 'wallet', 'error402', 'admin', 'dragon', 'monkey', 'football', 'abc123'];
/** What is left of it without the parts that everybody tries first. */
const own = (text: string): string => {
  let t = text.toLowerCase().replaceAll('0', 'o').replaceAll('@', 'a').replaceAll('$', 's'); for (const word of COMMON) t = t.replaceAll(word.replaceAll('0', 'o'), '');
  // A letter or number that only goes one up, one down or stays the same adds nothing: aaaa, 1234, dcba.
  return [...t].filter((c, i) => !i || Math.abs(c.charCodeAt(0) - t.charCodeAt(i - 1)) > 1).join('');
};
/** 0: refused, 1: fine, 2: good, 3: strong. */
export function strength(text: string): 0 | 1 | 2 | 3 {
  const mine = own(text), kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(k => k.test(text)).length, different = new Set(mine).size; if (text.length < LEAST || mine.length < 7 || different < 5 || (kinds === 1 && text.length < 14)) return 0;
  const points = mine.length + (kinds - 1) * 2; return points >= 20 ? 3 : points >= 15 ? 2 : 1;
}
export const refuse = (text: string): string | null => text.length < LEAST ? `Use at least ${LEAST} characters.` : text.length > MOST ? `Use at most ${MOST} characters.` : strength(text) ? null : 'That password is easy to guess. Add words, numbers or signs.';
export const BY_PASSWORD: Opener = { name: 'password', place: 'browser', app: 'extension', rounds: 1_000_000, fits: t => t.length >= LEAST && t.length <= MOST, misfit: 'Wrong password.', refuse };
