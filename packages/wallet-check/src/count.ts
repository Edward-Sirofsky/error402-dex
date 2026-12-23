import { useEffect, useRef, useState } from 'react';

/** A number that runs to its new value instead of jumping there. */
export function useCount(value: number, ms = 620): number {
  const [now, setNow] = useState(value), from = useRef(value);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { from.current = value; setNow(value); return; }
    const start = from.current, at = performance.now(); let frame = 0;
    const step = (t: number) => { const k = Math.min(1, (t - at) / ms); from.current = k < 1 ? start + (value - start) * (1 - (1 - k) ** 4) : value; setNow(from.current); if (k < 1) frame = requestAnimationFrame(step); };
    frame = requestAnimationFrame(step); return () => cancelAnimationFrame(frame);
  }, [value, ms]);
  return now;
}
