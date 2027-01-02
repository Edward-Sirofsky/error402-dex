import { expect, it } from 'vitest';
import { readToWallet, toPage, type ToPage, type ToWallet } from '../../pair/src/near';
import type { Ask } from '../../pair/src/pair';
import type { Quote } from '../../markets/src/types';
import { createNear, NEAR_ICON, NEAR_NAME, nearProvider, nearWallet } from '../src/live/near';

const ORIGIN = 'https://beta.error402.io', EVM = '0x52908400098527886E0F7030069857D2E4169EE7', SOL = '7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV', HASH = `0x${'a'.repeat(64)}`, soon = () => new Promise(done => setTimeout(done, 1));
/** A page with the extension's script in it. `hear` answers like the wallet. */
function world(hear: (say: ToWallet, answer: (say: ToPage) => void) => void, patience?: number, there = true) {
  const ears = new Set<(e: MessageEvent) => void>(), heard: ToWallet[] = []; let id = '';
  const say = (what: ToPage, to = id, from: Partial<MessageEvent> = {}) => { for (const f of [...ears]) f({ source: page, origin: ORIGIN, data: toPage(to, what), ...from } as unknown as MessageEvent); };
  const page = { addEventListener: (_: string, f: unknown) => { ears.add(f as (e: MessageEvent) => void); }, postMessage: (m: unknown, to: unknown) => { expect(to).toBe(ORIGIN); const r = readToWallet(m); if (!r || !there) return; id = r.id; heard.push(r.say); setTimeout(() => { if (r.say.do === 'here') say({ do: 'here', version: '1.0.0' }); else hear(r.say, say); }, 0); } } as unknown as Pick<Window, 'addEventListener' | 'postMessage'>;
  return { near: createNear({ page, origin: ORIGIN, random: n => crypto.getRandomValues(new Uint8Array(n)), quick: 20, patience: patience ?? 500 }), heard, say };
}
const hello: ToPage = { do: 'hello', evm: EVM, solana: SOL }, yes = (s: ToWallet, answer: (say: ToPage) => void) => { if (s.do === 'connect') answer(hello); };
const quote = { chain: 'solana', from: { id: 'So11111111111111111111111111111111111111112' }, to: { id: 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' }, input: 5n, slippageBps: 50 } as unknown as Quote;

it('is only there when the extension is', async () => {
  const none = world(yes, 500, false); await soon(); await soon(); expect(none.near.get()).toEqual({ at: 'none' }); expect(await none.near.connect(true)).toBe(false); expect(nearWallet('solana', none.near)).toBeNull();
  const w = world(yes); await soon(); await soon(); expect(w.near.get()).toEqual({ at: 'here' }); expect(nearWallet('solana', w.near)).toBeNull();
});
it('connects, and gives every network an address', async () => {
  const w = world(yes); await soon(); await soon(); expect(await w.near.connect(false)).toBe(true); expect(w.near.get()).toEqual({ at: 'on', evm: EVM, solana: SOL }); expect(nearWallet('solana', w.near)).toMatchObject({ chain: 'solana', address: SOL, name: NEAR_NAME, icon: NEAR_ICON }); expect(nearWallet('avalanche', w.near)).toMatchObject({ chain: 'avalanche', address: EVM });
  await expect((nearWallet('solana', w.near) as { sign: (t: string[], c: string) => Promise<unknown> }).sign([], 'solana:mainnet')).rejects.toThrow('402 cannot do this from the website yet'); expect(await nearProvider(w.near).request({ method: 'eth_accounts' })).toEqual([EVM]);
});
it('asks nobody when it only looks whether it was allowed before', async () => {
  const w = world((s, answer) => { if (s.do === 'connect') answer({ do: 'no', n: 1, say: 'Not connected.', closed: true }); }); await soon(); await soon(); expect(await w.near.connect(true)).toBe(false); expect(w.heard.at(-1)).toEqual({ do: 'connect', silent: true }); await expect(w.near.connect(false)).rejects.toThrow('You said no in 402.');
  const quiet = world(() => {}, 30); await soon(); await soon(); expect(await quiet.near.connect(true)).toBe(false); await expect(quiet.near.connect(false)).rejects.toThrow('Nobody answered in 402');
});
it('believes only messages of this page, for this page', async () => {
  const w = world(() => {}, 60); await soon(); await soon(); const go = w.near.connect(false).catch(e => (e as Error).message); await soon(); w.say(hello, 'somebody-else'); w.say(hello, undefined, { origin: 'https://evil.example' }); w.say(hello, undefined, { source: {} as Window }); w.say({ do: 'hello', evm: 'x', solana: 'y' } as never); expect(await go).toMatch(/Nobody answered/); expect(w.near.get()).toEqual({ at: 'here' });
});
it('only says what to swap, and hears how it went', async () => {
  const asked: Ask[] = [], w = world((s, answer) => { yes(s, answer); if (s.do === 'ask') { asked.push(s.ask); if (s.ask.do === 'swap') { answer({ do: 'sent', n: s.ask.n, id: HASH }); answer({ do: 'done', n: s.ask.n, id: HASH, received: '7' }); } } }); await soon(); await soon(); await w.near.connect(false); const steps: string[] = [];
  expect(await nearWallet('solana', w.near)!.phone!(quote, s => steps.push(s))).toMatchObject({ id: HASH, received: 7n }); expect(asked).toHaveLength(1); expect(asked[0]).toMatchObject({ do: 'swap', chain: 'solana', from: quote.from.id, to: quote.to.id, input: '5', slippageBps: 50 }); expect(steps).toContain('sending');
});
it('knows a no from not knowing, and takes an unanswered question back', async () => {
  let reply: 'no' | 'silent' = 'no'; const w = world((s, answer) => { yes(s, answer); if (s.do !== 'ask') return; if (s.ask.do === 'drop') answer({ do: 'no', n: s.ask.n, say: 'Nobody answered in 402 in time.', closed: true }); else if (reply === 'no') answer({ do: 'no', n: s.ask.n, say: 'x', closed: true }); }, 40); await soon(); await soon(); await w.near.connect(false); const run = () => nearWallet('solana', w.near)!.phone!(quote, () => {}).catch(e => e as { message: string; sent: boolean });
  expect(await run()).toMatchObject({ message: 'You said no in 402, so nothing was sent.', sent: false }); reply = 'silent'; const late = run(); await soon(); await expect(nearWallet('solana', w.near)!.phone!(quote, () => {})).rejects.toThrow(/Finish the open request in 402/); expect(await late).toMatchObject({ sent: false }); expect(w.heard.some(s => s.do === 'ask' && s.ask.do === 'drop')).toBe(true);
});
it('ends when the owner takes the permission back, also in the middle of a question', async () => {
  const w = world(yes); await soon(); await soon(); await w.near.connect(false); let changed: unknown = 0; nearWallet('solana', w.near)!.watch(a => { changed = a; }); const run = nearWallet('solana', w.near)!.phone!(quote, () => {}).catch(e => e as { sent: boolean; message: string }); await soon(); w.say({ do: 'gone' }, ''); expect(w.near.get()).toEqual({ at: 'here' }); expect(changed).toBeNull(); expect(await run).toMatchObject({ message: expect.stringMatching(/did not say what became/) });
  await w.near.connect(false); w.near.close(); await soon(); expect(w.near.get()).toEqual({ at: 'here' }); expect(w.heard.at(-1)).toEqual({ do: 'leave' });
});
