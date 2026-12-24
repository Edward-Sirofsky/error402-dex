// What it is like to talk to a connected agent, next to the wallet it works on. It plays by itself, and every sentence can be
// tapped. The wallet only exists in this page, but it follows the same rules as the real one, at today's prices.
import React, { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { coinAmount, type Coin, type Prices } from '../../agent-wallet/src/coins';
import { buy, emptyWallet, OverLimit, Refusal, sell, send, swap, view } from '../../agent-wallet/src/rules';
import { usd, type WalletDoc } from '../../agent-wallet/src/types';
import type { Pull } from '../../packs/src/types';
import { useCount } from './count';
import { heatColour, TIER_HEAT, TIER_NAME } from './packs/heat';

type Data = { prices: Prices; pulls: Pull[]; live: boolean };
type Line = { id: number; me: boolean; text: string; no?: boolean };
const PACK = { code: 'pokemon_50', category: 'Pokémon', edition: 'Elite', price: 50, buyback: 85, title: 'Pokémon $50' } as Parameters<typeof buy>[2];
export const SPARE: Data = { live: false, prices: { USDC: 1, USDT: 1, AVAX: 5.6, SOL: 57 }, pulls: [{ id: 'spare', name: 'Pikachu', grade: 'PSA 10', value: 62, tier: 'uncommon', front: '', back: null, at: '', wallet: '' }] };
/** `after`: the sentence that has to come first for this one to make sense. */
export const SCENES: { say: string; after?: number; run: (doc: WalletDoc, data: Data) => string }[] = [
  { say: 'Swap 10 AVAX to USDT', run: (doc, d) => `Done. 10 AVAX became ${swap(doc, 'Claude', 'AVAX', 'USDT', { amount: 10 }, d.prices, Date.now()).received}.` },
  { say: 'Buy me a $50 Pokémon pack', run: (doc, d) => { buy(doc, 'Claude', PACK, 1, d.pulls, Date.now()); const card = doc.cards[0]!; return `You pulled ${/^[aeiou]/i.test(TIER_NAME[card.tier]) ? 'an' : 'a'} ${TIER_NAME[card.tier].toLowerCase()} card worth ${usd(card.value)}. Keep it or sell it?`; } },
  { say: 'Sell it and send 80% to Savings', after: 1, run: doc => { const sold = sell(doc, 'Claude', undefined, Date.now()), sent = send(doc, 'Claude', 'Savings', { percent: 80, of: 'last_sale' }, Date.now()); return `Sold for ${sold.received}. ${sent.sent} is in Savings.`; } },
  { say: 'Now buy a $5,000 pack', run: (doc, d) => { buy(doc, 'Claude', { ...PACK, price: 5000, title: 'that pack' }, 1, d.pulls.map(p => ({ ...p, id: `big ${p.id}` })), Date.now()); return ''; } },
];
export const fresh = (): WalletDoc => ({ ...emptyWallet('demo', 0), limits: { perPack: 100, perTrade: 500, perDay: 500 }, saved: [{ id: 'w1', name: 'Savings', address: '7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU', network: 'solana', readyAt: 0, received: 0 }] });
const wait = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
const Dollars = ({ cents }: { cents: number }) => { const now = useCount(cents); return <>${(Math.round(now) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</>; };
const Units = ({ coin, units }: { coin: Coin; units: number }) => <>{coinAmount(coin, Math.round(useCount(units)))}</>;

export function AgentDemo() {
  const [doc, setDoc] = useState(fresh), [chat, setChat] = useState<Line[]>([]), [thinking, setThinking] = useState(false), [scene, setScene] = useState(-1), [playing, setPlaying] = useState(false), [data, setData] = useState<Data>();
  const root = useRef<HTMLElement>(null), run = useRef(0), id = useRef(0), now = useRef(doc);
  const reset = useCallback(() => { now.current = fresh(); setDoc(now.current); setChat([]); }, []);
  const line = useCallback((text: string, me: boolean, no = false) => { const mine = ++id.current; setChat(old => [...old, { id: mine, me, text, no }].slice(-6)); return mine; }, []);
  /** Plays one sentence and the answer. False when something else was started meanwhile. */
  const play = useCallback(async (at: number, turn: number, d: Data): Promise<boolean> => {
    const { say, after, run: work } = SCENES[at]!, still = matchMedia('(prefers-reduced-motion: reduce)').matches, on = () => run.current === turn;
    if (after !== undefined && !now.current.cards.length && !await play(after, turn, d)) return false;
    setScene(at); const mine = line(still ? say : '', true);
    if (!still) for (let i = 1; i <= say.length; i++) { await wait(26); if (!on()) return false; setChat(old => old.map(l => l.id === mine ? { ...l, text: say.slice(0, i) } : l)); }
    await wait(350); if (!on()) return false; setThinking(true); await wait(still ? 100 : 850); if (!on()) return false; setThinking(false);
    const next = structuredClone(now.current);
    try { line(work(next, d), false); now.current = next; setDoc(next); } catch (error) { if (!(error instanceof Refusal)) throw error; line(error instanceof OverLimit ? `That is ${error.message[0]!.toLowerCase()}${error.message.slice(1)} I asked you first: allow it once, or not?` : `I can't. ${error.message}`, false, true); }
    await wait(2600); return on();
  }, [line]);
  const all = useCallback(async (d: Data) => { const turn = ++run.current; setPlaying(true); setThinking(false); for (;;) { reset(); for (let i = 0; i < SCENES.length; i++) if (!await play(i, turn, d)) return; await wait(3500); if (run.current !== turn) return; } }, [play, reset]);
  const stop = () => { run.current++; setPlaying(false); setThinking(false); };
  const say = async (at: number) => { stop(); const turn = run.current; if (at === 1 && now.current.cards.length) { now.current = { ...now.current, cards: [] }; setDoc(now.current); } if (await play(at, turn, data ?? SPARE)) setScene(-1); };

  useEffect(() => {
    const get = (path: string) => fetch(path).then(r => r.ok ? r.json() : Promise.reject(new Error()));
    let gone = false; void Promise.all([get('/api/coins'), get('/api/packs/pulls?pack=pokemon_50')]).then(([a, b]) => ({ prices: a.prices as Prices, pulls: b.data as Pull[], live: true })).then(d => d.prices.AVAX && d.prices.USDT && d.prices.USDC && d.pulls.length ? d : SPARE, () => SPARE).then(d => { if (!gone) setData(d); });
    return () => { gone = true; run.current++; };
  }, []);
  // Starts when it comes into view, and never by itself for people who asked for less movement.
  useEffect(() => {
    if (!data || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const watch = new IntersectionObserver(seen => { if (seen.some(e => e.isIntersecting)) { watch.disconnect(); void all(data); } }, { threshold: 0.35 }); watch.observe(root.current!); return () => watch.disconnect();
  }, [data, all]);

  const seen = view(doc, 0, data?.prices ?? SPARE.prices), card = doc.cards[0], used = Math.min(1, doc.spends.reduce((sum, s) => sum + s.amount, 0) / (doc.limits.perDay * 100));
  const coins = (['AVAX', 'SOL', 'USDT'] as Coin[]).map(coin => ({ coin, units: seen.coins.find(c => c.coin === coin)?.units ?? 0 }));
  return <figure className="w-demo" ref={root} aria-label="Example: talking to your agent">
    <div className="w-demo-top"><strong>This is how it works</strong><button type="button" className="w-text" onClick={() => playing ? stop() : void all(data ?? SPARE)}>{playing ? 'Pause' : 'Play'}</button></div>
    <div className="w-stage">
      <div className="w-chat"><p className="w-chat-top"><i aria-hidden="true"><b/><b/><b/><b/></i>Your agent</p>
        <div className="w-lines">{chat.map(l => <p key={l.id} data-me={l.me || undefined} data-no={l.no || undefined}>{l.text || '\u00a0'}</p>)}{thinking && <p className="w-dots" aria-label="Working"><i/><i/><i/></p>}</div></div>
      <div className="w-live" style={{ '--heat': heatColour(0.25 + used * 0.75), '--warm': 0.25 + used * 0.75 } as CSSProperties}>
        <p className="w-live-top">Agent wallet<small>Practice money</small></p>
        <p className="w-live-sum"><Dollars cents={doc.balance}/></p>
        <ul>{coins.map(c => <li key={c.coin} data-zero={!c.units}><span>{c.coin}</span><b><Units coin={c.coin} units={c.units}/></b></li>)}<li data-to="true" data-zero={!doc.saved[0]!.received}><span>Savings, your own wallet</span><b><Dollars cents={doc.saved[0]!.received}/></b></li></ul>
        <div className="w-slot" data-on={!!card} style={card && { '--heat': heatColour(TIER_HEAT[card.tier]) } as CSSProperties}>{card ? <><>{card.front && <img key={card.id} src={`/api/packs/image/${card.front}`} alt=""/>}</><span><b>{usd(card.value)}</b><small>{card.name}</small></span></> : <span><small>Cards it opens show up here</small></span>}</div>
      </div>
    </div>
    <div className="w-says" role="group" aria-label="Try a sentence">{SCENES.map((s, i) => <button key={s.say} type="button" data-on={scene === i || undefined} onClick={() => void say(i)}>{s.say}</button>)}</div>
    <figcaption>{data?.live ? 'Example with today’s prices and a card somebody really pulled. ' : 'Example. '}Tap a sentence to try it.</figcaption>
  </figure>;
}
