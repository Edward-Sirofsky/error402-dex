// The service worker. It never sees a key, a password or the recovery words. It checks what our website asks, writes it down for
// the wallet's own window, opens that window, and makes sure the wallet locks itself in time.
import { ONE, readToWallet, type ToPage } from '../../../packages/pair/src/near';
import { SITES as OURS } from '../../wallet/src/net/site';
import { allAsked, ASKED, closedReply, MOST_OPEN, tell, WINDOW, type Asked } from './wallet/asked';
import { shut } from './wallet/device';
import { clean, LOCK_ALARM, OPEN, SITES_KEY, type Sites } from './wallet/keep';

void shut(); const { session, local } = chrome.storage;
const no = (n: number, say: string): ToPage => ({ do: 'no', n, say });
/** One after the other, so that two questions at once do not open two windows. */
let line: Promise<unknown> = Promise.resolve(); const inTurn = <T,>(run: () => Promise<T>): Promise<T> => { const next = line.then(run, run); line = next.catch(() => {}); return next; };
const sites = async (): Promise<Sites> => ((await local.get(SITES_KEY))[SITES_KEY] as Sites | undefined) ?? {};
const windowOpen = async (): Promise<number | null> => { const id = (await session.get(WINDOW))[WINDOW] as number | undefined; if (id === undefined) return null; return chrome.windows.get(id).then(() => id, () => null); };
async function show(): Promise<void> {
  const open = await windowOpen(); if (open !== null) { await chrome.windows.update(open, { focused: true }); return; }
  const size = { url: 'index.html?in=window', type: 'popup', focused: true, width: 400, height: 690 } as const, at = await chrome.windows.getLastFocused().catch(() => null);
  // Beside the website if that fits. Chrome refuses a place that is partly off the screen, and then it picks one itself.
  const place = at?.left !== undefined && at.top !== undefined && at.width ? { left: Math.max(0, at.left + at.width - size.width - 24), top: Math.max(0, at.top + 72) } : null, made = await (place ? chrome.windows.create({ ...size, ...place }).catch(() => chrome.windows.create(size)) : chrome.windows.create(size));
  if (made?.id !== undefined) await session.set({ [WINDOW]: made.id });
}
async function hear(raw: unknown, origin: string, tab: number, doc: string): Promise<ToPage | null> {
  const m = readToWallet(raw); if (!m || m.say.do === 'here') return null; const { id, say } = m, seen = (await sites())[origin], there = '402.vault' in await local.get('402.vault');
  if (say.do === 'leave') { const all = await sites(); delete all[origin]; await local.set({ [SITES_KEY]: all }); return null; }
  if (say.do === 'connect') { if (seen && there) return { do: 'hello', evm: seen.evm, solana: seen.solana }; if (say.silent) return { do: 'no', n: ONE, say: 'Not connected.', closed: true }; }
  const n = say.do === 'ask' ? say.ask.n : ONE, open = await allAsked(), mine = open.filter(a => a.tab === tab && a.doc === doc);
  if (say.do === 'ask') {
    if (say.ask.do === 'drop') { const a = mine.find(x => x.what.do !== 'connect' && x.what.n === n); if (!a || a.taken) return null; if (await windowOpen() !== null) { await session.set({ [a.key]: { ...a, dropped: true } }); return null; } await session.remove(a.key); return { ...no(n, 'Nobody answered in 402 in time.'), closed: true } as ToPage; }
    if (!seen || !there) return no(n, '402 is not connected to this website any more. Connect it again.');
  } else if (mine.some(a => a.what.do === 'connect')) { await show(); return no(n, 'Finish the open question in 402 first.'); }
  if (open.length >= MOST_OPEN) return no(n, 'Too many questions at once.');
  const at = Date.now(), key = `${ASKED}${at}.${crypto.randomUUID().slice(0, 8)}`, entry: Asked = { key, tab, doc, id, origin, at, what: say.do === 'connect' ? { do: 'connect' } : say.ask as Exclude<Asked['what'], { do: 'connect' }> };
  await session.set({ [key]: entry }); try { await show(); } catch { await session.remove(key); return no(n, '402 could not open its window. Try again.'); } return null;
}
chrome.runtime.onMessage.addListener((raw, sender, respond) => {
  // The browser itself fills in who is speaking. A page cannot pretend to be another one.
  const { origin, tab, documentId, frameId, id } = sender; if (id !== chrome.runtime.id || !origin || !OURS.includes(origin) || tab?.id === undefined || frameId !== 0 || !documentId) return;
  void inTurn(() => hear(raw, origin, tab.id!, documentId)).then(respond, () => respond(no(ONE, '402 did not answer. Try again.'))); return true;
});
chrome.windows.onRemoved.addListener(id => void inTurn(async () => {
  if ((await session.get(WINDOW))[WINDOW] !== id) return; const open = await allAsked(); await session.remove([WINDOW, ...open.map(a => a.key)]); await Promise.all(open.map(a => tell(a, closedReply(a))));
}));
chrome.alarms.onAlarm.addListener(alarm => void (async () => { if (alarm.name !== LOCK_ALARM) return; const raw = (await session.get(OPEN))[OPEN], open = clean(raw); if (!open) { if (raw) await session.remove(OPEN); } else await chrome.alarms.create(LOCK_ALARM, { when: open.until + 500 }); })());
/** A website that may not see the addresses any more is told at once. */
local.onChanged.addListener(c => { if (!(SITES_KEY in c)) return; const was = (c[SITES_KEY]!.oldValue ?? {}) as Sites, now = (c[SITES_KEY]!.newValue ?? {}) as Sites; for (const origin of Object.keys(was)) if (now[origin]?.evm !== was[origin]!.evm) void chrome.tabs.query({ url: `${origin.replace(/:\d+$/, '')}/*` }).then(tabs => { for (const t of tabs) if (t.id !== undefined) void chrome.tabs.sendMessage(t.id, { id: '', say: { do: 'gone' } satisfies ToPage }).catch(() => {}); }); });
chrome.runtime.onInstalled.addListener(({ reason }) => { if (reason !== 'install') return; void chrome.tabs.create({ url: 'index.html?in=tab' });
  // Our website may have been open before the wallet was there. Such a page cannot see it yet, so it is loaded once more.
  void chrome.tabs.query({ url: OURS.map(o => `${o.replace(/:\d+$/, '')}/*`) }).then(tabs => { for (const t of tabs) { const { id } = t; if (id !== undefined && OURS.some(o => t.url?.startsWith(`${o}/`))) void chrome.tabs.sendMessage(id, { ping: true }).catch(() => chrome.tabs.reload(id)).catch(() => {}); } }).catch(() => {}); });
