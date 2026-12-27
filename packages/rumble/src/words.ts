// What may be said in a room. Swear words are blanked out; racist and hateful messages, threats, links, wallet addresses and
// recovery phrases are not posted at all. Server only: the page never loads these lists.
//
// English comes from obscenity (MIT), which also sees through sh1t, fuuu and look-alike letters. The other languages come
// from the LDNOOBW word lists (CC BY 4.0, package naughty-words). What is ours: slurs neither of them has, words that are
// spelled out with spaces, and everyday words and card names that only look like a swear word.
/// <reference path="./naughty-words.d.ts" />
import { wordlist } from '@scure/bip39/wordlists/english';
import lists from 'naughty-words';
import { englishDataset, englishRecommendedTransformers, RegExpMatcher } from 'obscenity';
import { MAX_TEXT } from './rules.js';

export type Cleaned = { text: string; why?: undefined } | { text?: undefined; why: string };
export const WHY = {
  empty: 'Write something first.', hate: 'Not posted. Racist or hateful messages stay out of here.', link: 'Not posted. Links are off in the chat, so nobody gets scammed.',
  wallet: 'Not posted. Keep wallet addresses out of the chat.', phrase: 'Not posted. That looks like a recovery phrase. Never share it with anybody.',
} as const;

// Encoded, so that nobody has to read them here. The first list names entries of the library, the second holds whole words.
const open = (code: string) => new TextDecoder().decode(Uint8Array.from(atob(code), c => c.charCodeAt(0))).split('\n');
const SLURS = new Set(open('YWJvCmFiZWVkCmFmcmljb29uCmFyYWJ1c2gKYm9vbmdhCmNoaW5nY2hvbmcKY2hpbmsKZHlrZQpmYWcKa2lrZQpuZWdybwpuaWdnZXIKcmV0YXJkCnNwYXN0aWMKdHJhbm55CnJhcGU='));
const MORE = open('Y29vbgpjb29ucwpnb29rCmdvb2tzCnNwaWMKc3BpY3MKd2V0YmFjawp3ZXRiYWNrcwpwYWtpCnBha2lzCnJhZ2hlYWQKcmFnaGVhZHMKdG93ZWxoZWFkCnRvd2VsaGVhZHMKYmVhbmVyCmJlYW5lcnMKa2FmZmlyCmthZmZpcn' +
  'MKemlwcGVyaGVhZAp6aXBwZXJoZWFkcwpzaHlsb2NrCmhlZWIKaGVlYnMKc2hlYm9vbgpzaGVib29ucwpnb2xsaXdvZwpkYXJraWUKZGFya2llcwpuYXppCm5hemlzCm5lb25hemkKaGl0bGVyCmtrawpuaWdnYQpuaWdnYXMK' +
  'bmlnZ2F6Cm5pZ3MKc2hlbWFsZQpzaGVtYWxlcwp0cm9vbgp0cm9vbnMKbW9uZ29sb2lkCnN1Ymh1bWFuCnN1Ymh1bWFucwp1bnRlcm1lbnNjaApqaWdhYm9vCnBpY2thbmlubnkKY2FtZWwgam9ja2V5CnBvcmNoIG1vbmtleQ' +
  'pqdW5nbGUgYnVubnkKc2FuZCBtb25rZXkKc2llZyBoZWlsCmhlaWwgaGl0bGVyCmhlaWwKd2hpdGUgcG93ZXIKd2hpdGUgcHJpZGUKZ2FzIHRoZSBqZXdzCjE0ODgKa3lzCmtpbGwgeW91cnNlbGYKa2lsbCB5b3Vyc2VsdmVz' +
  'CmtpbGwgdXJzZWxmCmhhbmcgeW91cnNlbGYKbmVjayB5b3Vyc2VsZgpnbyBkaWUKcmFwaXN0CnJhcGlzdHMKZ3Jvb21lcgpwZWRvCnBlZG9zCnBhZWRvCnBlZG9waGlsZQpwYWVkb3BoaWxlCnBlZG9waGlsZXMKY3AgdHJhZG' +
  'U=');
/** Fine to say, although a list has it or part of it. */
const FINE = ['cockpit', 'cummings', 'cummins', 'cocktail', 'peacock', 'hancock', 'cockatoo', 'cockatrice', 'woodcock', 'hitchcock', 'dick tracy', 'moby dick', 'dickinson', 'cofagrigus', 'sussex', 'essex', 'middlesex', 'unisex', 'scatterbug', 'scatter', 'pussy willow', 'therapist', 'grape', 'drape', 'scrape', 'trapeze', 'rapeseed', 'shiitake', 'title', 'titan', 'swank'];
/** Ordinary English words and names that mean something else in another language. */
const ENGLISH = new Set('bander biga bimbo bite bitte bonze bourree burro comer concha corno fava finocchio fitte franc gerbe gotten hard heterosexual hijra homosexual inferno mama mona mose mufti muts nicht olla paal pataka pele perse peter pica pina pinto pipi poot regina rosette sike stake tanga trio wippen'.split(' '));

const LETTER = /[\p{L}\p{N}]/u, words = (text: string): string[] => text.match(/[\p{L}\p{N}]+/gu) ?? [];
/** Scripts that do not put spaces between words: there only the match itself goes, not everything around it. */
const DENSE_LETTER = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u;
/** Small letters without accents, so that one entry covers every way to write it. */
const flat = (text: string) => text.toLowerCase().replace(/ß/g, 'ss').normalize('NFKD').replace(/\p{M}/gu, '').normalize('NFC');
/** Numbers, signs and foreign letters that stand in for a Latin one. */
const LOOKS: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i', '|': 'i', '\u0430': 'a', '\u0435': 'e', '\u043e': 'o', '\u0440': 'p', '\u0441': 'c', '\u0443': 'y', '\u0445': 'x', '\u0456': 'i', '\u0455': 's', '\u03bf': 'o', '\u03b1': 'a', '\u03b9': 'i', '\u03ba': 'k', '\u043a': 'k' };
const plain = (text: string) => [...flat(text)].map(c => LOOKS[c] ?? c).join('');
const once = (text: string) => text.replace(/(.)\1+/gu, '$1'), drawn = (text: string) => text.replace(/(.)\1{2,}/gu, '$1');
/** Entries that turn into an everyday word once double letters are gone. */
const FAIR = new Set(['con', 'cons', 'gok', 'goks']);

const data = englishDataset.build(), english = new RegExpMatcher({ ...data, whitelistedTerms: [...data.whitelistedTerms ?? [], ...FINE], ...englishRecommendedTransformers });
const single = new Set<string>(), several: string[] = [], dense: string[] = [];
for (const [language, list] of Object.entries(lists as Record<string, string[]>)) if (language !== 'en') for (const entry of list) {
  const word = flat(entry); if (DENSE_LETTER.test(word)) { if ([...word].length > 1) dense.push(word); } else if (/\s/.test(word)) several.push(word); else if (word.length > 3 && !ENGLISH.has(word)) single.add(word);
}
const CODES = new Set(wordlist);

/** One line of ordinary text: no invisible characters, no towers of accents, not longer than allowed. */
export const tidy = (text: string) => [...text.normalize('NFC').replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ').replace(/[\u200B\u200E\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00AD]/gu, '').replace(/(\p{M}{2})\p{M}+/gu, '$1').replace(/\s+/g, ' ').trim()].slice(0, MAX_TEXT).join('').trim();

/** Pushes "s p e l l e d" words together. `runs`: where each of them was in the message. */
function joined(text: string): { text: string; runs: { from: number; to: number; word: string }[] } {
  const runs: { from: number; to: number; word: string }[] = [];
  const out = text.replace(/(?<![\p{L}\p{N}])[\p{L}\p{N}@$!](?:[\s.,_*-]{1,3}[\p{L}\p{N}@$!](?![\p{L}\p{N}])){2,}/gu, (run: string, from: number) => { const word = run.replace(/[\s.,_*-]/g, ''); runs.push({ from, to: from + run.length, word }); return word; });
  return { text: out, runs };
}
function refused(text: string): string | undefined {
  if (/https?:|www\.|[\p{L}\p{N}-]+(?:(?:\.|\s?\(dot\)\s?|\sdot\s)(?:com|net|org|io|xyz|app|gg|me|link|fi|fun|finance|site|top|club|online|live|vip|info|ru|cn|co|dev|gift|gifts|claim|claims|click|shop|store|sol|eth|ly)|\s?\.\s?(?:com|net|org|io|xyz|gg))(?![\p{L}\p{N}])/iu.test(text)) return WHY.link;
  if (/0x[0-9a-f]{16,}|(?<![A-Za-z0-9])(?=[A-Za-z]*\d)(?=[a-z\d]*[A-Z])[1-9A-HJ-NP-Za-km-z]{26,90}(?![A-Za-z0-9])|bc1[a-z0-9]{20,}/iu.test(text) && !/^(.)\1+$/u.test(text)) return WHY.wallet;
  const said = words(text.toLowerCase()), codes = said.filter(w => CODES.has(w)).length; if (codes >= 11 && codes >= said.length * 0.9) return WHY.phrase;
  // Slurs are looked for in the message as it is, with look-alikes swapped back, and with spelled-out words pushed together.
  const spelled = joined(text), pushed = new Set(spelled.runs.map(r => plain(r.word)));
  if (/(?<![\p{L}\p{N}])k{3,}(?![\p{L}\p{N}])/iu.test(spelled.text) || MORE.some(word => word.includes(' ') && pushed.has(word.replaceAll(' ', '')))) return WHY.hate;
  for (const way of new Set([text, spelled.text])) {
    if (english.getAllMatches(way).some(m => SLURS.has(englishDataset.getPayloadWithPhraseMetadata(m).phraseMetadata?.originalWord ?? ''))) return WHY.hate;
    const line = (list: string[]) => ` ${list.join(' ')} `, asIs = line(words(flat(way))), swapped = line(words(plain(way))), tight = line(words(plain(way)).map(once)), trimmed = line(words(plain(way)).map(drawn));
    for (const word of MORE) { const short = once(word); if (asIs.includes(` ${word} `) || swapped.includes(` ${word} `) || trimmed.includes(` ${word} `) || (word.length > 3 && !FAIR.has(short) && tight.includes(` ${short} `))) return WHY.hate; }
  }
  return undefined;
}

/** What will be shown, or why nothing is. */
export function clean(input: string): Cleaned {
  const text = tidy(input); if (!words(text).length && !/\p{Extended_Pictographic}|[?!+]/u.test(text)) return { why: WHY.empty };
  const why = refused(text); if (why) return { why };
  const out: [number, number][] = english.getAllMatches(text).map(m => [m.startIndex, m.endIndex + 1]);
  for (const r of joined(text).runs) if (english.hasMatch(r.word)) out.push([r.from, r.to]);
  for (const m of text.matchAll(/[\p{L}\p{N}]+/gu)) if (single.has(flat(m[0])) || single.has(plain(m[0]))) out.push([m.index, m.index + m[0].length]);
  // Where the small version has the same length, a place in it is the same place in the message. Otherwise everything goes.
  const small = flat(text), same = small.length === text.length, spot = (at: number, length: number) => { out.push(same ? [at, at + length] : [0, text.length]); };
  for (const phrase of several) { const at = ` ${small} `.indexOf(` ${phrase} `); if (at >= 0) spot(at, phrase.length); }
  for (const word of dense) for (let at = small.indexOf(word); at >= 0; at = small.indexOf(word, at + 1)) spot(at, word.length);
  if (!out.length) return { text };
  // The whole word goes, not only the part that matched.
  const gone = new Uint8Array(text.length), more = (at: number) => at >= 0 && at < text.length && LETTER.test(text[at]!) && !DENSE_LETTER.test(text[at]!);
  for (let [from, to] of out) { while (more(from) && more(from - 1)) from--; while (more(to - 1) && more(to)) to++; gone.fill(1, from, to); }
  let shown = ''; for (let i = 0; i < text.length; i++) if (!gone[i]) shown += text[i]; else if (!gone[i - 1]) shown += '•••';
  return { text: shown };
}
