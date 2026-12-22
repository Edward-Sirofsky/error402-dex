// Who may change the agent wallet from this browser: the person's own wallet, or a practice key that never leaves the
// browser. The practice key exists so that anyone can try this without a wallet. It must not be reused for real money.
import { stringToHex, type Hex } from 'viem';
import { approvalText, needsApproval } from '../../agent-wallet/src/approval';
import type { Change, Limits, WalletView } from '../../agent-wallet/src/types';
import type { Connection } from './wallet';

export type Owner = { address: string; session: string; key?: Hex };
const PLACE = 'error402.agent-wallet';
export const loadOwner = (): Owner | null => { try { const o = JSON.parse(localStorage.getItem(PLACE) ?? 'null') as Owner | null; return o?.address && o.session ? o : null; } catch { return null; } };
export const keepOwner = (owner: Owner | null) => { try { if (owner) localStorage.setItem(PLACE, JSON.stringify(owner)); else localStorage.removeItem(PLACE); } catch { /* It still works until the page is closed. */ } };

export type Result = { wallet: WalletView; session?: string; connection?: string; deleted?: boolean };
/** `code` 401 and 404 mean that this browser has to open the wallet again, 503 that the site has none. */
export class WalletError extends Error { constructor(readonly code: number, message: string) { super(message); } }
async function call(session: string, body?: object, signal?: AbortSignal): Promise<Result> {
  let response: Response;
  try { response = await fetch('/api/wallet', { method: body ? 'POST' : 'GET', headers: { ...(session ? { authorization: `Bearer ${session}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), cache: 'no-store', signal }); }
  catch (error) { if (signal?.aborted) throw error; throw new WalletError(0, 'The site did not answer. Check your connection and try again.'); }
  const answer = await response.json().catch(() => null) as Result & { error?: string } | null;
  if (!response.ok || !answer || (!answer.wallet && !answer.deleted)) throw new WalletError(response.ok || !answer ? 503 : response.status, answer?.error ?? 'Agent wallets are not switched on at this address yet.');
  return answer;
}
export const readWallet = (session: string, signal?: AbortSignal) => call(session, undefined, signal);

async function sign(owner: Pick<Owner, 'address' | 'key'>, connection: Connection | undefined, text: string): Promise<Hex> {
  if (owner.key) return (await import('viem/accounts')).privateKeyToAccount(owner.key).signMessage({ message: text });
  if (!connection || connection.address.toLowerCase() !== owner.address.toLowerCase()) throw new WalletError(403, `Connect the wallet ${owner.address.slice(0, 6)}…${owner.address.slice(-4)} at the top of the page to approve this.`);
  try { return await connection.provider.request({ method: 'personal_sign', params: [stringToHex(text), connection.address] } as never) as unknown as Hex; }
  catch { throw new WalletError(403, 'You did not approve it, so nothing was changed.'); }
}
export async function change(owner: Owner, connection: Connection | undefined, wanted: Change, limits: Limits): Promise<Result> {
  if (!needsApproval(wanted, limits)) return call(owner.session, { change: wanted });
  const at = Date.now(); return call(owner.session, { change: wanted, at, signature: await sign(owner, connection, approvalText(location.host, owner.address, wanted, at)) });
}
export async function openWallet(connection?: Connection): Promise<{ owner: Owner; wallet: WalletView }> {
  const accounts = connection ? null : await import('viem/accounts'), key = accounts?.generatePrivateKey();
  const address = connection ? connection.address : accounts!.privateKeyToAccount(key!).address, at = Date.now();
  const made = await call('', { change: { do: 'open' }, owner: address, at, signature: await sign({ address, key }, connection, approvalText(location.host, address, { do: 'open' }, at)) });
  const owner: Owner = { address, session: made.session!, ...(key ? { key } : {}) }; keepOwner(owner); return { owner, wallet: made.wallet };
}
