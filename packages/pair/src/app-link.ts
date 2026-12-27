// Gift links open in the 402 app when it is installed. Android asks our website whether that app may do so, and compares the key it was signed with.
import { readSharePath } from '../../gifts/src/gift.js';
import { APP_PAGE } from './release.js';
export const APP_ID = 'io.error402.wallet', LINKS_FILE = '/.well-known/assetlinks.json';
/** SHA-256 of the public certificate every release is signed with. It can be read from the app file, so it is no secret. */
const CERTIFICATE = '2349971adb20a79d5c3ffc3f14c3e5043caf948d020cb8aea26859c23b9d89e3';
export const appLinks = () => [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: APP_ID, sha256_cert_fingerprints: [CERTIFICATE.toUpperCase().match(/../g)!.join(':')] } }];
/** For a button: opens the gift in the app, or the download page when the app is not there. Some apps show links in a window of their own, where only this works. */
export const giftInApp = (id: string, origin: string): string => `intent://${origin.replace(/^https?:\/\//, '')}/gift/${id}#Intent;scheme=https;package=${APP_ID};S.browser_fallback_url=${encodeURIComponent(`${origin}${APP_PAGE}?gift=${id}`)};end`;
/** The gift somebody was about to open when they were sent to the download page. */
export const waitingGift = (search: string): string | null => { const id = new URLSearchParams(search).get('gift'); return id && readSharePath(`/gift/${id}`)?.gift === id ? id : null; };
