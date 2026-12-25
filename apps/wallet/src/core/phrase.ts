// The 12 or 24 words (BIP-39). Whoever has them has the coins, so they are made on the phone and only ever shown to the owner.
import { entropyToMnemonic, mnemonicToEntropy } from '@scure/bip39';
import { wordlist } from '@scure/bip39/wordlists/english';
import { sha256 } from '@noble/hashes/sha2';
import { WalletError, wipe, type Device } from './device';

export const WORDS: readonly string[] = wordlist;
const known = new Set(wordlist);
export const isWord = (word: string): boolean => known.has(word);
export const newEntropy = (device: Pick<Device, 'random'>, words: 12 | 24 = 12): Uint8Array => {
  const bytes = device.random(words === 12 ? 16 : 32);
  // A broken random source must never lead to a wallet that somebody else can guess.
  if (bytes.length !== (words === 12 ? 16 : 32) || new Set(bytes).size < 6) throw new WalletError('This phone did not give good random numbers, so no wallet was made. Restart the phone and try again.');
  return bytes;
};
/** As text, only for showing it to the owner. */
export const toWords = (entropy: Uint8Array): string[] => entropyToMnemonic(entropy, wordlist).split(' ');
export function fromWords(words: readonly string[]): Uint8Array {
  const clean = words.map(w => w.trim().toLowerCase()).filter(Boolean);
  if (clean.length !== 12 && clean.length !== 24) throw new WalletError(`A recovery phrase has 12 or 24 words. This has ${clean.length}.`);
  const wrong = clean.findIndex(w => !known.has(w)); if (wrong >= 0) throw new WalletError(`Word ${wrong + 1} is not in the list of recovery words. Check the spelling.`);
  try { return mnemonicToEntropy(clean.join(' '), wordlist); } catch { throw new WalletError('These words do not belong together. One of them is wrong or in the wrong place.'); }
}
/** Up to `most` words that start with what was typed. */
export const suggest = (start: string, most = 4): string[] => { const s = start.trim().toLowerCase(); return s ? wordlist.filter(w => w.startsWith(s)).slice(0, most) : []; };

/** The phrase as bytes, without ever making a text out of it: texts cannot be erased from memory, bytes can. */
export function phraseBytes(entropy: Uint8Array): Uint8Array {
  const check = sha256(entropy)[0]!, bits = entropy.length * 8, count = (bits + bits / 32) / 11, all = new Uint8Array(entropy.length + 1); all.set(entropy); all[entropy.length] = check;
  const picked = Array.from({ length: count }, (_, n) => { let index = 0; for (let b = n * 11; b < n * 11 + 11; b++) index = index << 1 | (all[b >> 3]! >> (7 - (b & 7)) & 1); return index; });
  const out = new Uint8Array(picked.reduce((sum, i) => sum + wordlist[i]!.length + 1, -1)); let at = 0;
  picked.forEach((i, n) => { if (n) out[at++] = 32; const w = wordlist[i]!; for (let c = 0; c < w.length; c++) out[at++] = w.charCodeAt(c); }); wipe(all); picked.fill(0); return out;
}
const SALT = Uint8Array.from('mnemonic', c => c.charCodeAt(0));
/** The 64 byte seed that every key is made from. The caller wipes it. */
export async function toSeed(entropy: Uint8Array, device: Pick<Device, 'stretch'>): Promise<Uint8Array> { const bytes = phraseBytes(entropy); try { return await device.stretch(bytes, SALT, 2048, 64); } finally { wipe(bytes); } }
