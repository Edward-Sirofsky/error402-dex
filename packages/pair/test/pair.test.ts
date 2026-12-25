import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { nodeSqlite } from '../../agent-wallet/src/node-sqlite.js';
import { createLine, PairError, type Send } from '../src/line.js';
import { agree, appLink, newId, newKeys, PAIR_MS, pairLink, readAsk, readPairLink, readReply, SCAN_MS, seal, token, unseal, type Side } from '../src/pair.js';
import { createPairs } from '../src/service.js';

const random = (n: number) => new Uint8Array(randomBytes(n)), SITE = 'https://beta.error402.io', EVM = '0x52908400098527886E0F7030069857D2E4169EE7', SOL = '7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV';
async function server(at = { now: 1_000_000_000_000 }) {
  const db = await nodeSqlite(), waits: number[] = [], api = createPairs({ open: () => db, now: () => at.now, later: async ms => { waits.push(ms); at.now += ms; await new Promise(done => setTimeout(done, 0)); } });
  const ask = async (who: string | null, query: string, body?: object) => { const r = (await api(new Request(`${SITE}/api/pair${query}`, { method: body ? 'POST' : 'GET', headers: who ? { authorization: `Bearer ${who}` } : {}, ...(body ? { body: JSON.stringify(body) } : {}) })))!; return { status: r.status, body: await r.json() as { mail: { n: number; box: string } | null; key: string | null; closed: boolean; error?: string } }; };
  const send: Send = async <T>(_site: string, who: string, query: string, body?: object) => { const r = await ask(who, query, body); if (r.status !== 200) throw new PairError(r.body.error!, r.status); return r.body as T; };
  return { db, at, ask, send, waits };
}
async function pair(s: Awaited<ReturnType<typeof server>>) {
  const id = newId(random), web = { token: token(random), ...newKeys(random) }, phone = { token: token(random), ...newKeys(random) }; expect((await s.ask(web.token, '', { do: 'open', id })).status).toBe(200);
  const code = readPairLink(pairLink(SITE, id, web.open), [SITE])!, keys = agree(phone.secret, code.key, id), hello = { do: 'hello', evm: EVM, solana: SOL };
  const join = await s.ask(phone.token, '', { do: 'join', id, key: phone.open, box: seal(random, keys, id, 'phone', 1, hello) }); return { id, web, phone, keys, hello, join };
}
const line = (s: Awaited<ReturnType<typeof server>>, id: string, side: Side, who: string, keys: ReturnType<typeof agree>, out: number, back: number) => { const got: unknown[] = [], ends: number[] = [], l = createLine({ kept: { site: SITE, id, side, token: who, keys, out, in: back }, random, onMail: m => got.push(m), onEnd: () => ends.push(1), ask: s.send, later: async () => { await new Promise(done => setTimeout(done, 0)); } }); return { ...l, got, ends }; };
const until = async (is: () => boolean) => { for (let i = 0; i < 400 && !is(); i++) await new Promise(done => setTimeout(done, 1)); expect(is()).toBe(true); };

describe('the code on the screen', () => {
  const id = newId(random), key = newKeys(random).open;
  it('is a link to our own website, and nothing else counts', () => {
    expect(readPairLink(pairLink(SITE, id, key), [SITE])).toEqual({ site: SITE, id, key }); expect(readPairLink(pairLink(`${SITE}/`, id, key), [SITE])).toEqual({ site: SITE, id, key }); expect(readPairLink(appLink(id, key), [SITE])).toEqual({ site: SITE, id, key });
    for (const bad of [pairLink('https://beta.error402.io.evil.com', id, key), pairLink('https://evil.com', id, key), pairLink('http://beta.error402.io', id, key), `https://evil.com/?x=${SITE}/#connect=${id}.${key}`, `https://a@evil.com/#connect=${id}.${key}`, `${SITE}/#connect=${id}`, `${SITE}/#connect=${id}.${key}x`, EVM, '']) expect(readPairLink(bad, [SITE])).toBeNull();
  });
});
describe('sealed boxes', () => {
  it('open only on the other side, in the right place and unchanged', () => {
    const id = newId(random), a = newKeys(random), b = newKeys(random), mine = agree(a.secret, b.open, id), theirs = agree(b.secret, a.open, id); expect(mine).toEqual(theirs); expect(mine.web).not.toBe(mine.phone);
    const box = seal(random, mine, id, 'web', 3, { do: 'drop', n: 3 }); expect(unseal(theirs, id, 'web', 3, box)).toEqual({ do: 'drop', n: 3 });
    expect(unseal(theirs, id, 'web', 4, box)).toBeNull(); expect(unseal(theirs, id, 'phone', 3, box)).toBeNull(); expect(unseal(theirs, newId(random), 'web', 3, box)).toBeNull(); expect(unseal(theirs, id, 'web', 3, `A${box.slice(1)}`.replace(/^AA/, 'BA'))).toBeNull(); expect(unseal(agree(newKeys(random).secret, a.open, id), id, 'web', 3, box)).toBeNull(); expect(unseal(theirs, id, 'web', 3, '')).toBeNull();
  });
});
describe('what a browser may ask', () => {
  const swap = { do: 'swap', n: 1, chain: 'avalanche', from: EVM, to: '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E', input: '1000', slippageBps: null };
  it('is a swap, or a step on the test network', () => { expect(readAsk(swap)).toEqual(swap); expect(readAsk({ ...swap, wallet: 'x', evil: 1 })).toEqual(swap); expect(readAsk({ do: 'test', n: 2, to: EVM, data: '0x', value: '0', gas: '21000' })).toBeTruthy(); });
  it('is never a payment, and never something odd', () => {
    for (const bad of [null, 'swap', {}, { do: 'send', n: 1, to: EVM, input: '5' }, { do: 'sign', n: 1, data: '0x' }, { ...swap, n: 0 }, { ...swap, chain: 'ethereum' }, { ...swap, from: 'abc' }, { ...swap, to: swap.from }, { ...swap, input: '-5' }, { ...swap, input: 5 }, { ...swap, input: '0' }, { ...swap, slippageBps: 5000 }, { ...swap, slippageBps: 1.5 }, { do: 'test', n: 1, to: EVM, data: '0xabc', value: '0', gas: '1' }, { do: 'test', n: 1, to: EVM, data: '0x', value: '1e18', gas: '1' }]) expect(readAsk(bad)).toBeNull();
  });
  it('reads answers just as strictly', () => { expect(readReply({ do: 'hello', evm: EVM, solana: SOL })).toBeTruthy(); expect(readReply({ do: 'hello', evm: 'x', solana: SOL })).toBeNull(); expect(readReply({ do: 'done', n: 1, id: `0x${'a'.repeat(64)}`, received: '5' })).toBeTruthy(); expect(readReply({ do: 'done', n: 1, id: '<b>' })).toBeNull(); expect(readReply({ do: 'no', n: 1, say: 'x'.repeat(500) })).toBeNull(); });
});
describe('the mailbox', () => {
  it('introduces the phone to the browser, and never sees an address', async () => {
    const s = await server(), p = await pair(s); expect(p.join.status).toBe(200); const { body } = await s.ask(p.web.token, `?id=${p.id}&after=0`); expect(body.key).toBe(p.phone.open);
    expect(unseal(agree(p.web.secret, body.key!, p.id), p.id, 'phone', 1, body.mail!.box)).toEqual(p.hello); const row = await s.db.first('SELECT box FROM pair_mail', []); expect(String(row!.box)).not.toContain(EVM.slice(2)); expect(JSON.stringify(await s.db.first('SELECT * FROM pairs', []))).not.toContain(p.web.token);
  });
  it('takes one phone only, and lets it repeat itself after a lost answer', async () => {
    const s = await server(), p = await pair(s), again = { do: 'join', id: p.id, key: p.phone.open, box: seal(random, p.keys, p.id, 'phone', 1, p.hello) }; expect((await s.ask(p.phone.token, '', again)).status).toBe(200);
    const other = await s.ask(token(random), '', again); expect(other.status).toBe(409); expect(other.body.error).toMatch(/already used/);
  });
  it('stays shut for everybody else', async () => {
    const s = await server(), p = await pair(s), stranger = token(random); expect((await s.ask(stranger, `?id=${p.id}&after=0`)).status).toBe(403); expect((await s.ask(stranger, '', { do: 'post', id: p.id, n: 1, box: 'abc' })).status).toBe(403); expect((await s.ask(stranger, '', { do: 'close', id: p.id })).status).toBe(403); expect((await s.ask(null, `?id=${p.id}&after=0`)).status).toBe(401); expect((await s.ask(stranger, '', { do: 'open', id: p.id })).status).toBe(403);
  });
  it('ends old codes and old connections', async () => {
    const s = await server(), id = newId(random), web = token(random); await s.ask(web, '', { do: 'open', id }); s.at.now += SCAN_MS + 1; expect((await s.ask(token(random), '', { do: 'join', id, key: newKeys(random).open, box: 'abc' })).status).toBe(410);
    const p = await pair(s); s.at.now += PAIR_MS + 1; expect((await s.ask(p.web.token, `?id=${p.id}&after=0`)).status).toBe(404); await s.ask(web, '', { do: 'open', id: newId(random) }); expect(await s.db.first('SELECT * FROM pair_mail', [])).toBeNull();
  });
  it('keeps boxes in order and refuses anything out of place', async () => {
    const s = await server(), p = await pair(s); expect((await s.ask(p.web.token, '', { do: 'post', id: p.id, n: 2, box: 'abc' })).status).toBe(409); expect((await s.ask(p.web.token, '', { do: 'post', id: p.id, n: 1, box: 'abc' })).status).toBe(200); expect((await s.ask(p.web.token, '', { do: 'post', id: p.id, n: 1, box: 'abc' })).status).toBe(200); expect((await s.ask(p.web.token, '', { do: 'post', id: p.id, n: 1, box: 'other' })).status).toBe(409);
    for (const box of ['', 'a b', 5, 'x'.repeat(24_001)]) expect((await s.ask(p.web.token, '', { do: 'post', id: p.id, n: 2, box })).status).toBe(400);
  });
  it('waits a while for news, and says so when there is none', async () => { const s = await server(), p = await pair(s), r = await s.ask(p.phone.token, `?id=${p.id}&after=0&wait=1`); expect(r.body).toEqual({ mail: null, key: null, closed: false }); expect(s.waits.reduce((a, b) => a + b, 0)).toBe(20_000); });
});
describe('both ends together', () => {
  it('ask and answer, also after a page was reloaded', async () => {
    const s = await server(), p = await pair(s), phone = line(s, p.id, 'phone', p.phone.token, p.keys, 1, 0), web = line(s, p.id, 'web', p.web.token, p.keys, 0, 1); phone.start(); web.start();
    await Promise.all([web.say({ do: 'drop', n: 1 }), web.say({ do: 'drop', n: 2 })]); await until(() => phone.got.length === 2); expect(phone.got).toEqual([{ do: 'drop', n: 1 }, { do: 'drop', n: 2 }]); await phone.say({ do: 'sent', n: 1 }); await until(() => web.got.length === 1); web.pause();
    const back = line(s, p.id, 'web', p.web.token, p.keys, web.kept.out, web.kept.in); back.start(); await phone.say({ do: 'sent', n: 2 }); await until(() => back.got.length === 1); expect(back.got).toEqual([{ do: 'sent', n: 2 }]); await back.say({ do: 'drop', n: 3 }); await until(() => phone.got.length === 3);
    phone.close(); await until(() => back.ends.length === 1); expect(phone.ends).toHaveLength(1); await expect(back.say({ do: 'drop', n: 4 })).rejects.toThrow(/ended/);
  });
  it('sends a box again when the answer got lost, without saying it twice', async () => {
    const s = await server(), p = await pair(s); let lose = true; const flaky: Send = async <T>(site: string, who: string, q: string, body?: object) => { const r = await s.send<T>(site, who, q, body); if (body && lose) { lose = false; throw new PairError('No connection.'); } return r; };
    const web = createLine({ kept: { site: SITE, id: p.id, side: 'web', token: p.web.token, keys: p.keys, out: 0, in: 1 }, random, onMail: () => {}, onEnd: () => {}, ask: flaky, later: async () => {} }), phone = line(s, p.id, 'phone', p.phone.token, p.keys, 1, 0); phone.start(); await web.say({ do: 'drop', n: 1 }); await web.say({ do: 'drop', n: 2 }); await until(() => phone.got.length === 2); phone.pause(); expect(phone.got).toEqual([{ do: 'drop', n: 1 }, { do: 'drop', n: 2 }]);
  });
  it('skips a box that a stranger could have slipped in', async () => { const s = await server(), p = await pair(s), phone = line(s, p.id, 'phone', p.phone.token, p.keys, 1, 0); await s.ask(p.web.token, '', { do: 'post', id: p.id, n: 1, box: 'AAAA' }); await s.ask(p.web.token, '', { do: 'post', id: p.id, n: 2, box: seal(random, p.keys, p.id, 'web', 2, { do: 'drop', n: 1 }) }); phone.start(); await until(() => phone.got.length === 1); phone.pause(); expect(phone.got).toEqual([{ do: 'drop', n: 1 }]); });
});
