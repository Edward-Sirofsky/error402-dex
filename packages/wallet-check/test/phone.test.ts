import { expect, it } from 'vitest';
import type { Sql } from '../../agent-wallet/src/store';
import { createLine, PairError, type Line, type Send } from '../../pair/src/line';
import { agree, newKeys, readAsk, readPairLink, seal, token, type Ask } from '../../pair/src/pair';
import { createPairs } from '../../pair/src/service';
import type { Quote } from '../../markets/src/types';
import routes from '../public/_routes.json';
import { classifyWalletError } from '../src/wallet';
import { createPhone, phoneProvider, phoneWallet, swapOnPhone } from '../src/live/phone';

// This folder is checked with the browser's types only, so the database of Node is fetched by name.
const SQLITE = '../../agent-wallet/src/node-sqlite', { nodeSqlite } = await import(SQLITE) as { nodeSqlite: () => Promise<Sql> };
const random = (n: number) => crypto.getRandomValues(new Uint8Array(n)), SITE = 'https://beta.error402.io', EVM = '0x52908400098527886E0F7030069857D2E4169EE7', SOL = '7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV', HASH = `0x${'a'.repeat(64)}`, soon = async () => { await new Promise(done => setTimeout(done, 1)); };
const until = async (is: () => boolean) => { for (let i = 0; i < 800 && !is(); i++) await soon(); expect(is()).toBe(true); };
async function world(patience?: number) {
  const db = await nodeSqlite(), api = createPairs({ open: () => db, later: soon, now: (() => { let t = 1e12; return () => t += 5; })() }), box = new Map<string, string>();
  const ask: Send = async <T>(site: string, who: string, query: string, body?: object) => { const r = (await api(new Request(`${site}/api/pair${query}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${who}` }, ...(body ? { body: JSON.stringify(body) } : {}) })))!, data = await r.json() as T & { error?: string }; if (!r.ok) throw new PairError(data.error!, r.status); return data; };
  const storage = () => ({ getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); }, removeItem: (k: string) => { box.delete(k); } }), open = () => createPhone({ site: () => SITE, storage, random, ask, later: soon, ...(patience ? { patience } : {}) });
  /** The app's side of it. */
  async function scan(link: string) {
    const code = readPairLink(link, [SITE])!, me = token(random), keys = newKeys(random), shared = agree(keys.secret, code.key, code.id), asked: Ask[] = []; await ask(SITE, me, '', { do: 'join', id: code.id, key: keys.open, box: seal(random, shared, code.id, 'phone', 1, { do: 'hello', evm: EVM.toLowerCase(), solana: SOL }) });
    const line: Line = createLine({ kept: { site: SITE, id: code.id, side: 'phone', token: me, keys: shared, out: 1, in: 0 }, random, ask, later: soon, onEnd: () => {}, onMail: m => { const a = readAsk(m); if (a) asked.push(a); } }); line.start(); return { line, asked };
  }
  async function pair() { const page = open(); void page.show(); await until(() => page.get().at === 'code'); const app = await scan((page.get() as { link: string }).link); await until(() => page.get().at === 'on'); return { page, app }; }
  return { open, pair, box };
}
const quote = { chain: 'avalanche', from: { id: EVM }, to: { id: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E' }, input: 5n, slippageBps: 50 } as unknown as Quote;

it('connects by scanning, and gives both networks an address', async () => {
  const w = await world(), { page, app } = await w.pair(); expect(page.get()).toEqual({ at: 'on', evm: EVM, solana: SOL }); expect(phoneWallet('avalanche', page)).toMatchObject({ chain: 'avalanche', address: EVM }); expect(phoneWallet('solana', page)).toMatchObject({ chain: 'solana', address: SOL });
  await expect((phoneWallet('solana', page) as { sign: (t: string[], c: string) => Promise<unknown> }).sign([], 'solana:mainnet')).rejects.toThrow(/cannot do this/); let changed: unknown = 0; phoneWallet('avalanche', page)!.watch(a => { changed = a; }); app.line.close(); await until(() => page.get().at === 'off'); expect(changed).toBeNull(); expect(w.box.size).toBe(0);
});
it('only tells the phone what to swap, and hears how it went', async () => {
  const { page, app } = await (await world()).pair(), steps: string[] = [], run = swapOnPhone(page)(quote, s => steps.push(s)); await until(() => app.asked.length === 1); expect(app.asked[0]).toEqual({ do: 'swap', n: 1, chain: 'avalanche', from: EVM, to: quote.to.id, input: '5', slippageBps: 50 });
  await expect(swapOnPhone(page)(quote, () => {})).rejects.toThrow(/Finish the open request/); await app.line.say({ do: 'sent', n: 1, id: HASH }); await until(() => steps.includes('sending')); await app.line.say({ do: 'done', n: 1, id: HASH, received: '7' }); expect(await run).toEqual({ id: HASH, paid: 5n, received: 7n }); page.close();
});
it('knows the difference between a no, a failure and not knowing', async () => {
  const { page, app } = await (await world()).pair(), go = async (answer: object | null, sent = false) => { const n = app.asked.length + 1, run = swapOnPhone(page)(quote, () => {}).catch(e => e as { message: string; sent: boolean; id?: string }); await until(() => app.asked.length === n); if (sent) await app.line.say({ do: 'sent', n, id: HASH }); if (answer) await app.line.say({ ...answer, n }); else app.line.close(); return run; };
  expect(await go({ do: 'no', say: 'x', closed: true })).toMatchObject({ message: 'You said no on your phone, so nothing was sent.', sent: false }); expect(await go({ do: 'no', say: 'No price right now.' })).toMatchObject({ message: 'No price right now.', sent: false }); expect(await go({ do: 'no', say: 'Not confirmed yet.', sent: true, id: HASH }, true)).toMatchObject({ sent: true, id: HASH });
  expect(await go(null, true)).toMatchObject({ sent: true, id: HASH, message: expect.stringMatching(/Look at Activity/) });
});
it('takes a question back when nobody answers', async () => {
  const { page, app } = await (await world(40)).pair(), run = swapOnPhone(page)(quote, () => {}).catch(e => e as Error); await until(() => app.asked.length === 2); expect(app.asked[1]).toEqual({ do: 'drop', n: 1 }); await app.line.say({ do: 'no', n: 1, say: 'Too late.', closed: true }); expect((await run as Error).message).toMatch(/said no on your phone/); page.close();
});
it('goes on after a reload, and takes back a question nobody waits for any more', async () => {
  const w = await world(), { page, app } = await w.pair(); void swapOnPhone(page)(quote, () => {}).catch(() => {}); await until(() => app.asked.length === 1);
  const again = w.open(); expect(again.get().at).toBe('on'); await until(() => app.asked.length === 2); expect(app.asked[1]).toEqual({ do: 'drop', n: 1 }); const run = swapOnPhone(again)(quote, () => {}); await until(() => app.asked.length === 3); expect(app.asked[2]).toMatchObject({ do: 'swap', n: 2 }); await app.line.say({ do: 'done', n: 2, id: HASH }); expect((await run).id).toBe(HASH); again.close();
});
it('acts as a wallet on the test network, and can never be asked to sign there', async () => {
  const { page, app } = await (await world()).pair(), p = phoneProvider(page), ask = (method: string, params?: unknown) => p.request({ method, params } as never) as Promise<unknown>; expect(await ask('eth_chainId')).toBe('0xdee1'); expect(await ask('eth_accounts')).toEqual([EVM]); const tx = { from: EVM.toLowerCase(), to: quote.to.id, data: '0xabcd', value: '0x5', gas: '0x5208' };
  for (const method of ['personal_sign', 'eth_signTypedData_v4', 'eth_sign']) { const e = await ask(method, []).catch(x => x as unknown); expect(classifyWalletError(e)).toBe('not-sent'); } const run = ask('eth_sendTransaction', [tx]); await until(() => app.asked.length === 1); expect(app.asked[0]).toEqual({ do: 'test', n: 1, to: tx.to, data: '0xabcd', value: '5', gas: '21000' }); await app.line.say({ do: 'sent', n: 1, id: HASH }); expect(await run).toBe(HASH); await app.line.say({ do: 'done', n: 1, id: HASH });
  await soon(); await soon(); await until(() => page.get().at === 'on'); let e: unknown; for (let i = 0; i < 50 && !e; i++) { const n = app.asked.length + 1, r = ask('eth_sendTransaction', [tx]).catch(x => x as unknown); await soon(); await until(() => app.asked.length >= n); await app.line.say({ do: 'no', n, say: 'x', closed: true }); e = await r; } expect(classifyWalletError(e)).toBe('rejected'); page.close(); await until(() => page.get().at === 'off'); expect(classifyWalletError(await ask('eth_sendTransaction', [tx]).catch(x => x as unknown))).toBe('not-sent');
});
it('sends the address of the mailbox to the server', () => { expect(routes.include).toContain('/api/pair'); });
