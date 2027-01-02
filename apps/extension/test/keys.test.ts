// The extension and the phone have to make the same wallet from the same words, and the real browser cryptography has to agree
// with the phone's. The values are from the public test lists of BIP39, BIP44 and BIP84.
import { pbkdf2Sync } from 'node:crypto';
import { expect, it } from 'vitest';
import { fromWords, toSeed } from '../../wallet/src/core/phrase';
import { keysFrom } from '../../wallet/src/core/keys';
import './browser';
import { phone } from '../src/wallet/device';
it('makes the same addresses as the phone', async () => { const k = keysFrom(await toSeed(fromWords('abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'.split(' ')), phone)); expect(k.addresses).toEqual({ evm: '0x9858EfFD232B4033E47d90003D41EC34EcaEda94', solana: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk', bitcoin: 'bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu' }); });
it('stretches like every other PBKDF2', async () => { const p = new TextEncoder().encode('green Kettle 47 runs!'), s = phone.random(32); expect(Buffer.from(await phone.stretch(p, s, 1_000_000, 32)).toString('hex')).toBe(pbkdf2Sync(p, s, 1_000_000, 32, 'sha512').toString('hex')); });
it('never gives the same chance twice', () => { expect(new Set(Array.from({ length: 200 }, () => Buffer.from(phone.random(16)).toString('hex'))).size).toBe(200); });
