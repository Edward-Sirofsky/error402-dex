// The three looks of the site. Dark comes first and light is a choice. Ember (dark brown with amber light) has to be earned.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EmberSheet, Lock } from './Ember';
import { useSpent } from './spent';
export type Look = 'dark' | 'light' | 'ember';
export const LOOKS: Record<Look, string> = { dark: 'Dark', light: 'Light', ember: 'Ember' };
export const LOOK_KEY = 'error402-look';
export const readLook = (text: unknown): Look => text === 'light' || text === 'ember' ? text : 'dark';
/** What is really shown: a look that is not unlocked falls back to dark. */
export const shownLook = (look: Look, open: boolean): Look => look === 'ember' && !open ? 'dark' : look;
export function useLook(): [Look, (look: Look) => void] {
  const [wish, setWish] = useState<Look>(() => { try { return readLook(localStorage.getItem(LOOK_KEY)); } catch { return 'dark'; } }), { open } = useSpent(), look = shownLook(wish, open);
  useEffect(() => { try { localStorage.setItem(LOOK_KEY, wish); } catch {} }, [wish]);
  useEffect(() => { document.documentElement.dataset.look = look; }, [look]);
  // Another tab changed it, or the 402 app around this page.
  useEffect(() => { const other = (e: StorageEvent) => { if (e.key === LOOK_KEY && e.newValue) setWish(readLook(e.newValue)); }; window.addEventListener('storage', other); return () => window.removeEventListener('storage', other); }, []);
  return [look, setWish];
}
/** The class names a page needs for its look. Ember is a dark look with other colours. */
export const lookClass = (look: Look): string => look === 'light' ? ' daylight' : look === 'ember' ? ' ember' : '';
export function LookPicker({ look, onChange }: { look: Look; onChange: (look: Look) => void }) {
  const { open, fresh } = useSpent(), [app, setApp] = useState<Element | null>(null), box = useRef<HTMLDivElement>(null), list = (Object.keys(LOOKS) as Look[]).filter(l => l !== 'ember' || open), show = () => setApp(box.current!.closest('.g-app'));
  return <div className="g-looks" ref={box}><div role="radiogroup" aria-label="Look">{list.map(l => <button key={l} type="button" role="radio" aria-checked={look === l} aria-label={LOOKS[l]} title={LOOKS[l]} data-look={l} onClick={() => onChange(l)}
    onKeyDown={e => { const to = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!to) return; e.preventDefault(); const next = list[(list.indexOf(l) + to + list.length) % list.length]!; onChange(next); (e.currentTarget.parentElement?.querySelector(`[data-look=${next}]`) as HTMLElement | null)?.focus(); }} tabIndex={look === l ? 0 : -1}><i/></button>)}</div>
    {!open && <button type="button" className="u-ball" data-look="ember" aria-haspopup="dialog" aria-label="Ember, locked. See how to unlock it" title="Ember, locked" onClick={show}><i><Lock/></i></button>}
    {fresh && !app && <button type="button" className="u-news" aria-haspopup="dialog" onClick={show}>You unlocked Ember</button>}
    {app && createPortal(<EmberSheet using={look === 'ember'} onUse={() => onChange('ember')} onClose={() => setApp(null)}/>, app)}</div>;
}
