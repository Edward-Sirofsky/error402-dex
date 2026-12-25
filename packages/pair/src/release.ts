// Which version of the 402 app can be downloaded from the website. The download page reads it, and so does the app, to say when there is a newer one.
// The app never installs anything by itself: it only opens the download page. Android refuses an update that is not signed with the same key.
export const APP_PAGE = '/app', RELEASE_FILE = '/app/android.json';
export type Release = { version: string; build: number; file: string; bytes: number; sha256: string; /** Pieces it is stored in on the website. The phone always gets one file. */ parts: number };
/** Anything unexpected means that there is nothing to download, for example when the website answers with a normal page. */
export function readRelease(raw: unknown): Release | null {
  const r = raw as Partial<Release> | null;
  return r && typeof r.version === 'string' && /^\d{1,4}\.\d{1,4}\.\d{1,4}$/.test(r.version) && Number.isSafeInteger(r.build) && r.build! > 0 && r.file === `/app/402-${r.version}.apk` && Number.isSafeInteger(r.bytes) && r.bytes! > 1_000_000 && typeof r.sha256 === 'string' && /^[0-9a-f]{64}$/.test(r.sha256) && Number.isInteger(r.parts) && r.parts! >= 1 && r.parts! <= 20
    ? { version: r.version, build: r.build!, file: r.file, bytes: r.bytes!, sha256: r.sha256, parts: r.parts! } : null;
}
export const megabytes = (bytes: number) => `${Math.round(bytes / 1_000_000)} MB`;
