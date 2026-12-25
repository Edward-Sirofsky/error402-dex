// Everything the wallet needs from the phone itself, in one small list. The app fills it in with the phone's own secure
// storage and cryptography (device-phone.ts), and the tests with a stand-in, so all rules can be tested without a phone.
export type Bio = 'face' | 'finger' | null;
export interface Device {
  random: (length: number) => Uint8Array;
  /** PBKDF2 with HMAC-SHA-512, done by the phone's own library because JavaScript would be far too slow. */
  stretch: (password: Uint8Array, salt: Uint8Array, rounds: number, length: number) => Promise<Uint8Array>;
  /** Encrypted by a key inside the phone's security chip. Never part of a backup and never on another phone. */
  secret: { get: (name: string) => Promise<string | null>; set: (name: string, value: string) => Promise<void>; drop: (name: string) => Promise<void> };
  /** The same, but the chip itself only opens it for the owner's face or finger. */
  guarded: { kind: () => Promise<Bio>; get: (name: string, why: string) => Promise<string | null>; set: (name: string, value: string, why: string) => Promise<void>; drop: (name: string) => Promise<void> };
  /** Milliseconds since the phone was switched on. Unlike the clock, nobody can turn it forward. */
  uptime: () => number;
}
/** Something the person can read and act on. */
export class WalletError extends Error { constructor(message: string, readonly kind: 'wrong-pin' | 'wait' | 'closed' | 'lost' | 'other' = 'other', readonly until = 0) { super(message); this.name = 'WalletError'; } }
/** Overwrites secrets as soon as they are no longer needed. */
export const wipe = (...parts: (Uint8Array | null | undefined)[]): void => { for (const part of parts) part?.fill(0); };
