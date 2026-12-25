// Sends the 402 app to a phone. Cloudflare Pages stores files of up to 25 MiB and the app is larger, so it is kept in parts
// (see apps/wallet/scripts/to-website.mjs) and sent as one file. If a part is missing the download breaks off, because half an app must never look like a whole one.
import { readRelease, RELEASE_FILE } from '../../pair/src/release.js';
type Assets = { fetch: (request: Request) => Promise<Response> };
const FILE = /^\/app\/402-\d+\.\d+\.\d+\.apk$/, GONE = () => new Response('Not found', { status: 404 });
export async function appFile(request: Request, assets: Assets, later: (work: Promise<unknown>) => void): Promise<Response | null> {
  const url = new URL(request.url); if (!FILE.test(url.pathname)) return null;
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { allow: 'GET, HEAD' } });
  const get = (path: string) => assets.fetch(new Request(url.origin + path)), release = await get(RELEASE_FILE).then(r => r.ok ? r.json() : null).then(readRelease).catch(() => null);
  if (!release || release.file !== url.pathname) return GONE();
  const part = async (n: number) => { const r = await get(release.parts === 1 ? release.file : `${release.file}.${n}`); return r.ok && r.body && !/text\/html/.test(r.headers.get('content-type') ?? '') ? r.body : null; };
  const headers = { 'content-type': 'application/vnd.android.package-archive', 'content-disposition': `attachment; filename="${release.file.slice(5)}"`, 'content-length': String(release.bytes), etag: `"${release.sha256}"`, 'cache-control': 'public, max-age=3600', 'x-content-type-options': 'nosniff', 'strict-transport-security': 'max-age=15552000' };
  if (request.method === 'HEAD') return new Response(null, { headers });
  const first = await part(1); if (!first) return GONE();
  // On Cloudflare this stream knows its length, so the phone can show how far it is, and it fails when bytes are missing.
  const Fixed = (globalThis as { FixedLengthStream?: new (bytes: number) => TransformStream<Uint8Array, Uint8Array> }).FixedLengthStream, { readable, writable } = Fixed ? new Fixed(release.bytes) : new TransformStream<Uint8Array, Uint8Array>();
  later((async () => {
    try { for (let n = 1; n <= release.parts; n++) { const body = n === 1 ? first : await part(n); if (!body) throw new Error('A part of the app is missing.'); await body.pipeTo(writable, { preventClose: true, preventAbort: true }); } await writable.close(); }
    catch (error) { await writable.abort(error).catch(() => {}); }
  })());
  return new Response(readable, { headers });
}
