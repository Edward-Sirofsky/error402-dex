// Which openings count for a connected wallet, and that a report survives a lost connection.
import { describe, expect, it } from 'vitest';
import { createReporter, openPacks, PLACE } from '../src/packs/rip-report';
import type { Opening } from '../src/packs/Results';
import main from '../src/main.tsx?raw';
import page from '../src/packs/PacksPage.tsx?raw';
import worker from '../hosting/worker';

const opening = (at: number, replay = false) => ({ at, replay, rips: ['a', 'b', 'c'].map(key => ({ key })) }) as unknown as Opening;
function setup(answers: number[], broken = false) {
  const kept = new Map<string, string>(), sent: { wallet: string; opened: { id: string; pack: string; ago: number }[] }[] = [], clock = { now: 1_000_000, waits: [] as { run: () => void; ms: number }[] };
  const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { if (broken) throw new Error('full'); kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } };
  const make = () => createReporter({ storage: () => storage, now: () => clock.now, wait: (run, ms) => { clock.waits.push({ run, ms }); return () => {}; }, post: async body => { sent.push(JSON.parse(body)); const answer = answers.shift() ?? 200; if (!answer) throw new Error('offline'); return answer; } });
  return { kept, sent, clock, make, settle: () => new Promise(r => setTimeout(r, 5)) };
}

describe('what counts', () => {
  it('counts a pack once its foil is gone, one after the other', () => {
    for (const phase of ['browse', 'clearing', 'sealed', 'melting', 'climbing', 'selling'] as const) expect(openPacks(opening(0), phase)).toEqual([]);
    expect(openPacks(opening(0), 'facedown')).toEqual(['a']); expect(openPacks(opening(1), 'shown')).toEqual(['a', 'b']); expect(openPacks(opening(1), 'tally')).toEqual(['a', 'b', 'c']);
  });
  it('never counts a replay, or a battle', () => { for (const phase of ['facedown', 'turning', 'shown', 'tally'] as const) expect(openPacks(opening(0, true), phase)).toEqual([]); expect(openPacks(null, 'battle')).toEqual([]); });
  it('gets the connected address from the page around it', () => { expect(main).toContain('wallet={connection?.address}'); expect(page).toMatch(/holder\.current && ids\.length\) ripReport\.add/); expect(page).toContain('<ShareSheet {...sharing} wallet={wallet}'); });
});
describe('reports', () => {
  it('sends an opening at once and forgets it', async () => {
    const s = setup([]); s.make().add('0xann', 'p_50', ['a']); await s.settle(); expect(s.sent).toEqual([{ wallet: '0xann', opened: [{ id: 'a', pack: 'p_50', ago: 0 }] }]); expect(s.kept.size).toBe(0);
  });
  it('tries again later, and still says when the pack was opened', async () => {
    const s = setup([0, 503, 200]); s.make().add('0xann', 'p_50', ['a']); await s.settle(); expect(s.clock.waits.map(w => w.ms)).toEqual([2000]); expect(s.kept.get(PLACE)).toContain('"a"');
    s.clock.now += 2000; s.clock.waits[0]!.run(); await s.settle(); expect(s.clock.waits.map(w => w.ms)).toEqual([2000, 4000]); s.clock.now += 4000; s.clock.waits[1]!.run(); await s.settle();
    expect(s.sent.at(-1)!.opened).toEqual([{ id: 'a', pack: 'p_50', ago: 6000 }]); expect(s.kept.size).toBe(0);
  });
  it('picks up what an earlier visit could not send, but not for ever', async () => {
    const s = setup([0]); s.make().add('0xann', 'p_50', ['a']); await s.settle(); s.clock.now += 3_600_000; await s.make().send(); expect(s.sent.at(-1)!.opened[0]).toMatchObject({ id: 'a', ago: 3_600_000 });
    const old = setup([0]); old.make().add('0xann', 'p_50', ['a']); await old.settle(); old.clock.now += 8 * 86_400_000; await old.make().send(); expect(old.sent).toHaveLength(1);
  });
  it('keeps wallets apart, sends ten at a time and drops what is refused', async () => {
    const s = setup([0, 400]), r = s.make(); r.add('0xann', 'p_50', Array.from({ length: 12 }, (_, i) => `a${i}`)); r.add('0xbob', 'p_50', ['b']); await s.settle(); await r.send(); await s.settle();
    expect(s.sent.map(x => [x.wallet, x.opened.length])).toEqual([['0xann', 10], ['0xann', 10], ['0xann', 2], ['0xbob', 1]]); expect(s.kept.size).toBe(0);
  });
  it('works when the browser stores nothing', async () => { const s = setup([0], true), r = s.make(); r.add('0xann', 'p_50', ['a']); await s.settle(); await r.send(); expect(s.sent).toHaveLength(2); });
});
it('answers campaign sites at its public address only, and says so when there is no database', async () => {
  const ask = (host: string) => worker.fetch(new Request(`https://${host}/api/rips?wallet=0x${'a'.repeat(40)}&since=0`), { ASSETS: { fetch: async () => new Response('page') } }, { waitUntil: () => {} });
  expect((await ask('beta.error402.io')).status).toBe(503); expect((await ask('evil.example')).status).toBe(404);
});
