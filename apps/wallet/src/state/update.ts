// Says when there is a newer version of the app. There is no store that updates it, so without this nobody would hear about a fix.
// The app only opens the download page in the phone's browser. It never downloads or installs anything by itself.
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import { APP_PAGE, readRelease, RELEASE_FILE, type Release } from '../../../../packages/pair/src/release';
import { SITE } from '../net/site';
import { store } from './store';
const mine = Constants.expoConfig?.android?.versionCode ?? 1, EVERY = 6 * 3_600_000; let asked = 0;
export const update = store<{ newer: Release | null }>({ newer: null });
export async function lookForUpdate(now = Date.now()): Promise<void> {
  if (Platform.OS !== 'android' || now - asked < EVERY) return; asked = now;
  try { const r = await fetch(SITE + RELEASE_FILE, { cache: 'no-store', signal: AbortSignal.timeout(8000) }), found = r.ok ? readRelease(await r.json()) : null; update.set({ newer: found && found.build > mine ? found : null }); } catch { asked = now - EVERY + 600_000; }
}
export const openDownload = () => void Linking.openURL(SITE + APP_PAGE);
