import { describe, expect, it } from 'vitest';
import { pbkdf2Sync } from 'node:crypto';
import { ed25519 } from '@noble/curves/ed25519';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils';
import { mnemonicToAccount } from 'viem/accounts';
import { fromWords, isWord, newEntropy, phraseBytes, suggest, toSeed, toWords, WORDS } from '../src/core/phrase';
import { keysFrom, solanaKey } from '../src/core/keys';
import { createVault, isPin, pauseAfter, weakPin } from '../src/core/vault';
import { standIn } from './stand-in';

const ABOUT = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about', PIN = '482915', OTHER = '739164';
const keysOf = async (phrase: string) => keysFrom(await toSeed(fromWords(phrase.split(' ')), standIn()));

describe('the phrase', () => {
  it('has the official 2048 words, and only knows those', () => { expect(WORDS.length).toBe(2048); expect([WORDS[0], WORDS[2047]]).toEqual(['abandon', 'zoo']); expect(isWord('zoo')).toBe(true); expect(isWord('zooo')).toBe(false); });
  // Published by the authors of BIP-39 (entropy, words, seed with the password TREZOR is not used here, so words only).
  it.each([['00000000000000000000000000000000', ABOUT], ['7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f', 'legal winner thank year wave sausage worth useful legal winner thank yellow'], ['80808080808080808080808080808080', 'letter advice cage absurd amount doctor acoustic avoid letter advice cage above'], ['9e885d952ad362caeb4efe34a8e91bd2', 'ozone drill grab fiber curtain grace pudding thank cruise elder eight picnic'], ['68a79eaca2324873eacc50cb9c6eca8cc68ea5d936f98787c60c7ebc74e6ce7c', 'hamster diagram private dutch cause delay private meat slide toddler razor book happy fancy gospel tennis maple dilemma loan word shrug inflict delay length']])('matches the published words for %s', (hex, words) => {
    expect(toWords(hexToBytes(hex)).join(' ')).toBe(words); expect(bytesToHex(fromWords(words.split(' ')))).toBe(hex); expect(new TextDecoder().decode(phraseBytes(hexToBytes(hex)))).toBe(words);
  });
  it('makes the same bytes as the library for many random phrases', () => { for (let i = 0; i < 300; i++) { const e = newEntropy(standIn(), i % 2 ? 12 : 24); expect(new TextDecoder().decode(phraseBytes(e))).toBe(toWords(e).join(' ')); } });
  it('makes the standard seed', async () => { const seed = await toSeed(fromWords(ABOUT.split(' ')), standIn()); expect(bytesToHex(seed)).toBe(pbkdf2Sync(ABOUT, 'mnemonic', 2048, 64, 'sha512').toString('hex')); expect(bytesToHex(seed).slice(0, 32)).toBe('5eb00bbddcf069084889a8ab91555681'); });
  it('says what is wrong with a typed phrase', () => {
    expect(() => fromWords(['abandon'])).toThrow('12 or 24'); expect(() => fromWords(ABOUT.replace('about', 'abuot').split(' '))).toThrow('Word 12'); expect(() => fromWords(ABOUT.replace('about', 'zoo').split(' '))).toThrow('do not belong together');
    expect(bytesToHex(fromWords(ABOUT.toUpperCase().split(' ').map(w => ` ${w} `)))).toBe('00000000000000000000000000000000');
  });
  it('refuses a phone whose random numbers are broken', () => { expect(() => newEntropy({ random: n => new Uint8Array(n) })).toThrow('good random'); expect(() => newEntropy({ random: () => new Uint8Array(4) })).toThrow('good random'); });
  it('suggests words from their first letters', () => { expect(suggest('aban')).toEqual(['abandon']); expect(suggest('')).toEqual([]); expect(suggest('zo')).toEqual(['zone', 'zoo']); });
});

describe('the keys', () => {
  it('gives the same accounts as MetaMask, Core and Phantom for a well-known test phrase', async () => { const k = await keysOf(ABOUT); expect(k.addresses).toEqual({ evm: '0x9858EfFD232B4033E47d90003D41EC34EcaEda94', bitcoin: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu', solana: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk' }); });
  it('agrees with another library for random phrases', async () => { for (let i = 0; i < 25; i++) { const words = toWords(newEntropy(standIn(), i % 2 ? 12 : 24)).join(' '); expect((await keysOf(words)).addresses.evm).toBe(mnemonicToAccount(words).address); } });
  // SLIP-0010, test vector 1 for ed25519.
  it('follows the published steps for Solana keys', () => {
    const seed = hexToBytes('000102030405060708090a0b0c0d0e0f'); expect(bytesToHex(solanaKey(seed, "m/0'"))).toBe('68e0fe46dfb67e368c75379acec591dad19df3cde26e63b93a8e704f1dade7a3');
    expect(bytesToHex(solanaKey(seed, "m/0'/1'/2'/2'/1000000000'"))).toBe('8f94d394a8e8fd6b1bc2f3f49f5c47e385281d5c17e65324b0f62483e37e8793'); expect(() => solanaKey(seed, 'm/0')).toThrow('hardened');
  });
  it('erases the seed at once and the keys on request', async () => { const seed = await toSeed(fromWords(ABOUT.split(' ')), standIn()), k = keysFrom(seed); expect(seed.every(b => b === 0)).toBe(true); expect(ed25519.getPublicKey(k.solana).length).toBe(32); k.wipe(); expect([...k.evm, ...k.solana].every(b => b === 0)).toBe(true); });
});

describe('the vault', () => {
  const made = async (options = {}) => { const phone = standIn(options), vault = createVault(phone), addresses = await vault.create(fromWords(ABOUT.split(' ')), PIN); return { phone, vault, addresses }; };
  it('opens with the PIN, shows the words and signs with the right keys', async () => { const { vault, addresses } = await made(), key = await vault.keyByPin(PIN); expect(await vault.addresses(key)).toEqual(addresses); expect((await vault.words(key)).join(' ')).toBe(ABOUT); expect(await vault.withKeys(key, async k => k.addresses)).toEqual(addresses); });
  it('erases the keys after use, also when signing fails', async () => {
    const { vault } = await made(), key = await vault.keyByPin(PIN); let seen: Uint8Array[] = [];
    await expect(vault.withKeys(key, async k => { seen = [k.evm, k.solana, k.bitcoin]; expect(k.evm.some(Boolean)).toBe(true); throw new Error('no'); })).rejects.toThrow('no'); expect(seen.every(k => k.every(b => b === 0))).toBe(true);
  });
  it('stores nothing readable', async () => { const { phone, vault, addresses } = await made(); await vault.bio.on(await vault.keyByPin(PIN)); const all = [...phone.store.values()].join('\n'); for (const secret of ['abandon', 'about', PIN, addresses.evm, addresses.evm.toLowerCase(), addresses.solana, '0'.repeat(32), '5eb00bbd']) expect(all).not.toContain(secret); });
  it('is useless on another phone, even with the right PIN', async () => { const { phone } = await made(), thief = standIn(); thief.store.set('402.vault', phone.store.get('402.vault')!); await expect(createVault(thief).keyByPin(PIN)).rejects.toThrow('recovery phrase'); thief.store.set('402.chip', 'ab'.repeat(32)); await expect(createVault(thief).keyByPin(PIN)).rejects.toThrow('Wrong PIN'); });
  it('notices every change to what is stored', async () => {
    const { phone, vault } = await made(), good = phone.store.get('402.vault')!, v = JSON.parse(good) as Record<string, string>;
    for (const part of ['key', 'phrase', 'addresses', 'salt']) { const text = v[part]!, at = text.length - 3; phone.store.set('402.vault', JSON.stringify({ ...v, [part]: text.slice(0, at) + (text[at] === '0' ? '1' : '0') + text.slice(at + 1) })); phone.store.delete('402.tries'); await expect((async () => { const k = await vault.keyByPin(PIN); await vault.addresses(k); await vault.words(k); })(), part).rejects.toThrow(); }
    // Swapping two sealed parts is noticed as well.
    phone.store.set('402.vault', JSON.stringify({ ...v, phrase: v.addresses, addresses: v.phrase })); phone.store.delete('402.tries'); await expect((async () => vault.addresses(await vault.keyByPin(PIN)))()).rejects.toThrow();
  });
  it('makes guessing slower and slower, and counts a guess before checking it', async () => {
    const { phone, vault } = await made(); for (let i = 0; i < 4; i++) await expect(vault.keyByPin(OTHER)).rejects.toMatchObject({ kind: 'wrong-pin', until: 0 });
    await expect(vault.keyByPin(OTHER)).rejects.toMatchObject({ kind: 'wrong-pin', until: 30_000 }); const work = phone.stretches; await expect(vault.keyByPin(PIN)).rejects.toMatchObject({ kind: 'wait' }); expect(phone.stretches).toBe(work);
    phone.clock.up += 29_000; expect(await vault.pause()).toBe(1000); phone.clock.up += 1000; await expect(vault.keyByPin(OTHER)).rejects.toMatchObject({ until: 60_000 });
    // Restarting the phone does not help: the wait starts again.
    phone.clock.up = 5000; expect(await vault.pause()).toBe(60_000); phone.clock.up += 10_000; expect(await vault.pause()).toBe(50_000); phone.clock.up += 50_000;
    // The app is closed in the middle of a check.
    const slow = phone.stretch; phone.stretch = async () => { throw new Error('killed'); }; await expect(vault.keyByPin(OTHER)).rejects.toThrow('killed'); phone.stretch = slow; expect(await vault.pause()).toBe(300_000);
    phone.clock.up += 300_000; const key = await vault.keyByPin(PIN); expect(key.length).toBe(32); expect(await vault.pause()).toBe(0); expect(phone.store.has('402.tries')).toBe(false);
  });
  it('waits an hour from the ninth wrong PIN on, and treats a damaged counter as many wrong ones', async () => { expect([4, 5, 6, 7, 8, 9, 50].map(pauseAfter)).toEqual([0, 30_000, 60_000, 300_000, 900_000, 3_600_000, 3_600_000]); const { phone, vault } = await made(); phone.store.set('402.tries', '{broken'); expect(await vault.pause()).toBe(3_600_000); });
  it('refuses PINs everybody tries first', () => { for (const pin of ['000000', '123456', '654321', '121212', '112233', '123123', '111112', '246802', '402402']) expect(weakPin(pin), pin).toBe(pin !== '246802'); for (const pin of [PIN, OTHER, '190382']) expect(weakPin(pin)).toBe(false); expect(isPin('12345')).toBe(false); expect(isPin('12345a')).toBe(false); });
  it('changes the PIN without touching the phrase', async () => { const { phone, vault } = await made(), before = (JSON.parse(phone.store.get('402.vault')!) as { phrase: string }).phrase; await vault.changePin(await vault.keyByPin(PIN), OTHER); await expect(vault.keyByPin(PIN)).rejects.toThrow('Wrong PIN'); expect((await vault.words(await vault.keyByPin(OTHER))).join(' ')).toBe(ABOUT); expect((JSON.parse(phone.store.get('402.vault')!) as { phrase: string }).phrase).toBe(before); await expect(vault.changePin(await vault.keyByPin(OTHER), '111111')).rejects.toThrow('easy to guess'); });
  it('opens with a face or finger only after it was turned on', async () => {
    const { phone, vault } = await made(); await expect(vault.keyByBio('Unlock')).rejects.toThrow('Use your PIN'); await vault.bio.on(await vault.keyByPin(PIN)); expect((await vault.words(await vault.keyByBio('Unlock'))).join(' ')).toBe(ABOUT);
    phone.face.ok = false; await expect(vault.keyByBio('Unlock')).rejects.toThrow('cancelled'); phone.face.ok = true; phone.chipStore.set('402.bio', 'cd'.repeat(32)); await expect(vault.keyByBio('Unlock')).rejects.toThrow('Use your PIN'); expect(phone.chipStore.size).toBe(0);
  });
  it('never writes over a wallet, and removes everything when asked', async () => { const { phone, vault } = await made(); await expect(vault.create(newEntropy(phone), OTHER)).rejects.toThrow('already'); await vault.bio.on(await vault.keyByPin(PIN)); await vault.remove(); expect([phone.store.size, phone.chipStore.size, await vault.exists()]).toEqual([0, 0, false]); });
  it('says so when the phone does not really store it', async () => { const phone = standIn(); phone.secret.set = async (k, v) => { if (k !== '402.vault') phone.store.set(k, v); }; await expect(createVault(phone).create(fromWords(ABOUT.split(' ')), PIN)).rejects.toThrow('could not store'); });
  it('uses the full number of rounds on a real phone', async () => { const { phone } = await made(); expect((JSON.parse(phone.store.get('402.vault')!) as { rounds: number }).rounds).toBeGreaterThanOrEqual(210_000); });
});
