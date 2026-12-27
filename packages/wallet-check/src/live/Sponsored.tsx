// The small pieces that show a sponsor on the swap page. The word "Sponsored" is always there.
import type { Sponsor } from '../../../sponsors/src/rules';
import type { Quote } from '../../../markets/src/types';
import { MARK } from '../mark';
import { CoinIcon } from './CoinPicker';

export type Face = Pick<Sponsor, 'name' | 'logo' | 'coin'>;
/** Swaps between two stablecoins: here error402 itself is the sponsor. */
export const HOUSE: Face = { name: 'error402', logo: null, coin: { id: 'error402', symbol: 'error402', name: 'error402', decimals: 0, icon: null, verified: true, native: false, price: null, change: null, liquidity: null, volume: null } };
export const SponsorLogo = ({ sponsor, size }: { sponsor: Face; size: number }) => sponsor === HOUSE ? <svg className="s-mark" viewBox="0 0 32 32" width={size} height={size} aria-hidden="true"><circle cx="16" cy="16" r="16"/><path className="g-mark-cold" d={MARK.cold}/><path className="g-mark-hot" d={MARK.hot}/></svg> : <CoinIcon coin={{ ...sponsor.coin, symbol: sponsor.name || sponsor.coin.symbol, icon: sponsor.logo }} size={size}/>;
export const PaidButton = ({ sponsor, text }: { sponsor: Face; text: string }) => <span className="s-button"><SponsorLogo sponsor={sponsor} size={36}/><span><b>{text}</b><small>No fee. Sponsored by {sponsor.name || 'you'}</small></span></span>;

export const cents = (v: number): string => v < 0.01 ? 'Under $0.01' : v.toLocaleString('en-US', { style: 'currency', currency: 'USD' });
/** One number for everything on top of the price. Opening it shows what it is made of. */
export function TotalFee({ quote, bps, sponsor, native, router, connected }: { quote: Quote; bps: number; sponsor: Face | null; native: { symbol: string; price: number | null }; router: string; connected: boolean }) {
  const value = quote.inputUsd ?? quote.outputUsd, ours = value === null ? null : value * bps / 10_000, amount = quote.networkFee, free = amount === null && connected, network = free ? 0 : amount !== null && native.price ? amount * native.price : null;
  const whole = ours !== null && network !== null ? ours + network : null, pay = sponsor ? network : whole, open = amount === null && !connected;
  const text = (v: number | null) => v === null ? null : v === 0 ? '$0' : cents(v), who = quote.feeBps > 0 && quote.ourFeeBps !== quote.feeBps ? quote.ourFeeBps ? `error402 and ${router}` : router : 'error402';
  return <details className="s-fee"><summary><span>Total fee</span><span>{sponsor && bps > 0 && <s>{text(whole ?? ours) ?? `${bps / 100}%`}</s>}{text(pay) ?? (sponsor ? 'Network fee only' : bps ? open && ours !== null ? `${cents(ours)} + network` : `${bps / 100}% + network` : 'Network fee only')}</span></summary>
    {sponsor === HOUSE && <p><span>error402</span><span>No fee, sponsored by error402</span></p>}
    {bps > 0 && <p><span>{who}, {bps / 100}%</span><span>{sponsor ? `Paid by ${sponsor.name}` : text(ours) ?? 'Included'}</span></p>}
    <p><span>{quote.chain === 'solana' ? 'Solana' : 'Avalanche'} network</span><span>{free ? 'Paid for you' : amount === null ? 'Shown once connected' : `About ${amount.toLocaleString('en-US', { maximumSignificantDigits: 2 })} ${native.symbol}`}</span></p></details>;
}
