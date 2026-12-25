// QR codes: what they say, and the ones this app makes. Payment links follow the standards that other wallets use too:
// BIP21 for Bitcoin, EIP-681 for Ethereum and its relatives, and Solana Pay. A link only fills in the form. Its owner still
// sees the whole address and the amount, and has to say yes.
import { readPairLink, type Code } from '../../../../packages/pair/src/pair';
import { getAddress } from 'viem';
import { isSolanaAddress } from '../../../../packages/markets/src/base58';
import { readAddress, type Read } from './address';
import { plain, readAmount } from './amount';
import { isBitcoin } from './bitcoin';
import { EVM, INFO, isEvm, NETS, type EvmNet, type Net } from './networks';

/** `coin`: null is the network's own coin. The amount is a decimal text or already in the smallest unit, as the link had it. */
export type Request = { net: Net; to: string; coin: string | null; amount: { text: string } | { units: bigint } | null };
export type Scanned =
  | { kind: 'pay'; request: Request }
  | { kind: 'address'; address: string; nets: Net[] }
  | { kind: 'connect'; code: Code }
  /** One of our own pages, such as a gift. */
  | { kind: 'site'; path: string }
  | { kind: 'none'; problem: string };
const no = (problem: string): Scanned => ({ kind: 'none', problem });
const NOT_READABLE = 'This payment link is not complete, so nothing was filled in.';
const decimal = (text: string | null): string | null => text !== null && /^(\d{1,24}(\.\d{1,18})?|\.\d{1,18})$/.test(text) && Number(text) > 0 ? text : null;
/** Whole units, also written as 2.5e18. */
function units(text: string | null): bigint | null {
  const m = /^(\d{1,60})(?:\.(\d{1,40}))?(?:e(\d{1,2}))?$/i.exec(text ?? ''); if (!m) return null; const part = m[2] ?? '', up = Number(m[3] ?? 0); if (part.length > up) return null; const n = BigInt(m[1]! + part) * 10n ** BigInt(up - part.length); return n > 0n && n < 2n ** 256n ? n : null;
}
function readPay(text: string): Scanned | null {
  const m = /^(bitcoin|ethereum|solana):(.*)$/is.exec(text); if (!m) return null; const scheme = m[1]!.toLowerCase(), [head = '', query = ''] = [m[2]!.split('?')[0], m[2]!.split('?').slice(1).join('?')], q = new URLSearchParams(query), found = (request: Request): Scanned => ({ kind: 'pay', request });
  if (scheme === 'bitcoin') {
    const read = readAddress(head, 'bitcoin'); if (!read.address) return no(read.problem ?? NOT_READABLE); if ([...q.keys()].some(k => /^req-/i.test(k))) return no('This link asks for something that 402 cannot do.');
    const wish = q.get('amount'); if (wish !== null && !decimal(wish)) return no(NOT_READABLE); return found({ net: 'bitcoin', to: read.address, coin: null, amount: wish === null ? null : { text: wish } });
  }
  if (scheme === 'solana') {
    if (/^https?(:|%3a)/i.test(head)) return no('This code lets a website decide what you sign. 402 never does that.'); const read = readAddress(head, 'solana'); if (!read.address) return no(read.problem ?? NOT_READABLE);
    if (q.has('reference') || q.has('memo')) return no('This shop needs a note on the payment to recognize it, and 402 cannot add one yet. Pay another way.');
    const wish = q.get('amount'), coin = q.get('spl-token'); if (wish !== null && !decimal(wish) || coin !== null && !isSolanaAddress(coin)) return no(NOT_READABLE); return found({ net: 'solana', to: read.address, coin, amount: wish === null ? null : { text: wish } });
  }
  const e = /^(?:pay-)?(0x[0-9a-fA-F]{40})(?:@(\d{1,12}))?(?:\/([A-Za-z0-9_]*))?$/.exec(head); if (!e) return no(NOT_READABLE);
  const net = e[2] ? (Object.keys(EVM) as EvmNet[]).find(n => String(EVM[n].id) === e[2]) : 'ethereum'; if (!net) return no('This code is for a network that is not in 402.');
  if (e[3] && e[3] !== 'transfer') return no('This link asks for something other than a payment. 402 never does that.');
  if (e[3]) { // The address in front is the coin, and the one behind it gets the money.
    const read = readAddress(q.get('address') ?? '', net), wish = q.get('uint256'), amount = units(wish), coin = readAddress(e[1]!, net); if (!read.address) return no(read.problem ?? NOT_READABLE); if (!coin.address || wish !== null && amount === null || q.has('value')) return no(NOT_READABLE); return found({ net, to: read.address, coin: coin.address, amount: amount === null ? null : { units: amount } });
  }
  const read = readAddress(e[1]!, net), wish = q.get('value'), amount = units(wish); if (!read.address) return no(read.problem ?? NOT_READABLE); if (wish !== null && amount === null) return no(NOT_READABLE);
  return found({ net, to: read.address, coin: null, amount: amount === null ? null : { units: amount } });
}
/** `sites`: our own website, and nothing else. */
export function readCode(raw: string, sites: readonly string[]): Scanned {
  const text = raw.trim(); if (!text) return no('This code is empty.'); const code = readPairLink(text, sites); if (code) return { kind: 'connect', code }; const pay = readPay(text); if (pay) return pay;
  const web = /^(https?:\/\/[^/?#]+)(\/.*)?$/i.exec(text);
  if (web) { const path = web[2] ?? '/'; if (!sites.includes(web[1]!.toLowerCase())) return no('This code opens a website that has nothing to do with 402, so it was not opened.'); return /^\/(gift\/[A-Za-z0-9_-]{4,40}|rip\/[A-Za-z0-9_-]{4,40}|#(battle|gift|rip)=[A-Za-z0-9_-]{1,60})$/.test(path) ? { kind: 'site', path } : no('This code only leads to our website. To connect, press Connect wallet there and choose 402.'); }
  if (/^0x[0-9a-f]{64}$/i.test(text) || text.split(/\s+/).length >= 12) return no('This looks like a secret key or recovery words. Never scan or share those.');
  const nets = NETS.filter(n => readAddress(text, n).address); if (nets.length) return { kind: 'address', address: readAddress(text, nets[0]!).address!, nets };
  return no(/^0x/i.test(text) ? readAddress(text, 'ethereum').problem! : isBitcoin(text) ? NOT_READABLE : 'This code is not an address, a payment or a 402 connection.');
}
/** A code that asks for a payment, readable by other wallets too. Without an amount it is just the address. */
export function requestLink(net: Net, to: string, coin: { id: string; native: boolean; decimals: number }, amount: bigint | null): string {
  if (!amount) return to; if (net === 'bitcoin') return `bitcoin:${to}?amount=${plain(amount, 8)}`;
  if (isEvm(net)) return coin.native ? `ethereum:${getAddress(to)}@${EVM[net].id}?value=${amount}` : `ethereum:${getAddress(coin.id)}@${EVM[net].id}/transfer?address=${getAddress(to)}&uint256=${amount}`;
  return `solana:${to}?amount=${plain(amount, coin.decimals)}${coin.native ? '' : `&spl-token=${coin.id}`}`;
}
export const coinId = (r: Request): string => r.coin ?? INFO[r.net].coin.id;
export const isLink = (text: string): boolean => /^(bitcoin|ethereum|solana):/i.test(text.trim());
export const wished = (r: Request, decimals: number): bigint | null => !r.amount ? null : 'units' in r.amount ? r.amount.units : readAmount(r.amount.text, decimals);
/** What somebody typed, pasted or scanned while sending one particular coin: an address, or a payment link for that coin. */
export function readReceiver(text: string, net: Net, coin: { id: string; symbol: string; decimals: number }): Read & { amount?: bigint | null } {
  if (!isLink(text)) return readAddress(text, net); const read = readPay(text.trim()); if (read?.kind !== 'pay') return { address: null, problem: read?.kind === 'none' ? read.problem : NOT_READABLE }; const { request: r } = read;
  if (r.net !== net) return { address: null, problem: `This link asks for a payment on ${INFO[r.net].name}, and this coin is on ${INFO[net].name}.` };
  if (coinId(r).toLowerCase() !== coin.id.toLowerCase()) return { address: null, problem: `This link asks for another coin, not ${coin.symbol}.` }; return { address: r.to, problem: null, amount: wished(r, coin.decimals) };
}
