// How the phrase is kept. It is encrypted with a random key. That key exists in two wrapped copies: one opens with the PIN
// together with a secret that never leaves this phone's security chip, the other with the owner's face or finger.
// So a stolen copy of the app's files is useless without the phone, and the phone is useless without the PIN.
// The browser extension uses the same vault. A browser has no such chip, so there it takes a long password instead of a PIN.
import { xchacha20poly1305 } from '@noble/ciphers/chacha';
import { hkdf } from '@noble/hashes/hkdf';
import { sha256 } from '@noble/hashes/sha2';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils';
import { WalletError, wipe, type Bio, type Device } from './device';
import { keysFrom, type Addresses, type Keys } from './keys';
import { toSeed, toWords } from './phrase';

const VAULT = '402.vault', CHIP = '402.chip', TRIES = '402.tries', BIO = '402.bio';
/** Takes a phone about half a second, and somebody who guesses the same for every single guess. */
export const ROUNDS = 210_000;
export const PIN_LENGTH = 6;
type Box = string;
type Stored = { v: 1; rounds: number; salt: string; /** The random key, opened by the PIN. */ key: Box; phrase: Box; /** Sealed too, so nobody can swap the address people pay to. */ addresses: Box };
type Tries = { count: number; /** Phone uptime at the last wrong PIN. */ up: number };

const seal = (key: Uint8Array, nonce: Uint8Array, what: string, text: Uint8Array): Box => bytesToHex(nonce) + bytesToHex(xchacha20poly1305(key, nonce, utf8ToBytes(`402/${what}/1`)).encrypt(text));
const open = (key: Uint8Array, what: string, box: Box): Uint8Array => { const raw = hexToBytes(box); return xchacha20poly1305(key, raw.subarray(0, 24), utf8ToBytes(`402/${what}/1`)).decrypt(raw.subarray(24)); };

/** PINs that are tried first by everybody who finds a phone. */
export function weakPin(pin: string): boolean {
  const d = [...pin].map(Number), step = d[1]! - d[0]!;
  return new Set(d).size < 3 || d.every((n, i) => !i || n - d[i - 1]! === step) || pin.slice(0, 3) === pin.slice(3) || ['112233', '121212', '123321', '102030', '147258', '159753', '696969', '420420', '402402'].includes(pin);
}
export const isPin = (pin: string): boolean => new RegExp(`^\\d{${PIN_LENGTH}}$`).test(pin);
/** How long to wait after so many wrong PINs, in milliseconds. */
export const pauseAfter = (wrong: number): number => wrong < 5 ? 0 : [30_000, 60_000, 300_000, 900_000][wrong - 5] ?? 3_600_000;
/** What opens the wallet, and how the messages call it and the device it is on. */
export type Opener = { name: string; place: string; app: string; rounds: number; /** Could this be one at all? */ fits: (text: string) => boolean; misfit: string; /** Why somebody may not choose this one. */ refuse: (text: string) => string | null };
export const BY_PIN: Opener = { name: 'PIN', place: 'phone', app: 'app', rounds: ROUNDS, fits: isPin, misfit: `Your PIN has ${PIN_LENGTH} digits.`, refuse: pin => !isPin(pin) ? `Choose ${PIN_LENGTH} digits.` : weakPin(pin) ? 'That PIN is easy to guess. Choose another one.' : null };

export function createVault(device: Device, by: Opener = BY_PIN) {
  const read = async (): Promise<Stored | null> => { const text = await device.secret.get(VAULT); if (text === null) return null; const v = JSON.parse(text) as Stored; if (v?.v !== 1) throw new WalletError(`This wallet was made by a newer version of the ${by.app}. Update the ${by.app} to open it.`); return v; };
  const need = async (): Promise<Stored> => { const v = await read(); if (!v) throw new WalletError(`There is no wallet on this ${by.place}.`, 'lost'); return v; };
  const write = async (v: Stored) => { const text = JSON.stringify(v); await device.secret.set(VAULT, text); if (await device.secret.get(VAULT) !== text) throw new WalletError(`This ${by.place} could not store the wallet safely. Nothing was changed.`); };
  const lock = async (pin: string, salt: Uint8Array, rounds: number): Promise<Uint8Array> => {
    const chip = await device.secret.get(CHIP); if (!chip) throw new WalletError(`This ${by.place} lost the secret that protects your wallet. Restore it with your recovery phrase.`, 'lost');
    const digits = utf8ToBytes(pin), stretched = await device.stretch(digits, salt, rounds, 32), both = new Uint8Array(64); both.set(stretched); both.set(hexToBytes(chip), 32);
    const key = hkdf(sha256, both, salt, '402/pin/1', 32); wipe(digits, stretched, both); return key;
  };
  const tries = async (): Promise<Tries> => { try { const t = JSON.parse(await device.secret.get(TRIES) ?? 'null') as Tries | null; return t && Number.isInteger(t.count) && t.count >= 0 && typeof t.up === 'number' ? t : { count: 0, up: 0 }; } catch { return { count: 99, up: device.uptime() }; } };
  /** Milliseconds until the next PIN may be tried. A restarted phone starts the wait again. */
  async function pause(): Promise<number> {
    const t = await tries(), wait = pauseAfter(t.count); if (!wait) return 0; const now = device.uptime();
    if (now < t.up) { await device.secret.set(TRIES, JSON.stringify({ count: t.count, up: now })); return wait; }
    return Math.max(0, t.up + wait - now);
  }
  async function keyByPin(pin: string): Promise<Uint8Array> {
    if (!by.fits(pin)) throw new WalletError(by.misfit, 'wrong-pin');
    const v = await need(), wait = await pause(); if (wait) throw new WalletError(`Too many wrong ${by.name}s. Wait before you try again.`, 'wait', wait);
    // Counted before it is checked, so closing the app in the middle does not give a free guess.
    const before = await tries(); await device.secret.set(TRIES, JSON.stringify({ count: before.count + 1, up: device.uptime() }));
    const lockKey = await lock(pin, hexToBytes(v.salt), v.rounds); let key: Uint8Array;
    try { key = open(lockKey, 'key', v.key); } catch { const left = pauseAfter(before.count + 1); throw new WalletError(left ? `Wrong ${by.name}. You have to wait before the next try.` : `Wrong ${by.name}.`, 'wrong-pin', left); } finally { wipe(lockKey); }
    await device.secret.drop(TRIES); return key;
  }
  async function keyByBio(why: string): Promise<Uint8Array> {
    const found = await device.guarded.get(BIO, why); if (!found) throw new WalletError(`Use your ${by.name} this time.`, 'closed'); const key = hexToBytes(found), v = await need();
    try { wipe(open(key, 'addresses', v.addresses)); } catch { wipe(key); await device.guarded.drop(BIO); throw new WalletError(`Use your ${by.name} this time.`, 'closed'); } return key;
  }
  const keep = async (key: Uint8Array, pin: string, phrase: Box, addresses: Box) => {
    const salt = device.random(32), lockKey = await lock(pin, salt, by.rounds); try { await write({ v: 1, rounds: by.rounds, salt: bytesToHex(salt), key: seal(lockKey, device.random(24), 'key', key), phrase, addresses }); } finally { wipe(lockKey); }
  };
  const addressesOf = (key: Uint8Array, v: Stored): Addresses => { const raw = open(key, 'addresses', v.addresses); return JSON.parse(new TextDecoder().decode(raw)) as Addresses; };
  const good = (pin: string) => { const no = by.refuse(pin); if (no) throw new WalletError(no); };

  return {
    exists: async (): Promise<boolean> => await device.secret.get(VAULT) !== null,
    pause,
    /** Stores a new or a restored wallet. Refuses to write over one that is already here. */
    async create(entropy: Uint8Array, pin: string): Promise<Addresses> {
      good(pin); if (await read()) throw new WalletError(`There already is a wallet on this ${by.place}.`);
      const keys = keysFrom(await toSeed(entropy, device)), addresses = keys.addresses; keys.wipe();
      await device.secret.set(CHIP, bytesToHex(device.random(32))); await device.secret.drop(TRIES); await device.guarded.drop(BIO);
      const key = device.random(32); try { await keep(key, pin, seal(key, device.random(24), 'phrase', entropy), seal(key, device.random(24), 'addresses', utf8ToBytes(JSON.stringify(addresses)))); } finally { wipe(key); }
      return addresses;
    },
    keyByPin, keyByBio,
    /** Throws when a PIN may not be used. */
    check: good,
    /** Who owns this wallet, for showing balances. Needs the key, but never touches the phrase. */
    addresses: async (key: Uint8Array): Promise<Addresses> => addressesOf(key, await need()),
    async words(key: Uint8Array): Promise<string[]> { const entropy = open(key, 'phrase', (await need()).phrase); try { return toWords(entropy); } finally { wipe(entropy); } },
    /** The private keys exist only while `use` runs. */
    async withKeys<T>(key: Uint8Array, use: (keys: Keys) => Promise<T>): Promise<T> {
      const v = await need(), entropy = open(key, 'phrase', v.phrase); let keys: Keys; try { keys = keysFrom(await toSeed(entropy, device)); } finally { wipe(entropy); }
      try { const shown = addressesOf(key, v); if (shown.evm !== keys.addresses.evm || shown.solana !== keys.addresses.solana || shown.bitcoin !== keys.addresses.bitcoin) throw new WalletError('The stored wallet is damaged. Nothing was signed. Restore it with your recovery phrase.', 'lost'); return await use(keys); } finally { keys.wipe(); }
    },
    async changePin(key: Uint8Array, pin: string): Promise<void> { good(pin); const v = await need(); await keep(key, pin, v.phrase, v.addresses); },
    bio: {
      kind: (): Promise<Bio> => device.guarded.kind(),
      on: async (key: Uint8Array): Promise<void> => { await device.guarded.set(BIO, bytesToHex(key), 'Turn on quick unlock'); },
      off: (): Promise<void> => device.guarded.drop(BIO),
    },
    /** Removes everything. Without the written phrase the coins are out of reach after this. */
    async remove(): Promise<void> { await device.guarded.drop(BIO); await device.secret.drop(VAULT); await device.secret.drop(CHIP); await device.secret.drop(TRIES); },
  };
}
export type VaultApi = ReturnType<typeof createVault>;
