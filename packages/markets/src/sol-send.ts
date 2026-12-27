// Hands a signed Solana transaction to the network and follows it to its end. The network takes the same one only once, so
// it can safely be handed over again and again until it lands or can no longer land.
import type { SolanaNode } from './sol-rpc.js';
import { SwapError } from './types.js';

export type Words = { failed: string; late: string; refused: string; busy: string; open: string };
export const SWAP_WORDS: Words = {
  failed: 'The network turned this swap down, most likely because the price moved. You still have your coins. Only the network fee was used.', late: 'This took too long to confirm, so it was not sent. Try again.', refused: 'The network did not take this swap, so nothing was swapped. Try again with a fresh price.',
  busy: 'The network was too busy and did not take this swap. You still have your coins. Try again.', open: 'Sent, but the network has not confirmed it yet. This page keeps checking. Do not swap again yet.',
};
export async function land({ url, node, signed, id, blockhash, words = SWAP_WORDS, also = [], get = (...a) => fetch(...a), wait = ms => new Promise(done => setTimeout(done, ms)) }: { url: string; node: Pick<SolanaNode, 'status' | 'stillValid'>; signed: string; id: string; blockhash: string; words?: Words; /** Other places that pass it on faster. A page cannot read their answers, and does not need to. */ also?: string[]; get?: typeof fetch; wait?: (ms: number) => Promise<void> }): Promise<void> {
  const text = (again: boolean) => JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'sendTransaction', params: [signed, { encoding: 'base64', skipPreflight: again, preflightCommitment: 'confirmed', maxRetries: 0 }] });
  const hand = async (again: boolean): Promise<string | null> => {
    const response = await get(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: text(again), signal: AbortSignal.timeout(12_000) }), body = await response.json() as { result?: string; error?: { message?: string } };
    return body.result === undefined ? String(body.error?.message ?? response.status) : null;
  };
  let refused = '';
  for (let round = 0; round < 45; round++) {
    const said = await hand(round > 0).catch(() => null); if (!round && said && !/already been processed/i.test(said)) refused = said;
    // They skip the test run, so they only get what the network did not refuse.
    if (!refused && round % 2 === 0) for (const place of also) void get(place, { method: 'POST', mode: 'no-cors', headers: { 'content-type': 'text/plain' }, body: text(true), signal: AbortSignal.timeout(12_000) }).catch(() => {});
    const state = await node.status(id).catch(() => 'unknown' as const); if (state === 'done') return; if (state === 'failed') throw new SwapError(words.failed);
    if (state === 'unknown' && refused && round === 1) throw new SwapError(/blockhash/i.test(refused) ? words.late : words.refused);
    if (state === 'unknown' && round % 6 === 5 && !await node.stillValid(blockhash).catch(() => true)) { await wait(2000); if (await node.status(id).catch(() => 'waiting' as const) === 'unknown') throw new SwapError(words.busy); }
    await wait(2000);
  }
  throw new SwapError(words.open, true, id);
}
