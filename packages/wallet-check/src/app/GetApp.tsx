// The way to the download page of the 402 app. It is only there once the app can really be had.
import { APP_PAGE } from '../../../pair/src/release';
import { inApp } from '../in-app';
import { useLive } from '../live/switch';
import './app.css';
export const useAppReady = () => useLive().app && !inApp;
export const PhoneIcon = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="6.2" y="2.6" width="11.6" height="18.8" rx="3"/><path d="M12 7v6.6M9.2 11 12 13.8 14.8 11M10.6 17.9h2.8"/></svg>;
export const GetApp = () => useAppReady() ? <a className="g-connect d-get" href={APP_PAGE} aria-label="Get the 402 app"><PhoneIcon/><span>Get the app</span></a> : null;
