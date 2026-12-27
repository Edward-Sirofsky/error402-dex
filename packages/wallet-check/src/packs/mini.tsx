// Card pictures for places that show a whole room at once. They come straight from the supplier's picture server, as a full
// room looks at thousands of them, and our own address is the second try.
import { useState } from 'react';
import { IMAGE_ORIGIN } from '../../../packs/src/normalize';

const ours = (id: string) => `/api/packs/image/${id}`, failed = new Set<string>(), asked = new Map<string, HTMLImageElement>();
/** Asks for a picture ahead of time, so it is there when its card turns. */
export function fetchMini(id: string) { if (!id || asked.has(id)) return; const i = new Image(); i.decoding = 'async'; i.onerror = () => { if (failed.has(id)) return; failed.add(id); i.src = ours(id); }; i.src = IMAGE_ORIGIN + id; asked.set(id, i); }
export const dropMinis = () => asked.clear();

export function Mini({ id }: { id: string }) {
  const [src, setSrc] = useState(() => !id ? '' : failed.has(id) ? ours(id) : IMAGE_ORIGIN + id), [ready, setReady] = useState(false);
  return src ? <img src={src} alt="" decoding="async" data-ready={ready} onLoad={() => setReady(true)} onError={() => { if (src === ours(id)) return; failed.add(id); setSrc(ours(id)); }}/> : null;
}
