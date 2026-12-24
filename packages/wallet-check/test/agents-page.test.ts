import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AgentHome } from '../src/AgentHome';
import { AgentPanel } from '../src/AgentPanel';
import solana from '../src/SolanaApp.tsx?raw';
import headers from '../public/_headers?raw';
import guide from '../public/agent-setup.html?raw';

const draft = '{"version":1,"chainId":57057,"kind":"spot-swap","from":"TSYS","to":"tUSD","amount":"0.0001","slippageBps":50}';
const page = (props: object = {}) => renderToStaticMarkup(createElement(AgentPanel, { blocked: false, onReview: () => {}, ...props }));
const steps = () => renderToStaticMarkup(createElement(AgentHome, { start: 'links' }));
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('agents page', () => {
  it('offers Claude and Codex, and marks the personal agent as coming soon', () => {
    const html = steps(); expect(text(html)).toMatch(/Claude Phone, web and computer/); expect(text(html)).toMatch(/Codex Computer/); expect(text(html)).toMatch(/Personal agent Coming soon/);
    expect(html).toMatch(/<input[^>]*disabled=""[^>]*value="personal"/); expect(html).toContain('claude mcp add --transport http --scope user error402 https://beta.error402.io/mcp');
  });
  it('does not claim a connection before it has checked', () => { expect(text(steps())).toContain('Checking the connector…'); expect(steps()).not.toContain('data-on="true"'); });
  it('shows both ways side by side, with whose money each one uses', () => {
    const html = page(); expect(text(html)).toMatch(/It does it by itself Practice money, inside limits you set/); expect(text(html)).toMatch(/You approve every time Real coins, from your own wallet/); expect(html).toMatch(/<input[^>]*checked=""[^>]*value="wallet"/); expect(text(steps())).toContain('Swap 1 AVAX to USDC on error402');
  });
  it('starts with the agent wallet and says that its money is not real', () => {
    const html = page(); expect(text(html)).toContain('Practice money'); expect(text(html)).toContain('Not real. Nothing here can cost you anything.'); expect(text(html)).toContain('No wallet needed.'); expect(html).not.toContain('Use 0x');
    const own = text(page({ connection: { address: '0x233440C6155E0aD350Ebcf33013BC9b52aD37793', name: 'MetaMask', provider: {} } })); expect(own).toContain('Use 0x2334…7793 to approve'); expect(own).toContain('only signs a message');
  });
  it('shows a prepared trade first and lets the person load it', () => {
    const html = page({ initialText: draft }); expect(html.indexOf('Your agent prepared a trade')).toBeGreaterThan(-1); expect(html.indexOf('Your agent prepared a trade')).toBeLessThan(html.indexOf('Tell your agent'));
    expect(text(html)).toContain('0.0001 TSYS → tUSD'); expect(html).toMatch(/<button class="g-action">Fill in the swap/);
  });
  it('keeps the trade locked while a wallet request is open, and explains a bad link', () => {
    expect(page({ initialText: draft, blocked: true })).toMatch(/<button class="g-action" disabled="">Fill in the swap/); expect(text(page({ initialText: draft, blocked: true }))).toContain('currently blocks review');
    expect(page({ initialError: 'This trade link is invalid.' })).toMatch(/role="alert">This trade link is invalid/); expect(page()).not.toContain('role="alert"');
  });
  it('gives the same steps on Solana', () => { expect(solana).toContain('<AgentHome/>'); expect(solana).not.toContain('Compatibility setup still to be verified'); });
  it('the guide names both ways in and needs nothing the site forbids', () => { expect(guide).toContain('/mcp'); expect(guide).toContain('agent-config.mjs'); expect(guide).not.toContain('<script'); expect(headers).toContain("connect-src 'self'"); });
});
