// What the shared swap engine expects from a browser and React Native does not have.
import 'expo-sqlite/localStorage/install';
import * as Crypto from 'expo-crypto';
const g = globalThis as unknown as { crypto?: Partial<Crypto> }, own = g.crypto ?? {};
if (!own.getRandomValues || !own.randomUUID) Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { ...own, getRandomValues: Crypto.getRandomValues, randomUUID: Crypto.randomUUID } });
const signal = AbortSignal as unknown as { timeout?: (ms: number) => AbortSignal };
signal.timeout ??= ms => { const stop = new AbortController(); setTimeout(() => stop.abort(), ms); return stop.signal; };
