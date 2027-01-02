// Who gets it: the same checks and the same warnings in the app and in the browser, whether coins or an NFT are sent.
import type { Coin } from '../../../../packages/markets/src/types';
import { lookalike, short } from '../net/address';
import { addressOn, isEvm, type Net } from '../net/networks';
import { readReceiver } from '../net/request';
import { partners } from './log';
import { owner } from './money';
import { session } from './session';

export type Receiver = ReturnType<typeof useReceiver>;
export function useReceiver(text: string, net: Net, coin: Coin) {
  const { saved } = session.use(), read = text.trim() ? readReceiver(text, net, coin) : null, to = read?.address ?? null, me = addressOn(owner(), net);
  // The three Ethereum-style networks share addresses, so a name saved on one of them is right on the others too.
  const list = saved.filter(s => s.chain === net || isEvm(s.chain) && isEvm(net)), known = [...list.map(s => s.address), ...partners(), me], fake = to ? lookalike(to, known) : null, name = to ? list.find(s => s.address === to)?.name ?? null : null;
  return { net, read, to, list, fake, name, own: to === me, met: to !== null && known.includes(to) };
}
/** What is unusual about this receiver, in one sentence. */
export function careful(r: Receiver, warn: 'program' | 'new' | null): { tone: 'down' | 'warn'; text: string } | null {
  if (r.fake) return { tone: 'down', text: `Careful: this address looks like ${r.list.find(s => s.address === r.fake)?.name ?? short(r.fake)}, but it is a different one. Thieves do this on purpose. Get the address again from the person you want to pay.` };
  if (r.met) return null;
  return warn === 'program' ? { tone: 'warn', text: 'This address is a program, not an ordinary wallet. Only go on if you know it.' } : warn === 'new' ? { tone: 'warn', text: 'This address has never been used on this network. That is normal for a new wallet, but check every part of it.' } : null;
}
export const placeholder = (net: Net): string => net === 'bitcoin' ? 'Bitcoin address, often starts with bc1' : net === 'solana' ? 'Solana address' : 'Address, starts with 0x';
