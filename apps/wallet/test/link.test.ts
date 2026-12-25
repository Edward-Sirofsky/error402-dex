import { randomBytes } from 'node:crypto';
import { expect, it } from 'vitest';
import { nodeSqlite } from '../../../packages/agent-wallet/src/node-sqlite';
import { PairError, type Send } from '../../../packages/pair/src/line';
import { readPairLink } from '../../../packages/pair/src/pair';
import { createPairs } from '../../../packages/pair/src/service';
import type { Quote } from '../../../packages/markets/src/types';
import { createPhone, phoneProvider, swapOnPhone } from '../../../packages/wallet-check/src/live/phone';
import { createLink } from '../src/state/link';
const random = (n: number) => new Uint8Array(randomBytes(n)), SITE = 'https://beta.error402.io', ME = { evm: '0x52908400098527886E0F7030069857D2E4169EE7', solana: '7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV' }, HASH = `0x${'a'.repeat(64)}`, soon = () => new Promise<void>(done => setTimeout(done, 1)), until = async (is: () => boolean) => { for (let i = 0; i < 1500 && !is(); i++) await soon(); expect(is()).toBe(true); };
const quote = { chain: 'avalanche', from: { id: ME.evm }, to: { id: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E' }, input: 5n, slippageBps: 50 } as unknown as Quote;
/** The real website part, the real server part and the real app part, with a database in memory between them. */
async function world(patience?: number) {
  const db = await nodeSqlite(), api = createPairs({ open: () => db, later: soon, now: (() => { let t = 1e12; return () => t += 5; })() }), box = new Map<string, string>();
  const ask: Send = async <T>(site: string, who: string, query: string, body?: object) => { const r = (await api(new Request(`${site}/api/pair${query}`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${who}` }, ...(body ? { body: JSON.stringify(body) } : {}) })))!, data = await r.json() as T & { error?: string }; if (!r.ok) throw new PairError(data.error!, r.status); return data; };
  const page = createPhone({ site: () => SITE, storage: () => ({ getItem: k => box.get(k) ?? null, setItem: (k, v) => { box.set(k, v); }, removeItem: k => { box.delete(k); } }), random, ask, later: soon, ...(patience ? { patience } : {}) }), app = createLink({ random, ask, later: soon });
  void page.show(); await until(() => page.get().at === 'code'); const code = readPairLink((page.get() as { link: string }).link, [SITE])!; return { page, app, code };
}
const joined = async (patience?: number) => { const w = await world(patience); await w.app.connect(w.code, ME); await until(() => w.page.get().at === 'on'); return w; };
it('connects, shows a question and answers it', async () => {
  const { page, app } = await joined(), steps: string[] = []; expect(page.get()).toEqual({ at: 'on', ...ME }); expect(app.state.get()).toMatchObject({ at: 'on', host: 'beta.error402.io' }); const run = swapOnPhone(page)(quote, s => steps.push(s)); await until(() => app.state.get().asks.length === 1); expect(app.state.get().asks[0]).toMatchObject({ do: 'swap', n: 1, input: '5' });
  expect(app.take(1)).toBe(true); app.answer({ do: 'sent', n: 1, id: HASH }); expect(app.state.get().asks).toHaveLength(1); app.answer({ do: 'done', n: 1, id: HASH, received: '7' }); expect(app.state.get().asks).toHaveLength(0); expect(await run).toEqual({ id: HASH, paid: 5n, received: 7n }); expect(steps).toContain('sending'); app.close(); await until(() => page.get().at === 'off'); expect(app.state.get()).toMatchObject({ at: 'off', ended: null });
});
it('lets go of a question the website took back, but never after the owner said yes', async () => {
  const { page, app } = await joined(60), late = swapOnPhone(page)(quote, () => {}).catch(e => e as Error); await until(() => app.state.get().asks.length === 1); await until(() => app.state.get().asks.length === 0); expect((await late as Error).message).toMatch(/nothing was sent/); expect(app.take(1)).toBe(false);
  const run = swapOnPhone(page)(quote, () => {}); await until(() => app.state.get().asks.length === 1); expect(app.take(2)).toBe(true); await new Promise(d => setTimeout(d, 140)); expect(app.state.get().asks).toHaveLength(1); app.answer({ do: 'done', n: 2, id: HASH, received: null }); expect((await run).id).toBe(HASH); page.close(); await until(() => app.state.get().at === 'off'); expect(app.state.get().ended).toMatch(/website ended/);
});
it('passes on test network payments, and a no from the owner', async () => { const { page, app } = await joined(), run = phoneProvider(page).request({ method: 'eth_sendTransaction', params: [{ from: ME.evm, to: ME.evm, data: '0xabcd', value: '0x5', gas: '0x5208' }] } as never).catch((e: unknown) => e); await until(() => app.state.get().asks.length === 1); expect(app.state.get().asks[0]).toMatchObject({ do: 'test', data: '0xabcd', gas: '21000' }); app.answer({ do: 'no', n: 1, say: 'x', closed: true }); expect(await run).toMatchObject({ code: 4001 }); app.close(); });
it('works once per code, and explains why not', async () => { const w = await joined(), other = createLink({ random, ask: (async () => { throw new PairError('x', 409); }) as Send, later: soon }); await expect(other.connect(w.code, ME)).rejects.toThrow(/Another phone/); expect(other.state.get().at).toBe('off'); const old = createLink({ random, ask: (async () => { throw new PairError('x', 410); }) as Send, later: soon }); await expect(old.connect(w.code, ME)).rejects.toThrow(/too old/); w.app.close(); });
it('keeps the connection for the same wallet and ends it for another', async () => { const { app, page } = await joined(); app.only(ME.evm); expect(app.state.get().at).toBe('on'); app.pause(); app.resume(); const run = swapOnPhone(page)(quote, () => {}).catch(() => {}); await until(() => app.state.get().asks.length === 1); app.only('0x0000000000000000000000000000000000000001'); expect(app.state.get()).toMatchObject({ at: 'off', asks: [] }); await until(() => page.get().at === 'off'); await run; });
