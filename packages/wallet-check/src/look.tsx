// The three looks of the site. Dark comes first; light and ember (dark brown with amber light) are choices.
import { useEffect, useState } from 'react';
export type Look = 'dark' | 'light' | 'ember';
export const LOOKS: Record<Look, string> = { dark: 'Dark', light: 'Light', ember: 'Ember' };
export const LOOK_KEY = 'error402-look';
export const readLook = (text: unknown): Look => text === 'light' || text === 'ember' ? text : 'dark';
export function useLook(): [Look, (look: Look) => void] {
  const [look, setLook] = useState<Look>(() => { try { return readLook(localStorage.getItem(LOOK_KEY)); } catch { return 'dark'; } });
  useEffect(() => { try { localStorage.setItem(LOOK_KEY, look); } catch {} document.documentElement.dataset.look = look; }, [look]);
  return [look, setLook];
}
/** The class names a page needs for its look. Ember is a dark look with other colours. */
export const lookClass = (look: Look): string => look === 'light' ? ' daylight' : look === 'ember' ? ' ember' : '';
export function LookPicker({ look, onChange }: { look: Look; onChange: (look: Look) => void }) {
  return <div className="g-looks" role="radiogroup" aria-label="Look">{(Object.keys(LOOKS) as Look[]).map(l => <button key={l} type="button" role="radio" aria-checked={look === l} aria-label={LOOKS[l]} title={LOOKS[l]} data-look={l} onClick={() => onChange(l)}
    onKeyDown={e => { const list = Object.keys(LOOKS) as Look[], to = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!to) return; e.preventDefault(); const next = list[(list.indexOf(l) + to + list.length) % list.length]!; onChange(next); (e.currentTarget.parentElement?.querySelector(`[data-look=${next}]`) as HTMLElement | null)?.focus(); }} tabIndex={look === l ? 0 : -1}><i/></button>)}</div>;
}
