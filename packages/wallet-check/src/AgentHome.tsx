import React, { useState } from 'react';
import { AgentConnect } from './AgentConnect';
import { AgentWallet } from './AgentWallet';
import type { Connection } from './wallet';

const WAYS = { wallet: { tab: 'It acts for you', title: 'Tell your agent. It gets it done.', text: 'Give it a small budget. It can buy packs, sell cards and send money to your own wallets while you are out, and it can never go past your limits.' },
  links: { tab: 'You press the button', title: 'Tell your agent. You approve.', text: 'Ask for prices, trades and packs in your own words. It prepares everything and hands you a link; only you can approve.' } } as const;

/** The two ways to use an agent here. The same on every network. */
export function AgentHome({ connection, start = 'wallet' }: { connection?: Connection; start?: keyof typeof WAYS }) {
  const [way, setWay] = useState<keyof typeof WAYS>(start);
  return <><div className="g-agent-heading"><h2>{WAYS[way].title}</h2><p>{WAYS[way].text}</p></div>
    <div className="g-periods w-ways" role="group" aria-label="How your agent works">{(Object.keys(WAYS) as (keyof typeof WAYS)[]).map(id => <button key={id} type="button" aria-pressed={way === id} onClick={() => setWay(id)}>{WAYS[id].tab}</button>)}</div>
    {way === 'wallet' ? <AgentWallet connection={connection}/> : <AgentConnect/>}</>;
}
