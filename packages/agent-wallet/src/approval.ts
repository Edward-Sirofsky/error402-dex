// The exact text the owner signs. The page and the server both build it from the same change, so what the wallet shows is
// what the server checks. A signature is good for one change, on one site, for five minutes, once.
import { usd, WAIT_MS, type Change, type Limits } from './types.js';

export const APPROVAL_MS = 5 * 60_000;
const stops = (l: Limits) => `${usd(l.perPack * 100)} per pack, ${usd(l.perTrade * 100)} per trade and ${usd(l.perDay * 100)} per day for packs`;
const line = (change: Change): string => {
  switch (change.do) {
    case 'open': return 'Open my agent wallet on this device';
    case 'save-wallet': return `Save the wallet "${change.name}"\nAddress: ${change.address}\nMy agents can send to it after ${WAIT_MS / 60_000} minute`;
    case 'connect': return `Let ${change.name} use my agent wallet, inside my limits`;
    case 'limits': return `Set my limits to ${stops(change)}`;
    case 'approve': return `Allow this once: ${change.text}${change.limits ? `\nAnd set my limits to ${stops(change.limits)}` : ''}`;
    case 'resume': return 'Let my agents spend again';
    default: return change.do;
  }
};
export const approvalText = (site: string, owner: string, change: Change, at: number) =>
  `error402 agent wallet\n\n${line(change)}\n\nPractice money only. This signature cannot move anything from your real wallet.\n\nSite: ${site}\nWallet: ${owner.toLowerCase()}\nTime: ${new Date(at).toISOString()}`;

/** Anything that gives an agent more room needs the owner's signature. Anything that takes room away works at once. */
export function needsApproval(change: Change, now: Limits | null): boolean {
  if (change.do === 'limits') return !now || change.perPack > now.perPack || change.perTrade > now.perTrade || change.perDay > now.perDay;
  return change.do === 'open' || change.do === 'save-wallet' || change.do === 'connect' || change.do === 'resume' || change.do === 'approve';
}
