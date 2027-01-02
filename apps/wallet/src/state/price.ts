// What a swap costs and how its price is kept fresh. Used by the phone app and by the browser extension.
import { useEffect, useRef, useState } from 'react';
import type { ChainId, Coin, Fee, Quote } from '../../../../packages/markets/src/types';
import type { money } from './money';
import { ENGINES, worth, type Step } from '../../../../packages/wallet-check/src/live/engines';

type Money = ReturnType<typeof money.get>;
/** The same coin with its newest price and logo. Without a price a quote cannot say what it is worth in dollars. */
export const fresh = (m: Money, chain: ChainId, coin: Coin): Coin => { const same = (c: Coin) => c.id === coin.id, here = m[chain].list.map(h => h.coin).find(same), known = m.coins[chain].find(same); return here?.price != null ? here : known ?? here ?? coin; };
/** A loss above `warn` is pointed out, and above `stop` it has to be confirmed. The same limits as on the website. */
export const IMPACT = { warn: .03, stop: .1 }, TOLD: Record<Step, string> = { checking: 'Checking it first', allowing: 'Allowing exactly this amount', signing: 'Signing', sending: 'Sending' };
export const lossOf = (q: Quote): number | null => q.inputUsd && q.outputUsd ? Math.max(0, 1 - q.outputUsd / q.inputUsd) : q.impact;
/** Our fee, the router's and the network's in one number, in dollars. Null when a part of it has no price. */
export function totalFee(q: Quote, native: Coin | undefined): number | null { const value = q.inputUsd ?? q.outputUsd; return value === null || q.networkFee !== null && !native?.price ? null : value * q.feeBps / 10_000 + (q.networkFee ?? 0) * (native?.price ?? 0); }
export function usePrice(chain: ChainId, ask: { from: Coin; to: Coin; input: bigint | null; wallet: string; slippageBps: number | null; fee: Fee | null }, paused: boolean) {
  const key = ask.input ? [chain, ask.from.id, ask.to.id, ask.input, ask.slippageBps ?? 'auto', ask.fee?.bps ?? 0].join('|') : '', [state, setState] = useState<{ key: string; quote?: Quote; error?: string }>({ key: '' }), latest = useRef(ask), stopped = useRef(paused); latest.current = ask; stopped.current = paused;
  useEffect(() => {
    if (!key) return; let alive = true, timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      if (!stopped.current) try { const quote = await ENGINES[chain].quote({ ...latest.current, input: latest.current.input! }); if (alive && !stopped.current) setState({ key, quote }); }
      // An old price is taken off the screen when it cannot be refreshed: nobody should agree to it.
      catch (error) { if (alive && !stopped.current) setState({ key, error: (error as Error).message }); }
      if (alive) timer = setTimeout(load, stopped.current ? 1000 : ENGINES[chain].every);
    }; timer = setTimeout(load, 350); return () => { alive = false; clearTimeout(timer); };
  }, [key]);
  return state.key === key ? state : { key, quote: undefined, error: undefined };
}
