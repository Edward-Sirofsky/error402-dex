// The parts every page is made of.
import { useEffect, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { groups } from '../../../wallet/src/net/address';
import { INFO, type Net } from '../../../wallet/src/net/networks';
import { Icon, NetIcon, type IconName } from './icons';

export const openLink = (url: string): void => { void chrome.tabs.create({ url }); };
export const inTab = (): boolean => document.documentElement.dataset.in === 'tab';
/** `at`: what to open there. */
export const toTab = (at = ''): void => { void chrome.tabs.create({ url: `index.html?in=tab${at && `#${at}`}` }); if (document.documentElement.dataset.in === 'popup') window.close(); };
export const copy = (text: string): Promise<boolean> => navigator.clipboard.writeText(text).then(() => true, () => false);

export const Round = ({ icon, label, onClick, children }: { icon?: IconName; label: string; onClick: () => void; children?: ReactNode }) => <button type="button" className="x-round" aria-label={label} title={label} onClick={onClick}>{icon ? <Icon name={icon} size={19}/> : null}{children}</button>;
const Tick = () => <svg className="x-tick" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 10 17.5 19.5 7"/></svg>;
/** `done`: the button itself says that it worked. */
export const Main = ({ title, onClick, disabled, busy, done, icon, type = 'button' }: { title: string; onClick?: () => void; disabled?: boolean; busy?: boolean; done?: string; icon?: IconName; type?: 'button' | 'submit' }) => <button type={type} className="x-main" data-done={!!done} disabled={disabled && !done} aria-busy={busy} onClick={busy ? undefined : onClick}>{busy ? <span className="x-spin"/> : done ? <Tick/> : icon ? <Icon name={icon} size={20}/> : null}<span aria-live="polite">{done ?? title}</span></button>;
export const Btn = ({ title, onClick, disabled, icon, down }: { title: string; onClick: () => void; disabled?: boolean; icon?: IconName; down?: boolean }) => <button type="button" className={`x-btn${down ? ' down' : ''}`} disabled={disabled} onClick={onClick}>{icon && <Icon name={icon} size={19}/>}{title}</button>;
export const Chip = ({ title, on, onClick, icon, lead, disabled }: { title: string; on?: boolean; onClick: () => void; icon?: IconName; lead?: ReactNode; disabled?: boolean }) => <button type="button" className="x-chip" disabled={disabled} {...(on === undefined ? {} : { 'aria-pressed': on })} onClick={onClick}>{lead}{icon && <Icon name={icon} size={16} weight={2}/>}{title}</button>;
export const Row = ({ lead, icon, title, sub, end, endSub, tone, subTone, onClick, right, low }: { lead?: ReactNode; icon?: IconName; title: string; sub?: string | undefined; end?: ReactNode; endSub?: string | undefined; tone?: string; subTone?: string; onClick?: (() => void) | undefined; right?: ReactNode; low?: boolean }) => {
  const inside = <>{lead ?? (icon && <span className={`lead ${tone ?? ''}`}><Icon name={icon} size={19}/></span>)}<span className="t"><strong className={tone}>{title}</strong>{sub && <small>{sub}</small>}</span>{end !== undefined && <span className="e num"><strong>{end}</strong>{endSub && <small className={subTone}>{endSub}</small>}</span>}{right}{onClick && end === undefined && !right && <span className="muted"><Icon name="next" size={16}/></span>}</>;
  return onClick ? <button type="button" className={`x-row${low ? ' low' : ''}`} onClick={onClick}>{inside}</button> : <div className={`x-row x-still${low ? ' low' : ''}`}>{inside}</div>;
};
export const List = ({ children }: { children: ReactNode }) => <div className="x-pane x-list">{children}</div>;
export const Group = ({ children }: { children: ReactNode }) => <p className="x-group">{children}</p>;
export const Fact = ({ name, children, tone }: { name: string; children: ReactNode; tone?: string }) => <div className="x-fact"><span>{name}</span><span className={`num ${tone ?? ''}`}>{children}</span></div>;
export const NetFact = ({ net }: { net: Net }) => <Fact name="Network"><NetIcon net={net}/>{INFO[net].name}</Fact>;
export const Note = ({ tone, icon, children }: { tone?: 'down' | 'warn'; icon?: IconName; children: ReactNode }) => <div className={`x-note ${tone ?? ''}`} role={tone === 'down' ? 'alert' : undefined}><Icon name={icon ?? (tone ? 'warn' : 'info')} size={19}/><div>{children}</div></div>;
export const Field = ({ value, onChange, right, long, label, ...more }: { value: string; onChange: (text: string) => void; right?: ReactNode; long?: boolean; label: string } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'>) => <div className="x-well x-field">{long ? <textarea rows={1} value={value} aria-label={label} placeholder={more.placeholder} maxLength={more.maxLength} autoFocus={more.autoFocus} spellCheck={false} autoComplete="off" onChange={e => onChange(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') e.preventDefault(); }}/> : <input type="text" spellCheck={false} autoComplete="off" aria-label={label} {...more} value={value} onChange={e => onChange(e.target.value)}/>}{right}</div>;
export const Toggle = ({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) => <button type="button" className="x-toggle" role="switch" aria-checked={on} aria-label={label} onClick={onClick}/>;
export const Check = ({ on, title, onClick }: { on: boolean; title: string; onClick: () => void }) => <button type="button" role="checkbox" aria-checked={on} className="x-tip" onClick={onClick}><span className="x-box" data-on={on}>{on && <Icon name="check" size={16} weight={2.8}/>}</span><span className="medium">{title}</span></button>;
/** A whole address in groups of four, with both ends in bold because people compare those first. */
export const Address = ({ address }: { address: string }) => <p className="x-address num" aria-label={address}>{groups(address).map((g, i, all) => i < 2 || i >= all.length - 2 ? <b key={i}>{g}</b> : <span key={i}>{g}</span>)}</p>;
/** The web's own code for it, crossed out: it has been paid. */
export const Paid = ({ by = 'Paid' }: { by?: string }) => <p className="x-paid x-rise"><span className="x-struck">402 Payment Required</span><span className="up"><Icon name="check" size={17} weight={2.2}/></span><b className="up">{by}</b></p>;

let pen: CanvasRenderingContext2D | null = null;
/** A letter size at which a number still fits into its place. */
export function fit(text: string, size: number, room: number): number { pen ??= document.createElement('canvas').getContext('2d'); if (!pen) return size; pen.font = '700 100px Anybody402, Inter402, sans-serif'; const wide = pen.measureText(text || '0').width * 1.13; return Math.max(13, Math.min(size, room / wide * 100)); }
/** Fonts arrive a moment after the page, and change how wide a number is. */
export function useFonts(): boolean { const [ready, set] = useState(document.fonts.status === 'loaded'); useEffect(() => { let on = true; void document.fonts.ready.then(() => { if (on) set(true); }); return () => { on = false; }; }, []); return ready; }
export const Big = ({ text, size = 30, room = 340, className = '' }: { text: string; size?: number; room?: number; className?: string }) => { useFonts(); return <strong className={`wide num ${className}`} style={{ fontSize: fit(text, size, room), whiteSpace: 'nowrap' }}>{text}</strong>; };
/** Lets through what can become an amount. */
export const asAmount = (text: string, decimals: number, before: string): string => { const t = text.replace(',', '.').replace(/[^\d.]/g, ''), [whole = '', ...rest] = t.split('.'); if (rest.length > 1 || t.length > 26 || (rest[0]?.length ?? 0) > decimals) return before; return `${whole.replace(/^0+(?=\d)/, '') || (rest.length ? '0' : '')}${rest.length ? `.${rest[0]}` : ''}`; };

/**
 * One page: a title, a list that scrolls under it, and the buttons at the bottom. The wheel is turned here and not by the
 * browser, so that the drawn glass and the text on it always move in the same picture.
 */
export function Page({ title, onBack, right, children, foot, center, nav, head }: { title?: string; onBack?: (() => void) | undefined; right?: ReactNode; children: ReactNode; foot?: ReactNode; center?: boolean; nav?: boolean; head?: ReactNode }) {
  const page = useRef<HTMLElement>(null), box = useRef<HTMLDivElement>(null), goal = useRef<number | null>(null), back = useRef(onBack); back.current = onBack;
  useEffect(() => { const keys = (e: KeyboardEvent) => { if (e.key !== 'Escape' || !back.current || page.current?.closest('[data-under=true]')) return; e.preventDefault(); e.stopPropagation(); back.current(); }; addEventListener('keydown', keys); return () => removeEventListener('keydown', keys); }, []);
  useLayoutEffect(() => {
    const el = box.current!, calm = matchMedia('(prefers-reduced-motion: reduce)').matches; let handle = 0, last = 0; const mark = () => { const on = String(el.scrollTop > 3); if (page.current && page.current.dataset.scrolled !== on) page.current.dataset.scrolled = on; };
    const step = (t: number) => { const to = goal.current; if (to === null) return; const dt = Math.min(.05, (t - last) / 1000); last = t; const left = to - el.scrollTop; if (Math.abs(left) < .6) { el.scrollTop = to; goal.current = null; handle = 0; return; } el.scrollTop += Math.abs(left) < 1 ? left : left * (1 - Math.exp(-dt * 20)); handle = requestAnimationFrame(step); };
    const wheel = (e: WheelEvent) => { if (e.ctrlKey || !e.deltaY || (e.target as Element).closest('textarea')) return; const most = el.scrollHeight - el.clientHeight; if (most <= 0) return; e.preventDefault(); const by = e.deltaY * (e.deltaMode === 1 ? 18 : e.deltaMode === 2 ? el.clientHeight : 1); goal.current = Math.max(0, Math.min(most, (goal.current ?? el.scrollTop) + by)); if (calm) { el.scrollTop = goal.current; goal.current = null; } else if (!handle) { last = performance.now() - 16; handle = requestAnimationFrame(step); } }, press = () => { goal.current = null; };
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('scroll', mark, { passive: true }); el.addEventListener('pointerdown', press, { passive: true }); el.addEventListener('keydown', press); return () => { cancelAnimationFrame(handle); el.removeEventListener('wheel', wheel); el.removeEventListener('scroll', mark); el.removeEventListener('pointerdown', press); el.removeEventListener('keydown', press); };
  }, []);
  const top = !!(head || title || onBack);
  return <section className="x-page" ref={page} data-nav={!!nav} aria-label={title}>{top && <header className="x-head">{head ?? <>{onBack && <Round icon="back" label="Back" onClick={onBack}/>}<h1>{title}</h1>{right}</>}</header>}
    <div className="x-scroll" ref={box} data-top={top} data-nav={!!nav} data-center={!!center}>{children}</div>{foot && <footer className="x-foot">{foot}</footer>}</section>;
}
/** How a payment or swap ended when it did not simply work. */
export const Outcome = ({ title, big, text, onClose, link, again }: { title: string; big?: string; text?: string | undefined; onClose: () => void; link?: (() => void) | undefined; again?: (() => void) | undefined }) => <Page title={title} onBack={onClose} center foot={<>{again && <Main title="Look at it again" onClick={again}/>}{link && <Btn title="See it on the network" icon="out" onClick={link}/>}{!again && <Main title="Done" onClick={onClose}/>}</>}><div className="x-hero" role="status"><span className="warn"><Icon name="warn" size={54} weight={1.3}/></span>{big && <Big text={big}/>}{text && <p className="quiet" style={{ maxWidth: 310 }}>{text}</p>}</div></Page>;
