// A tiny shared state: read it with useStore, change it with set.
import { useSyncExternalStore } from 'react';
export function store<T extends object>(first: T) {
  let now = first; const listeners = new Set<() => void>(), listen = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };
  return { get: () => now, listen, set(change: Partial<T>) { now = { ...now, ...change }; for (const tell of [...listeners]) tell(); }, use: (): T => useSyncExternalStore(listen, () => now, () => now) };
}
/** Settings that are not secret. Anything unreadable counts as not set. */
export const kept = { read<T>(key: string, other: T, fits: (v: unknown) => boolean = () => true): T { try { const v = JSON.parse(localStorage.getItem(`402.${key}`) ?? 'null') as unknown; return v !== null && fits(v) ? v as T : other; } catch { return other; } }, write(key: string, value: unknown) { try { localStorage.setItem(`402.${key}`, JSON.stringify(value)); } catch { /* The app works without it. */ } }, drop(key: string) { try { localStorage.removeItem(`402.${key}`); } catch { /* same */ } } };
