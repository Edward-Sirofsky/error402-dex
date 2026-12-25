// The line of the price chart.
/** A smooth line through every point that never swings past a high or a low, because that would show prices that did not exist. */
export function smooth(p: { x: number; y: number }[]): string {
  if (p.length < 2) return ''; const n = p.length, slope = p.slice(1).map((b, i) => (b.y - p[i]!.y) / (b.x - p[i]!.x)), m = p.map((_, i) => i === 0 ? slope[0]! : i === n - 1 ? slope[n - 2]! : slope[i - 1]! * slope[i]! <= 0 ? 0 : 2 * slope[i - 1]! * slope[i]! / (slope[i - 1]! + slope[i]!)), f = (v: number) => v.toFixed(2);
  return p.slice(1).reduce((d, b, i) => { const a = p[i]!, w = (b.x - a.x) / 3; return `${d}C${f(a.x + w)} ${f(a.y + m[i]! * w)} ${f(b.x - w)} ${f(b.y - m[i + 1]! * w)} ${f(b.x)} ${f(b.y)}`; }, `M${f(p[0]!.x)} ${f(p[0]!.y)}`);
}
