// The agent tools over the web, so a phone or another computer can use them. It is a plain (Request) => Response handler
// with no accounts, cookies or stored state, and the same code runs in the local dev server and in a hosted function.
import { createMcpHandler, hostHeaderValidationResponse, originValidationResponse } from '@modelcontextprotocol/server';
import { DEFAULT_REVIEW_SITE, reviewSite } from '../../dex/src/agent-handoff.js';
import { createAgentServer } from './agent.js';
import type { LiveNow } from './avalanche-tools.js';
import type { PacksData } from './pack-tools.js';
import type { AgentWallet } from '../../agent-wallet/src/service.js';

export const ENDPOINT = '/mcp';
const LOCAL = ['localhost', '127.0.0.1'];
/** Agent apps that name their own site as the Origin. Most send none, and any other site is refused. */
const CLIENTS = ['claude.ai', 'claude.com', 'chatgpt.com'];

/** `hosts`: the names this copy of the site answers to. Any other Host header is refused, which stops DNS rebinding.
 *  `agent`: finds the agent wallet behind a personal address, /mcp/<key>. Without it only the public tools exist. */
export function createAgentEndpoint({ hosts = LOCAL, packs, agent, live, get }: { hosts?: string[]; packs?: PacksData; /** How KyberSwap is asked, so that our server can use its partner key. */ get?: typeof fetch; /** What is switched on and our fee, read again for every call. */ live?: LiveNow; agent?: (key: string) => Promise<AgentWallet | null> } = {}) {
  const handlers = new Map<string, ReturnType<typeof createMcpHandler>>();
  const handlerFor = (site: string) => { let h = handlers.get(site); if (!h) handlers.set(site, h = createMcpHandler(() => createAgentServer({ site, packs, live, get }), { maxRequestBodySize: 64_000 })); return h; };
  const siteOf = (url: URL) => { try { return reviewSite(`${url.origin}/`); } catch { return DEFAULT_REVIEW_SITE; } };
  /** Returns null for addresses that are not part of this service. */
  return async function handle(request: Request): Promise<Response | null> {
    const url = new URL(request.url);
    const key = url.pathname.startsWith(`${ENDPOINT}/e402_`) ? url.pathname.slice(ENDPOINT.length + 1) : '';
    if (url.pathname !== ENDPOINT && url.pathname !== `${ENDPOINT}/status` && !key) return null;
    const refused = hostHeaderValidationResponse(request, hosts) ?? originValidationResponse(request, [...hosts, ...CLIENTS]);
    if (refused) return refused;
    if (key) {
      const wallet = await agent?.(key); // looked up on every request, so a disconnected agent stops at once
      if (!wallet) return Response.json({ error: 'This connection does not exist or was disconnected. Make a new one on the Agents page.' }, { status: 404, headers: { 'cache-control': 'no-store' } });
      return createMcpHandler(() => createAgentServer({ site: siteOf(url), packs, wallet, live, get }), { maxRequestBodySize: 64_000 }).fetch(request);
    }
    if (url.pathname !== ENDPOINT) return Response.json({ online: true }, { headers: { 'cache-control': 'no-store' } });
    return handlerFor(siteOf(url)).fetch(request);
  };
}
