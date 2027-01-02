// What people see when they press Connect: the 402 wallet in this browser, then the one on their phone, then everybody else's.
import type { CSSProperties } from 'react';
import { NEAR_ICON, NEAR_NAME, NEAR_STORE } from './near';
import { PHONE_NAME } from './phone';
import './choices.css';

/** The wallets' own logos. They belong to their makers, see THIRD_PARTY_NOTICES.md. */
const LOGOS: Record<string, string> = { metamask: '/wallets/metamask.svg', phantom: '/wallets/phantom.svg', solflare: '/wallets/solflare.svg', backpack: '/wallets/backpack.svg', rabby: '/wallets/rabby.svg', jupiter: '/wallets/jupiter.png', core: '/wallets/core.png', pali: '/wallets/pali.png' };
export const logoOf = (name: string): string | null => { const key = name.toLowerCase().split(/[^a-z0-9]/)[0]!; return Object.hasOwn(LOGOS, key) ? LOGOS[key]! : null; };
/** `onClick` for a wallet that is here, `url` for one that is not. */
export type Other = { name: string; icon?: string | null; note: string; ready?: boolean; onClick?: () => void; url?: string };
export function WalletChoices({ here, asking, busy, onHere, onPhone, others, label = 'Other wallets' }: { /** Null where a browser has no extensions, as on a phone. */ here: boolean | null; /** The question is open in the wallet's own window. */ asking?: boolean; busy?: boolean; onHere: () => void; onPhone?: (() => void) | undefined; others: Other[]; label?: string }) {
  const own = <><img src={NEAR_ICON} alt="" width="52" height="52"/><span><strong>{NEAR_NAME}</strong><small>{asking ? 'Confirm in 402…' : here ? 'Ready to connect' : NEAR_STORE ? 'Get it from the Chrome Web Store' : 'Coming soon to the Chrome Web Store'}</small></span></>;
  return <div className="c-all">
    {here !== null && (here ? <button type="button" className="c-own" data-main="true" disabled={busy} onClick={onHere}>{own}<b aria-hidden="true">{asking ? '…' : 'Connect'}</b></button> : NEAR_STORE ? <a className="c-own" href={NEAR_STORE} target="_blank" rel="noopener noreferrer">{own}<b aria-hidden="true">Get it</b></a> : <div className="c-own" data-soon="true">{own}</div>)}
    {onPhone && <button type="button" className="c-own" data-main={here === null} disabled={busy} onClick={onPhone}><img src={NEAR_ICON} alt="" width="52" height="52"/><span><strong>{PHONE_NAME}</strong><small>{here === null ? 'Connect with the 402 app' : 'Scan a code with the 402 app'}</small></span><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" d="M4 9V5.5A1.5 1.5 0 0 1 5.5 4H9M15 4h3.500A1.5 1.5 0 0 1 20 5.500V9M20 15v3.500a1.500 1.500 0 0 1-1.500 1.500H15M9 20H5.500A1.500 1.500 0 0 1 4 18.500V15M8.500 8.500h2.500v2.500H8.500zM13.500 8.500h2v2M8.500 13.500h2v2M13.500 13.500h2v2"/></svg></button>}
    {others.length > 0 && <><p className="c-label">{label}</p><ul className="c-tiles" style={{ '--n': Math.min(5, others.length) } as CSSProperties}>{others.map(w => { const icon = w.icon ?? logoOf(w.name), face = <><i aria-hidden="true">{icon ? <img src={icon} alt="" width="48" height="48"/> : w.name[0]}</i><strong>{w.name}</strong><small data-ready={!!w.ready}>{w.note}</small></>; return <li key={w.name}>{w.url ? <a href={w.url} {...(/^https:\/\/[^/]*(app\.link|\/ul\/)/.test(w.url) ? {} : { target: '_blank', rel: 'noopener noreferrer' })}>{face}</a> : <button type="button" disabled={busy} onClick={w.onClick}>{face}</button>}</li>; })}</ul></>}
  </div>;
}
