// Presents from friends that still have packs in them. Only their ids are kept, so the Packs tab can say that something is waiting
// before the Packs page itself is loaded.
import { useSyncExternalStore } from 'react';
const PLACE = 'error402-free', MOST = 30, listeners = new Set<() => void>();
let memory: string[] | null = null;
export function freeIds(): string[] {
  if (memory) return memory;
  try { const list = JSON.parse(localStorage.getItem(PLACE) ?? '[]') as unknown; memory = Array.isArray(list) ? list.filter((id): id is string => typeof id === 'string').slice(0, MOST) : []; } catch { memory = []; }
  return memory;
}
export function keepFree(ids: string[]): void {
  memory = ids.slice(0, MOST); try { localStorage.setItem(PLACE, JSON.stringify(memory)); } catch { /* private browsing: they last as long as the page */ }
  for (const tell of listeners) tell();
}
const listen = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
/** A small light on the word Packs in the menu, as long as there are free packs to open. */
export const Waiting = () => useSyncExternalStore(listen, () => freeIds().length > 0, () => false) ? <span className="f-present" role="img" aria-label="free packs waiting"/> : null;
