// Looks at the test shop through our own till, without buying anything.
import { createTill } from '../src/till.js';
const till = createTill({ settings: () => ({ LIVE_PACKS: 'devnet' }) });
const ask = async (action: string, body: object) => { const r = await till.api(new Request(`https://x.test/api/till/${action}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })); return { status: r!.status, body: await r!.json() as any }; };
for (const on of ['devnet', 'mainnet']) { const l = await ask('list', { on }); console.log(on, l.status, l.body.data?.length ?? l.body); for (const p of l.body.data ?? []) console.log(' ', p.code, p.category, p.edition, p.price, 'buyback', p.buyback, 'open', p.open, 'turbo', p.turbo, 'avg', p.average, JSON.stringify(p.stock)); }
console.log(await ask('order', { on: 'mainnet', wallet: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN', pack: 'pokemon_50' }));
console.log(await ask('status', { on: 'mainnet', memo: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa' }), await ask('open', { on: 'devnet', memo: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaa' }));
