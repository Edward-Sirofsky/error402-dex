// A pretend phone for the tests. It counts and records, so the tests can also check what was NOT done.
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import type { Bio, Device } from '../src/core/device';
export type StandIn = Device & { store: Map<string, string>; chipStore: Map<string, string>; clock: { up: number }; asked: string[]; face: { ok: boolean }; stretches: number };
export function standIn({ fast = true, bio = 'finger' as Bio } = {}): StandIn {
  const store = new Map<string, string>(), chipStore = new Map<string, string>(), clock = { up: 1_000_000 }, asked: string[] = [], face = { ok: true };
  const box = (m: Map<string, string>) => ({ set: async (k: string, v: string) => { m.set(k, v); }, drop: async (k: string) => { m.delete(k); } });
  const d: StandIn = { store, chipStore, clock, asked, face, stretches: 0, random: n => new Uint8Array(randomBytes(n)), uptime: () => clock.up,
    // The PIN rounds are cut short here so that hundreds of guesses can be tested; the phrase always gets its real 2048.
    stretch: async (p, s, rounds, length) => { d.stretches++; return new Uint8Array(pbkdf2Sync(p, s, fast && rounds > 2048 ? 10 : rounds, length, 'sha512')); },
    secret: { get: async k => store.get(k) ?? null, ...box(store) },
    guarded: { kind: async () => bio, get: async (k, why) => { asked.push(why); if (!face.ok) throw new Error('cancelled'); return chipStore.get(k) ?? null; }, ...box(chipStore) } };
  return d;
}
