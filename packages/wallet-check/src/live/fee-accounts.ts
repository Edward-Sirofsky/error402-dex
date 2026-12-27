// Opens the accounts in which our Solana fees arrive. Whoever approves it pays a small deposit per account, and gets no
// control over them: they belong to the fee wallet from the first moment.
import { FEE_COINS } from '../../../markets/src/jupiter';
import { buildTransaction, unitLimit, unitPrice, type Part } from '../../../markets/src/sol-build';
import { LIGHTHOUSE, readHolding, readSigned } from '../../../markets/src/sol-guard';
import { PROGRAM, readTransaction, tokenAccount } from '../../../markets/src/sol-message';
import type { SolanaNode } from '../../../markets/src/sol-rpc';
import { SwapError } from '../../../markets/src/types';

export type Spot = { mint: string; address: string; open: boolean };
type Node = Pick<SolanaNode, 'accounts' | 'simulate' | 'rent'>;
export async function spots(receiver: string, node: Pick<SolanaNode, 'accounts'>): Promise<Spot[]> {
  const list = FEE_COINS.map(mint => ({ mint, address: tokenAccount(receiver, mint) })), states = await node.accounts(list.map(l => l.address));
  return list.map((l, i) => { const h = readHolding(states[i] ?? null); return { ...l, open: h?.owner === receiver && h.mint === l.mint }; });
}
const program = (programId: string, keys: [string, boolean, boolean][], data: number[]): Part => ({ programId, accounts: keys.map(([pubkey, isSigner, isWritable]) => ({ pubkey, isSigner, isWritable })), data: btoa(String.fromCharCode(...data)) });
/** "Open this account, or do nothing if it is already there." */
export const openPart = (payer: string, receiver: string, spot: Pick<Spot, 'mint' | 'address'>): Part => program(PROGRAM.associated, [[payer, true, true], [spot.address, false, true], [receiver, false, false], [spot.mint, false, false], [PROGRAM.system, false, false], [PROGRAM.token, false, false]], [1]);
/** Prepares it, tries it out on the live network, lets `sign` ask the wallet, and checks again what came back. */
export async function openAccounts({ payer, receiver, missing, node, blockhash, sign }: { payer: string; receiver: string; missing: Spot[]; node: Node; blockhash: string; sign: (base64: string) => Promise<string> }): Promise<{ base64: string; id: string; blockhash: string }> {
  const rent = await node.rent(), most = rent * BigInt(missing.length) + 200_000n, watched = [payer, ...missing.map(m => m.address)];
  const check = async (base64: string) => {
    if (readTransaction(base64).parsed.instructions.some(i => i.program !== PROGRAM.associated && i.program !== PROGRAM.budget && i.program !== LIGHTHOUSE)) throw new SwapError('Your wallet added something unknown, so nothing was sent.');
    const [before, after] = await Promise.all([node.accounts([payer]), node.simulate(base64, watched)]);
    if (after.error) throw new SwapError(/insufficient|AccountNotFound|Rent/i.test(after.logs.join() + JSON.stringify(after.error)) ? `This wallet needs about ${(Number(most) / 1e9 + .001).toFixed(3)} SOL for this. Add a little and try again.` : 'A test run failed, so your wallet was not opened. Try again.');
    if (missing.some((m, i) => { const h = readHolding(after.accounts[i + 1] ?? null); return h?.owner !== receiver || h.mint !== m.mint; }) || (before[0]?.lamports ?? 0n) - (after.accounts[0]?.lamports ?? 0n) > most) throw new SwapError('A test run showed something else than expected, so nothing was sent.');
  };
  const base64 = buildTransaction({ payer, blockhash, parts: [unitLimit(40_000 * missing.length + 10_000), unitPrice(50_000n), ...missing.map(m => openPart(payer, receiver, m))] }); await check(base64);
  const signed = readSigned(base64, await sign(base64), payer); if (signed.changed) await check(signed.base64); if (!signed.id) throw new SwapError('Your wallet did not sign this. Nothing was sent.');
  return { base64: signed.base64, id: signed.id, blockhash: signed.blockhash };
}
