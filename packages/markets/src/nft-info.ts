// Many NFTs on Ethereum keep their name and picture address on their maker's own website. The wallet does not call strangers'
// websites, because that would show them who owns what. It asks here, and gets back four cleaned fields and nothing else.
// The list of what a Solana wallet has is passed on here too, for browsers that may not read that server's answers.
import { isSolanaAddress } from './base58.js';
import { SOLANA_FAST } from './sol-rpc.js';
export const NFT_API = '/api/nft';
/** The two questions about a Solana wallet: everything it has, and where it keeps one NFT. */
export const assetsOf = (owner: string) => ({ jsonrpc: '2.0', id: 1, method: 'getAssetsByOwner', params: { ownerAddress: owner, page: 1, limit: 200, sortBy: { sortBy: 'recent_action', sortDirection: 'desc' }, options: { showCollectionMetadata: true } } });
export const placesOf = (owner: string, mint: string) => ({ jsonrpc: '2.0', id: 1, method: 'getTokenAccountsByOwner', params: [owner, { mint }, { encoding: 'jsonParsed' }] });
const MOST = 300_000, text = (v: unknown, most: number): string | undefined => typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, most) : undefined;
/** Only ordinary public websites: no addresses made of numbers, no other ports, no names and passwords, and never ourselves. */
export function place(raw: string | null): URL | null {
  if (!raw || raw.length > 1500) return null; let url: URL; try { url = new URL(raw); } catch { return null; }
  const host = url.hostname.toLowerCase(); if (url.protocol !== 'https:' || url.port || url.username || url.password || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(host) || /(?:^|\.)(?:localhost|local|internal|intranet|lan|home|corp|test|example|invalid|onion|arpa)$/.test(host) || /(?:^|\.)(?:error402\.io|error402-testnet\.pages\.dev)$/.test(host)) return null; return url;
}
async function read(response: Response): Promise<string | null> {
  if (Number(response.headers.get('content-length') ?? 0) > MOST || !response.body) return null; const r = response.body.getReader(), parts: Uint8Array[] = []; let size = 0;
  for (;;) { const { done, value } = await r.read(); if (done) break; size += value.length; if (size > MOST) { await r.cancel().catch(() => {}); return null; } parts.push(value); }
  const all = new Uint8Array(size); let at = 0; for (const p of parts) { all.set(p, at); at += p.length; } return new TextDecoder().decode(all);
}
export function createNftInfo({ get = (...a) => fetch(...a), lists = () => SOLANA_FAST }: { get?: typeof fetch; /** Which server knows all NFTs of a Solana wallet. */ lists?: () => string } = {}) {
  const answer = (body: unknown, status: number, keep: number) => Response.json(body, { status, headers: { 'cache-control': keep ? `public, max-age=${keep}` : 'no-store', 'x-content-type-options': 'nosniff' } });
  return async (request: Request): Promise<Response | null> => {
    const here = new URL(request.url); if (here.pathname !== NFT_API) return null; if (request.method !== 'GET') return answer({ error: 'Only GET.' }, 405, 0);
    const owner = here.searchParams.get('owner'), mint = here.searchParams.get('mint');
    if (owner !== null) {
      if (!isSolanaAddress(owner) || mint !== null && !isSolanaAddress(mint)) return answer({ error: 'Not a Solana address.' }, 400, 0);
      try { const r = await get(lists(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(mint ? placesOf(owner, mint) : assetsOf(owner)), signal: AbortSignal.timeout(12_000) }); if (!r.ok || !r.body) throw new Error(String(r.status)); return new Response(r.body, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } }); }
      catch { return answer({ error: 'The list did not load.' }, 502, 0); }
    }
    let url = place(here.searchParams.get('u')); if (!url) return answer({ error: 'Not an address this can read.' }, 400, 0);
    try {
      for (let hop = 0; hop < 3; hop++) {
        const r = await get(url.href, { headers: { accept: 'application/json' }, redirect: 'manual', signal: AbortSignal.timeout(6000) });
        if (r.status >= 300 && r.status < 400) { const next = place(new URL(r.headers.get('location') ?? '', url).href); if (!next) break; url = next; continue; }
        if (!r.ok) break; const body = await read(r), v = body ? JSON.parse(body) as Record<string, unknown> | null : null; if (!v || typeof v !== 'object' || Array.isArray(v)) break;
        const traits = (Array.isArray(v.attributes) ? v.attributes : []).slice(0, 40).map((t: { trait_type?: unknown; value?: unknown } | null) => ({ trait_type: text(t?.trait_type, 80), value: text(t?.value, 200) })).filter(t => t.trait_type && t.value), image = text(v.image ?? v.image_url, 1500);
        return answer({ name: text(v.name, 200), description: text(v.description, 2000), ...(image ? { image } : {}), attributes: traits }, 200, 86_400);
      }
    } catch { /* No answer, or not JSON. */ } return answer({}, 200, 3600);
  };
}
