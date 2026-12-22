import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AgentPanel } from '../src/AgentPanel';
import solana from '../src/SolanaApp.tsx?raw';
import headers from '../public/_headers?raw';
import guide from '../public/agent-setup.html?raw';

const draft = '{"version":1,"chainId":57057,"kind":"spot-swap","from":"TSYS","to":"tUSD","amount":"0.0001","slippageBps":50}';
const page = (props: object = {}) => renderToStaticMarkup(createElement(AgentPanel, { blocked: false, onReview: () => {}, ...props }));
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('agents page', () => {
  it('offers Claude and Codex, and marks the personal agent as coming soon', () => {
    const html = page(); expect(text(html)).toMatch(/Claude Phone, web and computer/); expect(text(html)).toMatch(/Codex Computer/); expect(text(html)).toMatch(/Personal agent Coming soon/);
    expect(html).toMatch(/<input[^>]*disabled=""[^>]*value="personal"/); expect(html).toContain('claude mcp add --transport http --scope user error402 https://beta.error402.io/mcp');
  });
  it('does not claim a connection before it has checked', () => { expect(text(page())).toContain('Checking the connector…'); expect(page()).not.toContain('data-on="true"'); });
  it('shows a prepared trade first and lets the person load it', () => {
    const html = page({ initialText: draft }); expect(html.indexOf('Your agent prepared a trade')).toBeGreaterThan(-1); expect(html.indexOf('Your agent prepared a trade')).toBeLessThan(html.indexOf('Tell your agent'));
    expect(text(html)).toContain('0.0001 TSYS → tUSD'); expect(html).toMatch(/<button class="g-action">Fill in the swap/);
  });
  it('keeps the trade locked while a wallet request is open, and explains a bad link', () => {
    expect(page({ initialText: draft, blocked: true })).toMatch(/<button class="g-action" disabled="">Fill in the swap/); expect(text(page({ initialText: draft, blocked: true }))).toContain('currently blocks review');
    expect(page({ initialError: 'This trade link is invalid.' })).toMatch(/role="alert">This trade link is invalid/); expect(page()).not.toContain('role="alert"');
  });
  it('gives the same steps on Solana', () => { expect(solana).toContain('<AgentConnect/>'); expect(solana).not.toContain('Compatibility setup still to be verified'); });
  it('the guide names both ways in and needs nothing the site forbids', () => { expect(guide).toContain('/mcp'); expect(guide).toContain('agent-config.mjs'); expect(guide).not.toContain('<script'); expect(headers).toContain("connect-src 'self'"); });
});
