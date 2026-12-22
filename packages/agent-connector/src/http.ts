// The agent tools over the web, so a phone or another computer can use them. It is a plain (Request) => Response handler
// with no accounts, cookies or stored state, and the same code runs in the local dev server and in a hosted function.
import { createMcpHandler, hostHeaderValidationResponse, originValidationResponse } from '@modelcontextprotocol/server';
import { DEFAULT_REVIEW_SITE, reviewSite } from '../../dex/src/agent-handoff.js';
import { createAgentServer } from './agent.js';
import type { PacksData } from './pack-tools.js';

export const ENDPOINT = '/mcp';
const LOCAL = ['localhost', '127.0.0.1'];
/** Agent apps that name their own site as the Origin. Most send none, and any other site is refused. */
const CLIENTS = ['claude.ai', 'claude.com', 'chatgpt.com'];

/** `hosts`: the names this copy of the site answers to. Any other Host header is refused, which stops DNS rebinding. */
export function createAgentEndpoint({ hosts = LOCAL, packs }: { hosts?: string[]; packs?: PacksData } = {}) {
  const handlers = new Map<string, ReturnType<typeof createMcpHandler>>();
  const handlerFor = (site: string) => { let h = handlers.get(site); if (!h) handlers.set(site, h = createMcpHandler(() => createAgentServer({ site, packs }), { maxRequestBodySize: 64_000 })); return h; };
  const siteOf = (url: URL) => { try { return reviewSite(`${url.origin}/`); } catch { return DEFAULT_REVIEW_SITE; } };
  /** Returns null for addresses that are not part of this service. */
  return async function handle(request: Request): Promise<Response | null> {
    const url = new URL(request.url);
    if (url.pathname !== ENDPOINT && url.pathname !== `${ENDPOINT}/status`) return null;
    const refused = hostHeaderValidationResponse(request, hosts) ?? originValidationResponse(request, [...hosts, ...CLIENTS]);
    if (refused) return refused;
    if (url.pathname !== ENDPOINT) return Response.json({ online: true }, { headers: { 'cache-control': 'no-store' } });
    return handlerFor(siteOf(url)).fetch(request);
  };
}
