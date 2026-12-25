import { useMemo } from 'react';
import { encode } from 'uqr';
export function Qr({ text, label = 'QR code with the link to this gift' }: { text: string; label?: string }) {
  const { data, size } = useMemo(() => encode(text, { ecc: 'M', border: 2 }), [text]);
  return <svg className="f-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges"><path fill="currentColor" d={data.flatMap((row, y) => row.map((on, x) => on ? `M${x} ${y}h1v1h-1z` : '')).join('')}/></svg>;
}
