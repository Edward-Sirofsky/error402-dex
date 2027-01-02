import { beforeEach, expect, it } from 'vitest';
import { SITES as OURS } from '../../wallet/src/net/site';
import { NEAR, readToPage, readToWallet, toPage, toWallet, type ToWallet } from '../../../packages/pair/src/near';
import { fake, settle, wipeAll } from './browser';
import '../src/background';
const ORIGIN = 'http://localhost:4020', ME = { evm: '0x9858EfFD232B4033E47d90003D41EC34EcaEda94', solana: 'HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk' }, SWAP = { do: 'swap', n: 11, chain: 'solana', from: 'So11111111111111111111111111111111111111112', to: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', input: '1000', slippageBps: null } as const;
const sender = { id: 'test-extension', origin: ORIGIN, tab: { id: 7 }, frameId: 0, documentId: 'doc-1' };
const say = (what: unknown, from: unknown = sender) => new Promise<unknown>(ok => { let used = false; for (const f of fake.runtime.onMessage.list) if (f(what, from, ok) === true) used = true; if (!used) ok('ignored'); });
const entries = () => [...fake.storage.session.data].filter(([k]) => k.startsWith('ask.')).map(([, v]) => v as Record<string, unknown>), ask = (what: unknown) => toWallet('q', { do: 'ask', ask: what } as ToWallet);
const connected = async () => { await fake.storage.local.set({ '402.vault': '{}', '402.sites': { [ORIGIN]: { ...ME, at: 1 } } }); };
beforeEach(async () => { await settle(); wipeAll(); });

it('only reads the short list of messages', () => {
  expect(readToWallet(toWallet('a', { do: 'connect', silent: false }))).toEqual({ id: 'a', say: { do: 'connect', silent: false } }); expect(readToWallet(ask(SWAP))?.say).toEqual({ do: 'ask', ask: SWAP });
  for (const bad of [null, 1, 'x', {}, { near: NEAR }, toPage('a', { do: 'gone' }), toWallet('a', { do: 'words' } as never), toWallet('<b>', { do: 'here' }), ask({ do: 'pay', n: 1, to: ME.evm }), ask({ ...SWAP, slippageBps: 9999 }), ask({ ...SWAP, input: '-1' })]) expect(readToWallet(bad)).toBeNull();
  expect(readToPage(toPage('a', { do: 'hello', ...ME }))?.say).toEqual({ do: 'hello', ...ME }); expect(readToPage(toPage('a', { do: 'hello', evm: 'x', solana: 'y' }))).toBeNull(); expect(readToPage(toWallet('a', { do: 'here' }))).toBeNull();
});
it('listens to our own website only, and only to the page itself', async () => {
  await connected(); for (const from of [{ ...sender, origin: 'https://evil.example' }, { ...sender, origin: 'https://beta.error402.io.evil.example' }, { ...sender, origin: undefined }, { ...sender, frameId: 3 }, { ...sender, id: 'other-extension' }, { ...sender, tab: undefined }, { ...sender, documentId: undefined }]) expect(await say(ask(SWAP), from)).toBe('ignored'); expect(entries()).toEqual([]); expect(fake.windowsOpen.size).toBe(0);
});
it('shows the addresses only after the owner allowed it', async () => {
  await fake.storage.local.set({ '402.vault': '{}' }); expect(await say(toWallet('s', { do: 'connect', silent: true }))).toMatchObject({ do: 'no', closed: true }); expect(fake.windowsOpen.size).toBe(0);
  expect(await say(toWallet('c', { do: 'connect', silent: false }))).toBeNull(); expect(entries()).toMatchObject([{ what: { do: 'connect' }, id: 'c', tab: 7, doc: 'doc-1', origin: ORIGIN }]); expect(fake.windowsOpen.size).toBe(1);
  await connected(); expect(await say(toWallet('s2', { do: 'connect', silent: true }))).toEqual({ do: 'hello', ...ME }); await fake.storage.local.remove('402.vault'); expect(await say(toWallet('s3', { do: 'connect', silent: true }))).toMatchObject({ do: 'no' });
});
it('asks nothing of a wallet that is not connected', async () => { await fake.storage.local.set({ '402.vault': '{}' }); expect(await say(ask(SWAP))).toMatchObject({ do: 'no', n: 11 }); expect(entries()).toEqual([]); });
it('opens one window for many questions, and not more than five', async () => { await connected(); const all = await Promise.all([1, 2, 3, 4, 5, 6].map(n => say(ask({ ...SWAP, n })))); expect(fake.windowsOpen.size).toBe(1); expect(entries()).toHaveLength(5); expect(all.filter(a => a !== null)).toEqual([{ do: 'no', n: 6, say: 'Too many questions at once.' }]); });
it('says no for everything when the window is closed, and says so when something was already on its way', async () => {
  await connected(); await say(ask(SWAP)); await say(ask({ ...SWAP, n: 12 })); const [first] = entries(); await fake.storage.session.set({ [first!.key as string]: { ...first, taken: true, sent: 'A'.repeat(64) } }); const [id] = [...fake.windowsOpen.keys()]; for (const f of fake.windows.onRemoved.list) f(id!); await settle(); expect(entries()).toEqual([]);
  const said = fake.sent.map(s => s.m.say as Record<string, unknown>); expect(said).toHaveLength(2); expect(said.find(s => s.n === 11)).toMatchObject({ do: 'no', sent: true, id: 'A'.repeat(64) }); expect(said.find(s => s.n === 12)).toMatchObject({ do: 'no', closed: true }); expect(said.find(s => s.n === 12)).not.toHaveProperty('sent'); expect(fake.sent.every(s => s.doc === 'doc-1' && s.tab === 7)).toBe(true);
});
it('the website can take a question back, but not one that the owner already approved', async () => {
  await connected(); await say(ask(SWAP)); await say(ask({ do: 'drop', n: 11 })); expect(entries()).toMatchObject([{ dropped: true }]); fake.windowsOpen.clear(); await say(ask({ ...SWAP, n: 13 })); const a = entries().find(e => (e.what as { n: number }).n === 13)!; await fake.storage.session.set({ [a.key as string]: { ...a, taken: true } }); expect(await say(ask({ do: 'drop', n: 13 }))).toBeNull(); expect(entries().find(e => e.key === a.key)).toMatchObject({ taken: true }); expect(entries().find(e => e.key === a.key)).not.toHaveProperty('dropped');
});
it('tells the page when it is not allowed any more', async () => { await connected(); await say(toWallet('l', { do: 'leave' })); await settle(); expect(fake.storage.local.data.get('402.sites')).toEqual({}); expect(fake.sent.at(-1)).toMatchObject({ tab: 7, m: { say: { do: 'gone' } } }); });
it('locks in time, even when no window is open', async () => { await fake.storage.session.set({ open: { key: 'a'.repeat(64), me: { ...ME, bitcoin: 'bc1' }, until: Date.now() - 1 } }); for (const f of fake.alarms.onAlarm.list) f({ name: 'lock' }); await settle(); expect(fake.storage.session.data.has('open')).toBe(false); await fake.storage.session.set({ open: { key: null, me: { ...ME, bitcoin: 'bc1' }, until: Date.now() + 9000 } }); for (const f of fake.alarms.onAlarm.list) f({ name: 'lock' }); await settle(); expect(fake.storage.session.data.has('open')).toBe(true); });

it('loads our website again when it was open before the wallet came, and leaves every other page alone', async () => {
  const tell = (reason: string) => { for (const f of fake.runtime.onInstalled.list) f({ reason }); }; fake.tabs.reload.mockClear(); fake.tabs.create.mockClear();
  fake.pages = [{ id: 3, url: `${OURS[0]}/#trade` }, { id: 4, url: 'https://elsewhere.example/' }, { id: 5, url: `${OURS[0]}.elsewhere.example/` }];
  tell('update'); await settle(); expect(fake.tabs.reload).not.toHaveBeenCalled(); expect(fake.tabs.create).not.toHaveBeenCalled();
  tell('install'); await settle(); expect(fake.tabs.reload).not.toHaveBeenCalled(); // That page already has the wallet in it.
  fake.alive = false; tell('install'); await settle(); expect(fake.tabs.reload.mock.calls).toEqual([[3]]);
});
