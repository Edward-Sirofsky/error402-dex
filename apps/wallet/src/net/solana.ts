// Payments on Solana: prepared, tried out on the live network without sending, signed, sent, and followed to their end.
import { SOLANA_RPC, solanaNode, type Account } from '../../../../packages/markets/src/sol-rpc';
import { readHolding } from '../../../../packages/markets/src/sol-guard';
import { PROGRAM } from '../../../../packages/markets/src/sol-message';
import { SwapError } from '../../../../packages/markets/src/types';
import { accountsOf, buildPayment, checkPayment, NETWORK_FEE, type Payment } from './solana-tx';

type Get = typeof fetch;
export type Ready = { chain: 'solana'; payment: Payment; base64: string; blockhash: string; /** Lamports the network keeps. */ fee: bigint; /** Lamports to open the receiver's account for this coin. */ opening: bigint; /** What arrives, when the coin itself keeps a part. */ arrives: bigint; fresh: boolean };
export function solanaPayments(url: string = SOLANA_RPC.mainnet, get: Get = (...a) => fetch(...a)) {
  const node = solanaNode(url, get);
  async function ask<T>(method: string, params: unknown[]): Promise<{ result?: T; error?: string }> {
    const response = await get(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(12_000) }), body = await response.json() as { result?: T; error?: { message?: string } };
    return body.result === undefined ? { error: String(body.error?.message ?? response.status) } : { result: body.result };
  }
  const lamports = (a: Account | null | undefined) => a?.lamports ?? 0n;
  return { node,
    async prepare(payment: Payment): Promise<Ready> {
      const own = accountsOf(payment), names = [payment.from, payment.to, ...(own ? [own.source, own.target] : [])];
      const [before, latest] = await Promise.all([node.accounts(names), ask<{ value: { blockhash: string } }>('getLatestBlockhash', [{ commitment: 'confirmed' }]).catch(() => ({ result: undefined }))]), [payer, receiver, source, target] = before;
      if (!latest.result?.value.blockhash) throw new SwapError('The Solana network did not answer. Try again in a moment.');
      if (receiver && receiver.owner !== PROGRAM.system) throw new SwapError('This address belongs to a program or a coin, not to a wallet. Ask for the wallet address.');
      const sol = payment.coin.native ? payment.amount : 0n; if (lamports(payer) < sol + NETWORK_FEE) throw new SwapError(payment.coin.native ? 'That is more SOL than you have after the network fee.' : 'You need a little SOL for the network fee.');
      const had = own ? readHolding(source ?? null) : null, there = own ? readHolding(target ?? null) : null;
      if (own && (!had || had.owner !== payment.from || had.amount < payment.amount)) throw new SwapError(`You do not have that much ${payment.coin.symbol}.`); if (there && there.owner !== payment.to) throw new SwapError('The receiver no longer controls their account for this coin, so nothing was prepared.');
      const base64 = buildPayment(payment, latest.result.value.blockhash); checkPayment(base64, payment);
      const after = await node.simulate(base64, names), [payer2, receiver2, , target2] = after.accounts, logs = after.logs.join('\n');
      if (after.error) throw new SwapError(/insufficient (lamports|funds)/i.test(logs + JSON.stringify(after.error)) ? own ? 'You need a little more SOL to open the receiver’s account for this coin.' : 'That is more SOL than you have after the network fee.' : /InsufficientFundsForRent/.test(JSON.stringify(after.error)) ? 'Solana wants a wallet to keep at least about 0.001 SOL. Send a bit less, or everything.' : 'A test run of this payment failed, so nothing was signed. Try again.');
      const spent = lamports(payer) - lamports(payer2), arrived = own ? (readHolding(target2 ?? null)?.amount ?? 0n) - (there?.amount ?? 0n) : lamports(receiver2) - lamports(receiver), opening = own && !there ? lamports(target2) : 0n;
      if (spent > sol + NETWORK_FEE + opening) throw new SwapError('A test run showed that more would leave your wallet than you entered, so nothing was signed.');
      if (own ? (readHolding(after.accounts[2] ?? null)?.amount ?? 0n) !== had!.amount - payment.amount || arrived <= 0n : payment.to !== payment.from && arrived !== payment.amount) throw new SwapError('A test run showed a different amount than you entered, so nothing was signed.');
      return { chain: 'solana', payment, base64, blockhash: latest.result.value.blockhash, fee: NETWORK_FEE, opening, arrives: arrived, fresh: !receiver };
    },
    /** Sends the signed payment again and again until it lands or can no longer land. The network takes it only once. */
    async send(signed: string, id: string, blockhash: string, wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms))): Promise<void> {
      let refused = '';
      for (let round = 0; round < 45; round++) {
        const answer = await ask<string>('sendTransaction', [signed, { encoding: 'base64', skipPreflight: round > 0, preflightCommitment: 'confirmed', maxRetries: 0 }]).catch(() => null);
        if (!round && answer?.error && !/already been processed/i.test(answer.error)) refused = answer.error;
        const state = await node.status(id).catch(() => 'unknown' as const); if (state === 'done') return; if (state === 'failed') throw new SwapError('The network turned this payment down. You still have your coins. Only the network fee was used.');
        if (state === 'unknown' && refused && round === 1) throw new SwapError(/blockhash/i.test(refused) ? 'This took too long to confirm, so it was not sent. Try again.' : 'The network did not take this payment, so nothing was sent. Try again.');
        if (state === 'unknown' && round % 6 === 5 && !await node.stillValid(blockhash).catch(() => true)) { await wait(2000); if (await node.status(id).catch(() => 'waiting' as const) === 'unknown') throw new SwapError('The network was too busy and did not take this payment. You still have your coins. Try again.'); }
        await wait(2000);
      }
      throw new SwapError('Sent, but the network has not confirmed it yet. Do not send it again. Look at Activity in a minute.', true, id);
    } };
}
