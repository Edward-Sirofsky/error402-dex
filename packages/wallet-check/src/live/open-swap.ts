// A swap that was handed to the network is written down here first, so that closing the page or a lost answer never leads
// to the same swap being sent twice. It is removed once the network has given a clear answer.
import type { ChainId } from '../../../markets/src/types';
export type OpenSwap = { key: string; chain: ChainId; wallet: string; label: string; at: number; /** Transaction id, once it is known. */ id: string | null; /** Solana: it can only land while this is valid. */ blockhash?: string; /** Avalanche: the number this transaction uses up. */ nonce?: number; /** The fee a sponsor set aside for it. */ hold?: string };
export type Settled = 'waiting' | 'done' | 'failed' | 'never' | 'unclear';
export const OPEN_KEY = 'error402-open-swaps';
type Store = Pick<Storage, 'getItem' | 'setItem'>;
export function openSwaps(store: () => Store) {
  const read = (): OpenSwap[] => { try { const list = JSON.parse(store().getItem(OPEN_KEY) ?? '[]') as OpenSwap[]; return Array.isArray(list) ? list.filter(s => s && typeof s.key === 'string' && typeof s.wallet === 'string' && typeof s.at === 'number' && (s.chain === 'solana' || s.chain === 'avalanche')) : []; } catch { return []; } };
  const write = (list: OpenSwap[]) => store().setItem(OPEN_KEY, JSON.stringify(list));
  return { read, of: (chain: ChainId, wallet: string) => read().filter(s => s.chain === chain && s.wallet === wallet),
    /** Returns false when the browser cannot store it. Then nothing may be sent. */
    add(swap: OpenSwap): boolean { try { write([...read().filter(s => s.key !== swap.key), swap]); return read().some(s => s.key === swap.key); } catch { return false; } },
    change(key: string, change: Partial<OpenSwap>) { try { write(read().map(s => s.key === key ? { ...s, ...change } : s)); } catch {} },
    drop(key: string) { try { write(read().filter(s => s.key !== key)); } catch {} } };
}
export const swaps = openSwaps(() => localStorage);
