// Amounts are whole numbers of the smallest unit from the moment they are typed. No rounding can creep in.
import { formatUnits, parseUnits } from 'viem';
/** Null while nothing useful was typed. */
export function readAmount(text: string, decimals: number): bigint | null {
  const clean = text.replace(',', '.'); if (!/^(\d+\.?\d*|\.\d+)$/.test(clean)) return null;
  const [whole = '', part = ''] = clean.split('.'); if (part.length > decimals) return null; const n = parseUnits(`${whole || '0'}.${part || '0'}`, decimals); return n > 0n ? n : null;
}
export const plain = (amount: bigint, decimals: number): string => formatUnits(amount, decimals);
/** Rounded for reading, always downwards, so nobody is shown more than there is. */
export function nice(amount: bigint, decimals: number, digits = 6): string {
  const [whole = '0', part = ''] = formatUnits(amount, decimals).split('.'), places = whole.length > 3 ? 2 : whole === '0' ? Math.min(decimals, (/^0*/.exec(part)?.[0].length ?? 0) + 4) : Math.max(2, digits - whole.length), cut = part.slice(0, places).replace(/0+$/, '');
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (cut ? `.${cut}` : '');
}
/** What somebody has. A crumb worth nothing would be a long row of zeros, so it only says how little it is. What is sent is always written out exactly. */
export const have = (amount: bigint, decimals: number): string => amount > 0n && decimals > 8 && amount < 10n ** BigInt(decimals - 8) ? '< 0.00000001' : nice(amount, decimals);
export const dollars = (value: number): string => value > 0 && value < 0.01 ? '< $0.01' : `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const price = (value: number): string => value >= 1 ? dollars(value) : `$${value.toLocaleString('en-US', { maximumSignificantDigits: 4, maximumFractionDigits: 12 })}`;
