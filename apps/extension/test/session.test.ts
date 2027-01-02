import { beforeEach, expect, it, vi } from 'vitest';
import { fromWords } from '../../wallet/src/core/phrase';
import { fake, settle, wipeAll } from './browser';
import { BY_PASSWORD, refuse, strength } from '../src/wallet/password';
// The real number of rounds is checked below. The other tests use a few, or they would take minutes.
const WORDS = 'abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about'.split(' '), GOOD = 'green Kettle 47 runs!', memory = fake.storage.session.data, disk = fake.storage.local.data;
const load = async () => { vi.resetModules(); const p = await import('../src/wallet/password'); p.BY_PASSWORD.rounds = 50; const s = await import('../src/wallet/session'); await s.start(); return s; };
beforeEach(() => { vi.useRealTimers(); wipeAll(); });

it('stretches a password a million times', () => { expect(BY_PASSWORD.rounds).toBe(1_000_000); });
it('refuses passwords that are short or that everybody tries first', () => {
  for (const bad of ['', 'short', '1234567890', '12345678901234', 'password123', 'Password123!', 'qwertyqwerty', 'aaaaaaaaaaaaaaaa', 'error402error402', 'bitcoin2026', 'P@ssw0rd2026', 'abcabcabcabc', 'x'.repeat(201)]) expect(refuse(bad), bad).toBeTruthy();
  for (const good of [GOOD, 'my dog eats blue socks', 'Tr0ub4dor&3x', 'vlak-98-lucerne', 'zomerhuis aan zee 7']) expect(refuse(good), good).toBeNull(); expect(strength(GOOD)).toBe(3);
});
it('makes a wallet, keeps nothing readable on the disk, and opens it again with the password only', async () => {
  const s = await load(); expect(s.session.get().phase).toBe('welcome'); await s.make(fromWords(WORDS), GOOD, true); expect(s.session.get()).toMatchObject({ phase: 'open', me: { evm: '0x9858EfFD232B4033E47d90003D41EC34EcaEda94' } });
  const stored = JSON.stringify([...disk]) + JSON.stringify(localStorage.getItem('402.written')); for (const secret of ['abandon', GOOD, '9858', 'HAgk14Jp', 'bc1q']) expect(stored).not.toContain(secret); expect([...disk.keys()].sort()).toEqual(['402.chip', '402.vault']);
  s.lock(); await settle(); expect(memory.has('open')).toBe(false); expect(s.session.get()).toMatchObject({ phase: 'locked', me: null });
  await expect(s.unlock('green Kettle 48 runs!')).rejects.toThrow('Wrong password.'); expect(s.session.get().phase).toBe('locked'); await s.unlock(GOOD); expect(s.session.get().phase).toBe('open');
});
it('stays open for the next small window, and locks by itself after the time that was chosen', async () => {
  let s = await load(); await s.make(fromWords(WORDS), GOOD, true); s = await load(); expect(s.session.get().phase).toBe('open'); expect(fake.alarmAt.get('lock')).toBeGreaterThan(Date.now() + 14 * 60_000);
  vi.useFakeTimers({ now: Date.now() + 16 * 60_000, toFake: ['Date'] }); s.late(); expect(s.session.get()).toMatchObject({ phase: 'locked', me: null }); s = await load(); expect(s.session.get().phase).toBe('locked');
});
it('a wallet that is too late cannot be kept open by a click', async () => { const s = await load(); await s.make(fromWords(WORDS), GOOD, true); vi.useFakeTimers({ now: Date.now() + 16 * 60_000, toFake: ['Date'] }); s.touch(); expect(s.session.get().phase).toBe('locked'); await expect(s.withOwner('Pay', true, async () => 1)).rejects.toThrow('locked'); });
it('locks every window at once', async () => { const s = await load(); s.follow(); await s.make(fromWords(WORDS), GOOD, true); await fake.storage.session.remove('open'); await settle(); expect(s.session.get()).toMatchObject({ phase: 'locked', me: null }); });
it('signs a confirmed payment without the password, but never gives away the words without it', async () => {
  const s = await load(); await s.make(fromWords(WORDS), GOOD, true); let signed = ''; await s.withOwner('Send', true, async key => { signed = await s.withKeys(key, async k => k.addresses.evm); }); expect(signed).toBe('0x9858EfFD232B4033E47d90003D41EC34EcaEda94');
  const asked = s.withOwner('Show your recovery words', false, key => s.vault.words(key)); await settle(); expect(s.session.get().ask).toMatchObject({ why: 'Show your recovery words', pay: false }); s.session.get().ask!.closed(); await expect(asked).rejects.toMatchObject({ kind: 'closed' });
});
it('with "every time" the key is not even in memory', async () => {
  const s = await load(); await s.make(fromWords(WORDS), GOOD, true); expect(JSON.stringify(memory.get('open'))).toMatch(/"key":"[0-9a-f]{64}"/); await s.setStrict(true); expect(memory.get('open')).toMatchObject({ key: null });
  const paying = s.withOwner('Send 1 SOL', true, async key => s.withKeys(key, async k => k.addresses.solana)); await settle(); expect(s.session.get().ask).toMatchObject({ why: 'Send 1 SOL', pay: true }); s.session.get().ask!.done(await s.vault.keyByPin(GOOD)); expect(await paying).toBe('HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk');
  s.lock(); await s.unlock(GOOD); expect(memory.get('open')).toMatchObject({ key: null });
});
it('makes guessing slow', async () => { const s = await load(); await s.make(fromWords(WORDS), GOOD, true); s.lock(); for (let i = 0; i < 5; i++) await expect(s.unlock(`wrong guess ${i}`)).rejects.toThrow('Wrong password'); await expect(s.unlock(GOOD)).rejects.toMatchObject({ kind: 'wait' }); });
it('removing takes everything with it', async () => { const s = await load(); await s.make(fromWords(WORDS), GOOD, true); await fake.storage.local.set({ '402.sites': { 'http://localhost:4020': { evm: 'x', solana: 'y', at: 1 } } }); await s.remove(); await settle(); expect([...disk.keys()]).toEqual([]); expect(memory.has('open')).toBe(false); expect(s.session.get().phase).toBe('welcome'); });
it('shuts the script on our website out of the storage', async () => { await load(); await settle(); expect(fake.storage.local.level).toBe('TRUSTED_CONTEXTS'); expect(fake.storage.session.level).toBe('TRUSTED_CONTEXTS'); });
