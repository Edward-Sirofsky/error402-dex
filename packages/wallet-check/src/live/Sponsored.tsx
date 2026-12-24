// The small pieces that show a sponsor on the swap page. The word "Sponsored" is always there.
import type { Sponsor } from '../../../sponsors/src/rules';
import type { Quote } from '../../../markets/src/types';
import { CoinIcon } from './CoinPicker';

type Face = Pick<Sponsor, 'name' | 'logo' | 'coin'>;
export const SponsorLogo = ({ sponsor, size }: { sponsor: Face; size: number }) => <CoinIcon coin={{ ...sponsor.coin, symbol: sponsor.name || sponsor.coin.symbol, icon: sponsor.logo }} size={size}/>;
export const PaidButton = ({ sponsor, text }: { sponsor: Face; text: string }) => <span className="s-button"><SponsorLogo sponsor={sponsor} size={36}/><span><b>{text}</b><small>No fee. Sponsored by {sponsor.name || 'you'}</small></span></span>;
export const Strip = ({ sponsor, onPick }: { sponsor: Sponsor; onPick: () => void }) => <button type="button" className="s-strip" onClick={onPick}><SponsorLogo sponsor={sponsor} size={30}/><span><b>No fee on {sponsor.coin.symbol} swaps</b><small>Sponsored by {sponsor.name}</small></span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="m4.5 2.5 3.5 3.5-3.5 3.5"/></svg></button>;
/** The moment our name is about: the bill that somebody else picked up. */
export const Covered = ({ sponsor, saved }: { sponsor: Sponsor; saved: number | null }) => <div className="s-402"><SponsorLogo sponsor={sponsor} size={34}/><p><s>402 Payment Required</s><b>Paid by {sponsor.name}</b>{saved !== null && saved >= 0.01 && <small>You saved {cents(saved)}</small>}</p></div>;

export const cents = (v: number): string => v < 0.01 ? 'Under $0.01' : v.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
/** One number for everything on top of the price. Opening it shows what it is made of. */
export function TotalFee({ quote, bps, sponsor, native, router, connected }: { quote: Quote; bps: number; sponsor: Sponsor | null; native: { symbol: string; price: number | null }; router: string; connected: boolean }) {
  const value = quote.inputUsd ?? quote.outputUsd, ours = value === null ? null : value * bps / 10_000, amount = quote.networkFee, free = amount === null && connected, network = free ? 0 : amount !== null && native.price ? amount * native.price : null;
  const whole = ours !== null && network !== null ? ours + network : null, pay = sponsor ? network : whole, open = amount === null && !connected;
  const text = (v: number | null) => v === null ? null : v === 0 ? '$0' : cents(v), who = quote.feeBps > 0 && quote.ourFeeBps !== quote.feeBps ? quote.ourFeeBps ? `error402 and ${router}` : router : 'error402';
  return <details className="s-fee"><summary><span>Total fee</span><span>{sponsor && <s>{text(whole ?? ours) ?? `${bps / 100}%`}</s>}{text(pay) ?? (sponsor ? 'Network fee only' : bps ? open && ours !== null ? `${cents(ours)} + network` : `${bps / 100}% + network` : 'Network fee only')}</span></summary>
    {bps > 0 && <p><span>{who}, {bps / 100}%</span><span>{sponsor ? `Paid by ${sponsor.name}` : text(ours) ?? 'Included'}</span></p>}
    <p><span>{quote.chain === 'solana' ? 'Solana' : 'Avalanche'} network</span><span>{free ? 'Paid for you' : amount === null ? 'Shown once connected' : `About ${amount.toLocaleString('en-US', { maximumSignificantDigits: 2 })} ${native.symbol}`}</span></p></details>;
}
