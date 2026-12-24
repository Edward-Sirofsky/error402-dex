// The few read-only questions this site asks a Solana node. Nothing here can send a transaction.
import { fromBase64 } from './base58.js';
import { SwapError } from './types.js';
export const SOLANA_RPC = { mainnet: 'https://solana-rpc.publicnode.com', devnet: 'https://api.devnet.solana.com' } as const;
export type Account = { lamports: bigint; owner: string; data: Uint8Array };
export type Simulated = { error: unknown; logs: string[]; accounts: (Account | null)[]; slot: number };
export type SolanaNode = ReturnType<typeof solanaNode>;
const PART = 10;
export function solanaNode(url: string, get: typeof fetch = fetch) {
  async function ask<T>(method: string, params: unknown[]): Promise<T> {
    let last = '';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await get(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }), signal: AbortSignal.timeout(10_000) });
        const body = await response.json() as { result?: T; error?: { message?: string } };
        if (body.result !== undefined) return body.result; last = String(body.error?.message ?? response.status);
      } catch { last = 'no connection'; }
      if (!attempt) await new Promise(done => setTimeout(done, 500));
    }
    throw new SwapError(`The Solana network did not answer (${last.slice(0, 80)}). Try again in a moment.`);
  }
  const account = (raw: { lamports: number; owner: string; data: [string, string] } | null): Account | null => raw && { lamports: BigInt(raw.lamports), owner: raw.owner, data: raw.data[0] ? fromBase64(raw.data[0]) : new Uint8Array() };
  /** The free node answers for ten accounts at a time, so longer lists are asked in parts, all at once. */
  const many = async (addresses: string[], extra: object = {}): Promise<(Account | null)[]> => {
    const parts: string[][] = []; for (let i = 0; i < addresses.length; i += PART) parts.push(addresses.slice(i, i + PART));
    const answers = await Promise.all(parts.map(part => ask<{ value: Parameters<typeof account>[0][] }>('getMultipleAccounts', [part, { encoding: 'base64', commitment: 'confirmed', ...extra }])));
    if (answers.some((a, i) => a.value?.length !== parts[i]!.length)) throw new SwapError('The Solana network did not answer fully. Try again in a moment.');
    return answers.flatMap(a => a.value.map(account));
  };
  return {
    accounts: (addresses: string[]): Promise<(Account | null)[]> => many(addresses),
    /** Only the first part of each account: enough to see whose coins are in it, without loading whole exchanges. */
    heads: (addresses: string[]): Promise<(Account | null)[]> => many(addresses, { dataSlice: { offset: 0, length: 165 } }),
    async simulate(transaction: string, addresses: string[]): Promise<Simulated> {
      const answer = await ask<{ context: { slot: number }; value: { err: unknown; logs: string[] | null; accounts: Parameters<typeof account>[0][] | null } }>('simulateTransaction', [transaction, { encoding: 'base64', sigVerify: false, commitment: 'confirmed', accounts: { encoding: 'base64', addresses } }]);
      return { error: answer.value.err, logs: answer.value.logs ?? [], accounts: (answer.value.accounts ?? addresses.map(() => null)).map(account), slot: answer.context.slot };
    },
    async status(signature: string): Promise<'unknown' | 'waiting' | 'done' | 'failed'> {
      const [found] = (await ask<{ value: ({ err: unknown; confirmationStatus: string } | null)[] }>('getSignatureStatuses', [[signature], { searchTransactionHistory: true }])).value;
      return !found ? 'unknown' : found.err ? 'failed' : found.confirmationStatus === 'processed' ? 'waiting' : 'done';
    },
    /** A transaction can only ever land while its blockhash is valid. Once it is not, and it is not on the chain, it never will be. */
    async stillValid(blockhash: string): Promise<boolean> { return (await ask<{ value: boolean }>('isBlockhashValid', [blockhash, { commitment: 'confirmed' }])).value; },
  };
}
