import React, { useId, useState } from 'react';
import { AgentConnect } from './AgentConnect';
import { AgentWallet } from './AgentWallet';
import type { Connection } from './wallet';

/** The two ways side by side, each with the one thing people need to know about it: whose money it is and who presses the button. */
const WAYS = [{ id: 'wallet', name: 'It does it by itself', about: 'Practice money, inside limits you set' }, { id: 'links', name: 'You approve every time', about: 'Real coins, from your own wallet' }] as const;
export function AgentHome({ connection, start = 'wallet' }: { connection?: Connection; start?: 'wallet' | 'links' }) {
  const [way, setWay] = useState(start), group = useId();
  return <><div className="g-agent-heading"><h2>Tell your agent what to do.</h2><p>Connect Claude or Codex once. Then type or say it: “Swap 10 AVAX to USDT.”</p></div>
    <div className="a-agents a-ways" role="radiogroup" aria-label="How your agent works">{WAYS.map(w => <label key={w.id}><input type="radio" name={`${group}-way`} value={w.id} checked={way === w.id} onChange={() => setWay(w.id)}/><span><strong>{w.name}</strong><small>{w.about}</small></span></label>)}</div>
    {way === 'links' ? <AgentConnect/> : <AgentWallet connection={connection}/>}</>;
}
