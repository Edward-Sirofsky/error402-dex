// The hosted website with and without a database. It lives here because the website itself is type-checked without Node.
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { expect, it } from 'vitest';
import worker from '../../wallet-check/hosting/worker.js';
import routes from '../../wallet-check/public/_routes.json' with { type: 'json' };
import { approvalText } from '../src/approval.js';
import { nodeSqlite } from '../src/node-sqlite.js';

const env = { ASSETS: { fetch: async () => new Response('page') } }, context = { waitUntil: () => {} };
const ask = (path: string, init: RequestInit = {}, host = 'beta.error402.io') => worker.fetch(new Request(`https://${host}${path}`, { ...init, headers: { host, ...init.headers } }), env, context);
it('runs agent wallets when a database is bound, and says so when there is none', async () => {
  expect((await ask('/api/wallet')).status).toBe(503); expect(await (await ask('/api/wallet')).json()).toEqual({ error: 'Agent wallets are not switched on at this address yet.' }); expect((await ask(`/mcp/e402_${'a'.repeat(43)}`, { method: 'POST', body: '{}' })).status).toBe(404);
  const sql = await nodeSqlite(), DB = { prepare: (q: string) => ({ bind: (...v: unknown[]) => ({ run: async () => ({ meta: { changes: await sql.run(q, v as string[]) } }), first: () => sql.first(q, v as string[]) }) }) };
  const me = privateKeyToAccount(generatePrivateKey()), at = Date.now(), signature = await me.signMessage({ message: approvalText('beta.error402.io', me.address, { do: 'open' }, at) });
  const open = (host: string, origin = `https://${host}`) => worker.fetch(new Request(`https://${host}/api/wallet`, { method: 'POST', headers: { host, origin }, body: JSON.stringify({ change: { do: 'open' }, owner: me.address, at, signature }) }), { ...env, DB }, context);
  expect((await open('evil.example')).status).toBe(404); expect((await open('beta.error402.io', 'https://evil.example')).status).toBe(403);
  const made = await open('beta.error402.io'); expect(made.status).toBe(200); expect(made.headers.get('cache-control')).toBe('no-store'); expect(await made.json()).toMatchObject({ session: expect.stringMatching(/^e402_/), wallet: { balance: 1_000_000 } });
  expect((await ask('/')).status).toBe(200); expect(routes.include).toContain('/api/wallet');
});
