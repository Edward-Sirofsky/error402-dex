import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LookPicker, readLook, shownLook } from '../src/look';
import { createSpent } from '../src/spent';

const me = '0x9f8c163cBA728e99993ABe7495F06c0A3c8Ac8b9', sol = '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', tx = `0x${'ab'.repeat(32)}`, swap = { kind: 'avalanche' as const, id: tx, wallet: me };
function browser(start: Record<string, string> = {}, blocked = false) {
  const kept = new Map(Object.entries(start)), asked: string[] = [], later: (() => void)[] = [], usd: Record<string, number> = {}; let now = 1_000_000, reply: { status: number; body: unknown } | null = { status: 200, body: { state: 'counted' } }, down = false;
  const storage = () => { if (blocked) throw new Error('blocked'); return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); }, removeItem: (k: string) => { kept.delete(k); } }; };
  const open = () => createSpent({ storage, now: () => now, wait: run => { later.push(run); return () => { later.splice(later.indexOf(run), 1); }; }, ask: async (query, body) => { asked.push(body ?? query); if (down) throw new Error('off'); if (body) { if (!reply) throw new Error('off'); return reply; } const wallets = new URLSearchParams(query).getAll('wallet'); return { status: 200, body: { goal: 10_000, wallets: Object.fromEntries(wallets.map(w => [w, usd[w] ?? 0])) } }; } });
  return { kept, asked, later, usd, open, reply: (r: typeof reply) => { reply = r; }, down: (v: boolean) => { down = v; }, pass: (ms: number) => { now += ms; } };
}
const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
describe('the way to Ember', () => {
  it('adds up every wallet that was connected here, and opens at the goal', async () => {
    const b = browser(), s = b.open(); b.usd[me] = 6000; b.usd[sol] = 3999; s.seen(me.toLowerCase()); s.seen(sol); s.seen(me); await settle(); expect(s.get()).toMatchObject({ total: 9999, open: false, fresh: false });
    b.usd[sol] = 4000; await s.check(); expect(s.get()).toMatchObject({ total: 10_000, open: true, fresh: true }); expect(b.open().get()).toMatchObject({ open: true, fresh: true }); s.looked(); expect(s.get().fresh).toBe(false); expect(b.open().get()).toMatchObject({ open: true, fresh: false }); await s.check(); expect(s.get().fresh).toBe(false);
  });
  it('locks again when a browser only claims to be unlocked', async () => { const b = browser({ 'error402-ember': 'open' }), s = b.open(); expect(s.get().open).toBe(true); await s.check(); expect(s.get().open).toBe(false); expect(b.kept.has('error402-ember')).toBe(false); });
  it('keeps what was earned while the server does not answer', async () => { const b = browser({ 'error402-ember': 'open' }), s = b.open(); b.down(true); await s.check(); expect(s.get()).toMatchObject({ open: true, failed: true }); });
  it('reports a payment until it was looked at, also after a refresh', async () => {
    const b = browser(), s = b.open(); b.reply(null); s.add(swap); s.add(swap); await settle(); expect(s.get().checking).toBe(1); expect(b.later).toHaveLength(1);
    const again = b.open(); expect(again.get().checking).toBe(1); b.reply({ status: 200, body: { state: 'waiting' } }); await again.send(); expect(again.get().checking).toBe(1); b.reply({ status: 200, body: { state: 'counted' } }); await again.send(); expect(again.get().checking).toBe(0);
  });
  it('lets go of what will never count, and of what is a week old', async () => { const b = browser(), s = b.open(); b.reply({ status: 409, body: {} }); s.add(swap); await settle(); expect(s.get().checking).toBe(0); b.reply(null); s.add(swap); await settle(); b.pass(8 * 86_400_000); expect(b.open().get().checking).toBe(0); });
  it('works when the browser stores nothing', async () => { const b = browser({}, true), s = b.open(); b.usd[me] = 10_000; s.seen(me); await settle(); expect(s.get()).toMatchObject({ open: true, total: 10_000 }); });
});
describe('the look switch', () => {
  it('shows dark while Ember is locked, and keeps the wish', () => { expect(readLook('ember')).toBe('ember'); expect(shownLook('ember', false)).toBe('dark'); expect(shownLook('ember', true)).toBe('ember'); expect(shownLook('light', false)).toBe('light'); });
  it('offers two looks and a lock', () => { const page = renderToString(createElement(LookPicker, { look: 'dark', onChange: () => {} })); expect(page.match(/role="radio"/g)).toHaveLength(2); expect(page).toContain('Ember, locked'); });
});
