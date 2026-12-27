// The box under the swap button. It is always there: between swaps it belongs to whoever sponsors them, while a swap runs
// it shows the two coins, and when the network has confirmed it, this is where it happens.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Coin } from '../../../markets/src/types';
import type { Shade } from '../packs/heat';
import { boxLight, MEET, type BoxLight } from './box-light';
import { CoinIcon } from './CoinPicker';
import type { Step } from './engines';
import { cents, SponsorLogo, type Face } from './Sponsored';

export type Slide = { key: string; sponsor: Face; title: string; text: string; /** Fills in a swap that this message is about. */ go?: () => void };
type Shown = Pick<Coin, 'symbol' | 'icon'>;
export type Trip = { from: Shown; to: Shown; paid: string; got: string };
export type Moment = Trip & { id: string; url: string; explorer: string; /** Null when the swap had its normal fee. */ by: Face | null; saved: number | null; /** True when the network has not told the exact amount. */ about?: boolean };

const POWER: Record<Step, number> = { checking: 0.6, allowing: 0.6, signing: 0.7, sending: 1 }, COIN = 48, SIDE = 18, STAY = 6500;
export const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion:reduce)').matches;
const shadeOf = (look: string): Shade => ({ dark: look === 'light' ? 0 : 1, ember: look === 'ember' ? 1 : 0 });
const FAR = `translateX(calc(100cqw - ${COIN + 2 * SIDE}px))`, MIDDLE = `translateX(calc(50cqw - ${COIN / 2 + SIDE}px))`;

/** The ticket keeps its numbers until "Swap confirmed" has played, so that nothing jumps while people look at it. */
export const PLAYED = 2100;
/** The number of what you got, counted up while it appears. The full text stands next to it for screen readers. */
function Counted({ text, run }: { text: string; run: boolean }) {
  const place = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = place.current, value = Number(text.replace(/,/g, '')); if (!run || !el || !Number.isFinite(value)) return; const digits = text.split('.')[1]?.length ?? 0; let frame = 0; const start = performance.now() + 900;
    const tick = (now: number) => { const t = Math.min(1, Math.max(0, (now - start) / 700)), part = 1 - (1 - t) ** 4; el.textContent = t === 1 ? text : (value * part).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }); if (t < 1) frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick); return () => { cancelAnimationFrame(frame); el.textContent = text; };
  }, [text, run]);
  return <span ref={place} aria-hidden="true">{text}</span>;
}

/** Two coins meet, become one, and it makes room for the words. */
function play(el: HTMLElement): Animation[] {
  const meet = MEET * 1000, all = 1120, at = (ms: number) => ms / all, one = (name: string) => el.querySelector(name), moves: (Animation | undefined)[] = [
    one('.b-from')?.animate([{ transform: 'translateX(0)', opacity: 1, easing: 'cubic-bezier(.6,0,.95,.5)' }, { transform: `${MIDDLE} scale(.7)`, opacity: 1, offset: .98 }, { transform: `${MIDDLE} scale(.5)`, opacity: 0 }], { duration: meet, fill: 'both' }),
    one('.b-to')?.animate([{ transform: FAR, easing: 'cubic-bezier(.6,0,.95,.5)' }, { transform: `${MIDDLE} scale(.7)`, offset: at(meet), easing: 'cubic-bezier(.1,.8,.3,1)' }, { transform: `${MIDDLE} scale(1.5)`, offset: at(meet + 130), easing: 'ease-in-out' }, { transform: `${MIDDLE} scale(1.38)`, offset: at(meet + 330), easing: 'cubic-bezier(.65,0,.1,1)' }, { transform: 'translateX(0)' }], { duration: all }),
    one('.b-cold')?.animate([{ transform: 'translate(-17px,-13px) rotate(-34deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 360, delay: meet + 40, easing: 'cubic-bezier(.2,1.5,.4,1)', fill: 'backwards' }),
    one('.b-hot')?.animate([{ transform: 'translate(17px,13px) rotate(-34deg)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 360, delay: meet + 40, easing: 'cubic-bezier(.2,1.5,.4,1)', fill: 'backwards' }),
    one('.b-tick')?.animate([{ transform: 'scale(0)' }, { transform: 'none' }], { duration: 340, delay: all - 160, easing: 'cubic-bezier(.2,1.7,.4,1)', fill: 'backwards' }),
    one('.b-tick path')?.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 260, delay: all, easing: 'cubic-bezier(.5,0,.1,1)', fill: 'backwards' }),
    ...[...el.querySelectorAll('.b-said>*')].map((line, i) => line.animate([{ transform: 'translateY(14px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 460, delay: 900 + i * 75, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' })),
    el.animate([{ transform: 'none' }, { transform: 'scale(1.035)', offset: .25, easing: 'cubic-bezier(.3,0,.2,1)' }, { transform: 'none' }], { duration: 520, delay: meet, easing: 'cubic-bezier(.1,.8,.3,1)' }),
  ]; return moves.filter(m => m !== undefined);
}
const Ring = () => <><svg className="b-ring" viewBox="0 0 64 64"><g className="b-cold"><circle cx="32" cy="32" r="29" pathLength="360" strokeDasharray="164 196" transform="rotate(150 32 32)"/></g><g className="b-hot"><circle cx="32" cy="32" r="29" pathLength="360" strokeDasharray="164 196" transform="rotate(-30 32 32)"/></g></svg><svg className="b-tick" viewBox="0 0 22 22"><circle cx="11" cy="11" r="10"/><path d="m6.6 11.3 3 3 5.8-6.2" pathLength="1" strokeDasharray="1"/></svg></>;

export function SwapBox({ slides, trip, step, done, look }: { slides: Slide[]; trip: Trip | null; step: Step | null; done: Moment | null; look: string }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), light = useRef<BoxLight | null | undefined>(undefined), now = useRef(look), [turn, setTurn] = useState(0), still = useRef(false); now.current = look;
  const state = done ? 'done' : trip ? 'run' : 'idle', slide = slides[turn % slides.length]!, coins = done ?? trip, lamp = () => light.current === undefined ? light.current = calm() || !canvas.current ? null : boxLight(canvas.current, () => shadeOf(now.current), SIDE + COIN / 2) : light.current;
  useEffect(() => () => { light.current?.stop(); light.current = undefined; }, []);
  // Several messages take turns, but never under somebody's pointer or finger.
  useEffect(() => { if (state !== 'idle' || slides.length < 2 || calm()) return; const timer = setInterval(() => { if (!document.hidden && !still.current) setTurn(n => n + 1); }, STAY); return () => clearInterval(timer); }, [state, slides.length]);
  useEffect(() => { if (state === 'run') lamp()?.work(step ? POWER[step] : 0.6); else if (state === 'idle') light.current?.work(0); }, [state, step]);
  // On a phone the box can be below the edge of the screen when it matters most.
  useEffect(() => { if (state !== 'idle') box.current?.scrollIntoView({ block: 'nearest', behavior: calm() ? 'auto' : 'smooth' }); }, [state]);
  useLayoutEffect(() => {
    const el = box.current; if (!done || !el || calm() || typeof el.animate !== 'function') return;
    // One clock for everything: if the page is busy for a moment, coins and light wait together.
    const clock = canvas.current!.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 4000 }); lamp()?.meet(() => Number(clock.currentTime ?? 4000) / 1000);
    const moves = play(el); return () => { clock.cancel(); moves.forEach(m => m.cancel()); };
  }, [done?.id]);
  // The first time costs the graphics card a fifth of a second. That happens here, unseen, while the swap is still running.
  useEffect(() => { const el = box.current?.querySelector<HTMLElement>('.b-warm'); if (!el || calm() || typeof el.animate !== 'function') return; let moves: Animation[] = []; const timer = setTimeout(() => { moves = [...play(el), box.current!.animate([{ opacity: 1, transform: 'scale(1)' }, { opacity: 1, transform: 'scale(1.0001)' }], { duration: 1200 })]; }, 350); return () => { clearTimeout(timer); moves.forEach(m => m.cancel()); }; }, [state]);
  const hold = (on: boolean) => () => { still.current = on; }, words = <><SponsorLogo sponsor={slide.sponsor} size={COIN}/><span className="b-words"><b>{slide.title}</b><small>{slide.text}</small></span></>;
  return <div className="b-box" data-state={state} ref={box} onPointerEnter={hold(true)} onPointerLeave={hold(false)} onFocus={hold(true)} onBlur={hold(false)}>
    <canvas ref={canvas} aria-hidden="true"/>
    {!coins ? slide.go ? <button type="button" className="b-slide" key={slide.key} onClick={slide.go}>{words}<svg className="b-go" viewBox="0 0 12 12" aria-hidden="true"><path d="m4.5 2.5 3.5 3.5-3.5 3.5"/></svg></button> : <div className="b-slide" key={slide.key}>{words}</div>
      : <><span className="b-coin b-from" key="from" aria-hidden="true"><CoinIcon coin={coins.from} size={COIN} now/>{!done && <small>{coins.paid} {coins.from.symbol}</small>}</span>
        <span className="b-coin b-to" key="to" aria-hidden="true"><CoinIcon coin={coins.to} size={COIN} now/>{!done ? <small>{coins.got} {coins.to.symbol}</small> : <Ring/>}</span></>}
    {state === 'run' && coins && <div className="b-warm" aria-hidden="true"><span className="b-coin b-from"><CoinIcon coin={coins.from} size={COIN} now/></span><span className="b-coin b-to"><CoinIcon coin={coins.to} size={COIN} now/><Ring/></span><div className="b-said"><p><strong>0</strong><a>0</a></p><p className="b-got">0</p><p className="b-more">0</p></div></div>}
    {done && <div className="b-said" role="status"><p><strong>Swap confirmed</strong><a href={done.url} target="_blank" rel="noopener noreferrer" aria-label={`View on ${done.explorer}`}>{done.explorer} ↗</a></p>
      <p className="b-got" data-long={(done.got + done.to.symbol).length > 15}><span className="b-read">You got {done.about && 'about '}{done.got} {done.to.symbol}</span><i aria-hidden="true">{done.about ? '≈' : '+'}</i><Counted text={done.got} run={!calm()}/> <span aria-hidden="true">{done.to.symbol}</span></p>
      <p className="b-more">{done.by ? <><s>402 Payment Required</s> Paid by {done.by.name}{done.saved !== null && done.saved >= 0.01 && <>, you saved {cents(done.saved)}</>}</> : <>for {done.paid} {done.from.symbol}</>}</p></div>}
  </div>;
}
