import { parseAgentIntent, parseAgentIntentText, type AgentIntent } from './agent-intent.js';

export const DEFAULT_REVIEW_SITE = 'https://beta.error402.io/';

// Review links carry only an unsigned intent, never a recipient or permission.
export function reviewSite(value = DEFAULT_REVIEW_SITE): string {
  const url = new URL(value);
  const production = url.origin === 'https://beta.error402.io';
  const local = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname);
  if ((!production && !local) || url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Review site must be the error402 beta or a loopback website root.');
  return url.href;
}
export function tradeReviewUrl(intent: AgentIntent, site = DEFAULT_REVIEW_SITE): string {
  return `${reviewSite(site)}#trade=${encodeURIComponent(JSON.stringify(parseAgentIntent(intent)))}`;
}
export function readAgentHandoff(hash: string): { text: string; error: string; open: boolean } {
  if (hash === '#agents') return { text: '', error: '', open: true };
  if (!hash.startsWith('#trade=')) return { text: '', error: '', open: false };
  try {
    if (hash.length > 4096) throw new Error('Trade link is too large.');
    const intent = parseAgentIntentText(decodeURIComponent(hash.slice(7)));
    return { text: JSON.stringify(intent, null, 2), error: '', open: true };
  } catch {
    return { text: '', error: 'This trade link is invalid. Ask your agent to prepare a new zkSYS testnet draft.', open: true };
  }
}
