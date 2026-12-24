// Buying, opening and selling real packs, for the Packs page. All checks live in markets/src/rip.ts.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PackNetwork } from '../../../markets/src/live';
import { asker, buyPacks, resume, sellCards, SHOP, waitingList, type Opened, type Outcome, type Sold, type Step, type Waiting } from '../../../markets/src/rip';
import { readHolding } from '../../../markets/src/sol-guard';
import { tokenAccount } from '../../../markets/src/sol-message';
import { SOLANA_RPC, solanaNode } from '../../../markets/src/sol-rpc';
import type { Offer } from '../../../markets/src/till';
import { SwapError } from '../../../markets/src/types';
import type { Pack } from '../../../packs/src/types';
import type { SolanaConnection } from '../live/solana-wallets';
import { loadLive } from '../live/switch';
import { spent } from '../spent';

/** Given to the Packs page on Solana. `open`: packs can be bought right now. */
export type Real = { on: PackNetwork; open: boolean; wallet: SolanaConnection | null; connect: () => void; /** Goes to the page where USDC can be bought. */ trade?: () => void };
export type Shop = ReturnType<typeof useShop>;
const list = waitingList(() => localStorage);
export function useShop(real: Real | undefined) {
  const on = real?.on ?? 'mainnet', wallet = real?.wallet ?? null, address = wallet?.address, ask = useMemo(() => asker(on), [on]), node = useMemo(() => solanaNode(SOLANA_RPC[on]), [on]);
  const [waiting, setWaiting] = useState<Waiting[]>([]), [balance, setBalance] = useState<number | null>(null), [step, setStep] = useState<Step | null>(null), [offers, setOffers] = useState<Record<string, Offer>>({}), [tick, setTick] = useState(0), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const look = useCallback(() => setWaiting(address ? list.read().filter(w => w.on === on && w.wallet === address) : []), [address, on]);
  useEffect(look, [look, step]);
  useEffect(() => {
    setBalance(null); if (!address) return; let current = true;
    const load = () => node.accounts([tokenAccount(address, SHOP[on].usdc)]).then(([a]) => { if (current) setBalance(Number(readHolding(a ?? null)?.amount ?? 0n) / 1e6); }, () => {});
    void load(); const timer = setInterval(() => { if (!document.hidden) void load(); }, 20_000); return () => { current = false; clearInterval(timer); };
  }, [address, node, on, tick]);
  const sign = useCallback((transactions: string[]) => { if (!wallet) throw new SwapError('Connect your wallet first.'); return wallet.sign(transactions, on === 'mainnet' ? 'solana:mainnet' : 'solana:devnet'); }, [wallet, on]);
  /** One thing at a time, with the step it is at on screen. */
  const run = async <T,>(work: () => Promise<T>): Promise<T> => { try { return await work(); } catch (error) { throw error instanceof SwapError ? error : new SwapError((error as Error)?.message && !(error instanceof TypeError) ? (error as Error).message : 'Something went wrong. Look at “Waiting to open” before you try again.'); } finally { if (alive.current) { setStep(null); setTick(n => n + 1); } look(); } };
  /** Real packs count towards the Ember look. */
  const count = (memos: string[], by: string) => { if (on === 'mainnet') for (const id of memos) spent.add({ kind: 'pack', id, wallet: by }); };
  const onStep = (s: Step) => { if (alive.current) setStep(s); };
  return { on, address, waiting, balance, step, offers,
    buy: (pack: Pack, many: number, turbo: boolean): Promise<Outcome> => run(async () => {
      if (!address) throw new SwapError('Connect your wallet first.');
      // Asked once more, so that sales can be stopped at any moment, also for pages that are already open.
      if (!(await loadLive(true)).packs[on]) throw new SwapError('Packs are not on sale at the moment. Nothing was paid.');
      const bought = await buyPacks({ pack, count: many, turbo, wallet: address, on }, { ask, sign, list, onStep }); count(bought.opened.map(o => o.memo), address); return bought;
    }),
    /** Opens a pack that was paid for earlier, or says what became of it. */
    open: (w: Waiting): Promise<{ opened?: Opened; note: string }> => run(async () => { onStep('opening'); const back = await resume(w, { ask, list }); if (back.opened) count([back.opened.memo], w.wallet); return back; }),
    offer: useCallback(async (card: string): Promise<Offer | null> => { const o = await ask<Offer>('offer', { card }).catch(() => null); if (o && alive.current) setOffers(old => ({ ...old, [card]: o })); return o; }, [ask]),
    sell: (cards: { id: string; least: number }[]): Promise<Sold[]> => run(async () => { if (!address) throw new SwapError('Connect the wallet that holds this card first.'); return sellCards({ cards, wallet: address, on }, { ask, sign, node, onStep }); }),
  };
}
