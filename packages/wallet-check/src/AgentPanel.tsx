import React, { useState } from 'react';
import { parseAgentIntentText, type AgentIntent } from '../../dex/src/agent-intent';

export function AgentPanel({ blocked, onReview, initialText = '', initialError = '' }: { blocked: boolean; onReview: (intent: AgentIntent) => void; initialText?: string; initialError?: string }) {
  const [text, setText] = useState(initialText);
  const [error, setError] = useState(initialError);
  let intent: AgentIntent | undefined;
  try { if (text.trim()) intent = parseAgentIntentText(text); } catch { /* Explain errors when the user asks to review. */ }
  function review() {
    try { if (blocked) throw new Error('Resolve the current wallet request first.'); onReview(parseAgentIntentText(text)); setError(''); }
    catch (failure) { setError((failure as Error).message); }
  }
  return <section className="g-section g-agent-section">
    <div className="g-agent-heading"><p className="g-kicker">Agents · zkSYS testnet</p><h2>Your agent prepares. You approve.</h2><p>Keep using Claude Code or Codex on your desktop. Connect error402 once, then ask your agent to explore markets and prepare a testnet trade.</p></div>
    <div className="g-agent-options">{[['Claude Code','✳','Desktop Code tab + terminal.','claude'],['Codex','>_','Desktop app + terminal.','codex'],['Personal agent','{ }','Any compatible local MCP client.','other']].map(([name,mark,description,anchor]) => <div className="g-agent-option" key={name}><div className="g-agent-bubble" aria-hidden="true"><span className={`g-agent-glyph${name==='Codex'?' g-agent-terminal':name==='Personal agent'?' g-agent-personal':''}`}>{mark}</span></div><h3>{name}</h3><p>{description}</p><a className="g-agent-connect" href={`/agent-setup.html#${anchor}`} target="_blank" rel="noreferrer">Set up connection ↗</a></div>)}</div>
    <div className="g-agent-foot"><span className="g-agent-dot"/>Connection settings stay in your agent app. This website cannot see whether that app is connected.</div>
    <div className="g-agent-review"><div><h3>{intent?'Trade ready to review':'Ask your agent'}</h3>{intent?<><p><strong>{intent.amount} {intent.from} → {intent.to}</strong></p><p>zkSYS testnet · Test assets only · 0.50% slippage</p><p>This is an unsigned draft. Open the swap form to get a fresh price.</p></>:<><p>“Look at error402’s testnet markets, quote 0.0001 TSYS to tUSD, and give me a trade review link.”</p><p>Open the link in your agent’s reply. The draft appears here automatically, with no JSON to copy.</p></>}<details><summary>Advanced: import or inspect draft JSON</summary><label htmlFor="agent-intent">Trade-intent JSON</label><textarea id="agent-intent" rows={5} maxLength={2048} value={text} disabled={blocked} spellCheck={false} onChange={event => { setText(event.target.value); setError(''); }} placeholder={'{"version":1,"chainId":57057,"kind":"spot-swap","from":"TSYS","to":"tUSD","amount":"0.0001","slippageBps":50}'}/></details></div>
      <div className="g-agent-review-summary"><h3>What happens next</h3>{intent && <p><strong>{intent.amount} {intent.from} → {intent.to}</strong></p>}<p>Loading this draft fills the swap form. error402 gets a new quote; you review the minimum received and confirm in your wallet.</p><p>Token approvals default to the exact trade amount. No transaction is sent by importing a draft.</p><button className="g-secondary" disabled={blocked || !text.trim()} onClick={review}>Load trade for review</button><p className="g-fine" role="status">{error || (blocked ? 'A wallet request or unavailable storage currently blocks review.' : 'Test assets only · 0.50% slippage · Supported assets: TSYS, ZKSYS, tUSD')}</p></div>
    </div>
    <details className="g-agent-setup"><summary>How the saved connection works</summary><p>Install the connector once and save it in your app’s MCP settings. The app starts the connector when needed in new sessions. Closing a chat does not delete the registration.</p><p>Apps, your PC and the testnet still need to be available. Reopen or reconnect the client after an interruption. This is not an always-running trading bot.</p><p>No wallet keys or automatic execution. <a href="/agent-setup.html" target="_blank" rel="noreferrer">Connection guide ↗</a></p></details>
  </section>;
}
