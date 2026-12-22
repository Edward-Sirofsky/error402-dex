export function parseUsdc(value: unknown): bigint {
  if (typeof value !== 'string' || value.length > 32 || !/^(0|[1-9]\d*)(\.\d{1,6})?$/.test(value)) throw new Error('Use a positive USDC amount with up to six decimal places.');
  const [whole, fraction = ''] = value.split('.');
  const units = BigInt(whole!) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
  if (units < 1_000_000n || units > 1_000_000_000n) throw new Error('The local example accepts 1–1,000 USDC.');
  return units;
}
export function displayUnits(units: bigint): string {
  return `${units / 1_000_000n}.${(units % 1_000_000n).toString().padStart(6, '0')}`;
}
