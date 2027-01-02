// A pretend browser for the tests: storage, tabs, windows and alarms, just enough of each.
import { vi } from 'vitest';
type Change = Record<string, { oldValue?: unknown; newValue?: unknown }>;
const copy = <T,>(v: T): T => v === undefined ? v : JSON.parse(JSON.stringify(v)) as T;
function area() {
  const data = new Map<string, unknown>(), ears = new Set<(c: Change) => void>(), say = (c: Change) => { for (const e of [...ears]) e(copy(c)); }, names = (k: string | string[] | null) => k === null ? [...data.keys()] : [k].flat();
  return { data, level: '', get: async (k: string | string[] | null) => Object.fromEntries(names(k).filter(n => data.has(n)).map(n => [n, copy(data.get(n))])), set: async (o: Record<string, unknown>) => { const c: Change = {}; for (const [k, v] of Object.entries(o)) { c[k] = { oldValue: data.get(k), newValue: copy(v) }; data.set(k, copy(v)); } say(c); }, remove: async (k: string | string[]) => { const c: Change = {}; for (const n of names(k)) if (data.has(n)) { c[n] = { oldValue: data.get(n) }; data.delete(n); } if (Object.keys(c).length) say(c); }, setAccessLevel: async function (this: { level: string }, { accessLevel }: { accessLevel: string }) { this.level = accessLevel; }, onChanged: { addListener: (f: (c: Change) => void) => ears.add(f) }, clear: () => { data.clear(); } };
}
const event = <F extends (...a: never[]) => unknown>() => { const list = new Set<F>(); return { list, addListener: (f: F) => { list.add(f); } }; };
export const fake = {
  storage: { local: area(), session: area() }, sent: [] as { tab: number; m: { id?: string; ping?: true; say?: unknown }; doc: string }[], alive: true, pages: [{ id: 7 }] as { id: number; url?: string }[], windowsOpen: new Map<number, { url: string }>(), alarmAt: new Map<string, number>(), next: 1,
  runtime: { id: 'test-extension', onMessage: event<(m: unknown, s: unknown, r: (v: unknown) => void) => unknown>(), onInstalled: event<(d: { reason: string }) => unknown>(), getManifest: () => ({ version: '1.0.0' }) },
  tabs: { sendMessage: async (tab: number, m: never, o: { documentId: string }) => { if (!fake.alive) throw new Error('No page'); fake.sent.push({ tab, m, doc: o?.documentId }); return true; }, query: async (): Promise<{ id: number; url?: string }[]> => fake.pages, create: vi.fn(), reload: vi.fn(async () => {}) },
  windows: { create: async (o: { url: string }) => { const id = fake.next++; fake.windowsOpen.set(id, o); return { id }; }, get: async (id: number) => { if (!fake.windowsOpen.has(id)) throw new Error('gone'); return { id }; }, update: vi.fn(async () => ({})), getLastFocused: async () => ({ left: 0, top: 0, width: 1400 }), onRemoved: event<(id: number) => unknown>() },
  alarms: { create: async (n: string, o: { when: number }) => { fake.alarmAt.set(n, o.when); }, clear: async (n: string) => { fake.alarmAt.delete(n); }, onAlarm: event<(a: { name: string }) => unknown>() },
};
vi.stubGlobal('chrome', fake);
const disk = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => disk.set(k, String(v)), removeItem: (k: string) => disk.delete(k), clear: () => disk.clear() });
export const wipeAll = () => { fake.storage.local.clear(); fake.storage.session.clear(); disk.clear(); fake.sent.length = 0; fake.windowsOpen.clear(); fake.alarmAt.clear(); fake.alive = true; fake.pages = [{ id: 7 }]; };
export const settle = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise(r => setImmediate(r)); };
