import React, { useState } from 'react';
import { AgentConnect } from './AgentConnect';
import { AgentWallet } from './AgentWallet';
import type { Connection } from './wallet';

/** The agent wallet is what this page is about. Getting links to approve by hand is the quieter second way. */
export function AgentHome({ connection, start = 'wallet' }: { connection?: Connection; start?: 'wallet' | 'links' }) {
  const [links, setLinks] = useState(start === 'links');
  return <><div className="g-agent-heading">{links ? <><h2>Tell your agent. You approve.</h2><p>Ask for prices, trades and packs in your own words. It prepares everything and hands you a link; only you can approve.</p></>
      : <><h2>Tell your agent. It does it.</h2><p>Swap coins, open packs or move money to your savings, just by saying so. It never goes past your limits.</p></>}</div>
    {links ? <AgentConnect/> : <AgentWallet connection={connection}/>}
    <p className="w-other">{links ? 'Want it to act by itself, inside limits you set?' : 'Would you rather approve every step yourself?'}<button type="button" className="w-text" onClick={() => { setLinks(!links); }}>{links ? 'Use an agent wallet' : 'Get links instead'}</button></p></>;
}
