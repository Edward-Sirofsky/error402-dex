// This device's clock compared with the server's, so that everybody sees the same thing at the same moment.
/** This device's clock minus the server's, in ms. An answer that waited, on its way or for a busy page, makes it look too large, so
 *  the smallest one seen is the closest. Without it, a friend whose page is still loading would count down a second behind. */
let ahead = Infinity;
export function setClock(now: number, url: string, asked: number) {
  const arrived = performance.getEntriesByName(url).filter((e): e is PerformanceResourceTiming => e instanceof PerformanceResourceTiming && e.startTime >= asked && e.responseEnd > 0).at(-1);
  ahead = Math.min(ahead, (arrived ? performance.timeOrigin + arrived.responseEnd : Date.now()) - now);
}
/** A moment on the server's clock, on this device's clock. */
export const here = (time: number) => time + (Number.isFinite(ahead) ? ahead : 0);
