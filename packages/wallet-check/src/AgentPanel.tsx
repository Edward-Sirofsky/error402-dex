import React, { useState } from 'react';
import { parseAgentIntentText, type AgentIntent } from '../../dex/src/agent-intent';
import { AgentHome } from './AgentHome';
import type { Connection } from './wallet';

export function AgentPanel({ connection, blocked, onReview, initialText = '', initialError = '' }: { connection?: Connection; blocked: boolean; onReview: (intent: AgentIntent) => void; initialText?: string; initialError?: string }) {
  const [text, setText] = useState(initialText);
  const [error, setError] = useState(initialError);
  let intent: AgentIntent | undefined;
  try { if (text.trim()) intent = parseAgentIntentText(text); } catch { /* Explain errors when the user asks to review. */ }
  function review() {
    try { if (blocked) throw new Error('Resolve the current wallet request first.'); onReview(parseAgentIntentText(text)); setError(''); }
    catch (failure) { setError((failure as Error).message); }
  }
  const problem = error || (blocked && text.trim() ? 'A wallet request or unavailable storage currently blocks review.' : '');
  const load = <button className="g-action" disabled={blocked || !text.trim()} onClick={review}>Fill in the swap</button>;
  return <section className="g-section g-agent-section">
    {intent && <div className="a-draft"><div><h3>Your agent prepared a trade</h3><p><strong>{intent.amount} {intent.from} → {intent.to}</strong></p><p>zkSYS testnet · Test tokens only · 0.50% slippage. You see a fresh price before you approve anything.</p></div>{load}</div>}
    {problem && <p className="a-problem" role="alert">{problem}</p>}
    <AgentHome connection={connection} start={initialText || initialError ? 'links' : 'wallet'}/>
    <div className="a-more">
      <details><summary>Paste a trade draft by hand</summary><label htmlFor="agent-intent">Trade draft (JSON)</label><textarea id="agent-intent" rows={4} maxLength={2048} value={text} disabled={blocked} spellCheck={false} onChange={event => { setText(event.target.value); setError(''); }} placeholder={'{"version":1,"chainId":57057,"kind":"spot-swap","from":"TSYS","to":"tUSD","amount":"0.0001","slippageBps":50}'}/>{!intent && load}</details>
      <p><a href="/agent-setup.html" target="_blank" rel="noreferrer">Full guide and running it yourself ↗</a></p>
    </div>
  </section>;
}
