// The way to the download page of the 402 app. It is only there once the app can really be had.
import { APP_PAGE } from '../../../pair/src/release';
import { giftInApp } from '../../../pair/src/app-link';
import { inApp } from '../in-app';
import { useLive } from '../live/switch';
import './app.css';
export const useAppReady = () => useLive().app && !inApp;
/** On an Android phone, a gift can go into the app instead of this browser. */
export const android = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
export const GiftInApp = ({ id, children }: { id: string; children: string }) => useAppReady() && android ? <a className="g-secondary" href={giftInApp(id, location.origin)}>{children}</a> : null;
export const PhoneIcon = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6.2" y="2.6" width="11.6" height="18.8" rx="3"/><path d="M12 7v6.6M9.2 11 12 13.8 14.8 11M10.6 17.9h2.8"/></svg>;
export const GetApp = () => useAppReady() ? <a className="g-connect d-get" href={APP_PAGE} aria-label="Get the 402 app"><PhoneIcon/><span>Get the app</span></a> : null;
