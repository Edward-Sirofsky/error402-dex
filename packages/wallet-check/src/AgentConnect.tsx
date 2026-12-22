import React, { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_REVIEW_SITE } from '../../dex/src/agent-handoff';

type Agent = 'claude' | 'codex';
const AGENTS = [{ id: 'claude', name: 'Claude', mark: '✳', about: 'Phone, web and computer' }, { id: 'codex', name: 'Codex', mark: '>_', about: 'Computer' }, { id: 'personal', name: 'Personal agent', mark: '{ }', about: 'Coming soon' }] as const;
const ASKS = [
  { say: 'What would I get for 0.0001 TSYS in tUSD on error402? Set the swap up for me.', gives: 'A fresh price and a link that fills in the swap' },
  { say: 'Which Pokémon packs on error402 cost $100 or less? Show me the odds.', gives: 'Prices, exact odds and the sell-back rate' },
  { say: 'Set up three $50 Pokémon packs on error402 and sell the commons.', gives: 'A link that fills in the Packs page' },
];
const isLocal = (host: string) => ['localhost', '127.0.0.1', '[::1]'].includes(host);

function Copy({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle'), timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setState('done'); } catch { setState('failed'); }
    clearTimeout(timer.current); timer.current = setTimeout(() => setState('idle'), 2200);
  };
  return <button type="button" className="a-copy" aria-label={`Copy ${label}`} onClick={() => void copy()}><span aria-live="polite">{state === 'done' ? 'Copied' : state === 'failed' ? 'Select it by hand' : 'Copy'}</span></button>;
}
const Code = ({ text, label }: { text: string; label: string }) => <div className="a-code"><code tabIndex={0} aria-label={label}>{text}</code><Copy text={text} label={label}/></div>;
const Step = ({ title, children }: { title: string; children?: ReactNode }) => <li><h4>{title}</h4>{children}</li>;

/** How to connect an agent. The same on every network, because the connection itself is. */
export function AgentConnect() {
  const [agent, setAgent] = useState<Agent>('claude'), [place, setPlace] = useState<'computer' | 'phone'>('computer'), [online, setOnline] = useState<boolean>(), group = useId();
  const site = typeof window === 'undefined' ? new URL(DEFAULT_REVIEW_SITE) : window.location, local = isLocal(site.hostname);
  const here = `${site.origin}/mcp`, everywhere = local ? `${DEFAULT_REVIEW_SITE}mcp` : here;
  useEffect(() => {
    const stop = new AbortController();
    fetch('/mcp/status', { signal: stop.signal }).then(r => r.json()).then((s: { online?: boolean }) => setOnline(s.online === true)).catch(() => { if (!stop.signal.aborted) setOnline(false); });
    return () => stop.abort();
  }, []);
  const phone = agent === 'claude' && place === 'phone';
  // A copy on somebody's own computer can never be reached by a phone, whatever its own connector says.
  const ready = phone && local ? false : online;
  return <>
    <div className="g-agent-heading"><h2>Tell your agent. You approve.</h2><p>Connect Claude or Codex once. Then ask it for prices, trades and packs in your own words. It prepares everything and hands you a link; only you can approve.</p></div>
    <div className="a-agents" role="radiogroup" aria-label="Your agent">{AGENTS.map(a => <label key={a.id} data-soon={a.id === 'personal' || undefined}>
      <input type="radio" name={`${group}-agent`} value={a.id} disabled={a.id === 'personal'} checked={agent === a.id} onChange={() => setAgent(a.id as Agent)}/>
      <span className="a-mark" aria-hidden="true">{a.mark}</span><span><strong>{a.name}</strong><small>{a.about}</small></span></label>)}</div>
    <div className="a-connect">
      <div className="a-steps">
        <div className="a-head"><h3>Connect {agent === 'claude' ? 'Claude' : 'Codex'}</h3>
          {agent === 'claude' && <div className="g-periods" role="group" aria-label="Where you use Claude">{([['computer', 'Computer'], ['phone', 'Phone and web']] as const).map(([id, name]) => <button key={id} type="button" aria-pressed={place === id} onClick={() => setPlace(id)}>{name}</button>)}</div>}</div>
        <p className="a-status" role="status" data-on={ready}>{ready === undefined ? 'Checking the connector…' : ready ? 'The connector is online at this address.'
          : phone && local ? 'Not possible yet. This copy of error402 only runs on your computer, and a phone needs the public site. The steps below work once this version is published.'
          : 'The connector is not online at this address yet, so the steps below will not work for now.'}</p>
        {phone ? <ol key="phone">
          <Step title="Add error402 to your Claude account"><p>On claude.ai or in the desktop app, open <b>Customize</b>, then <b>Connectors</b>. Choose <b>Add</b>, <b>Custom</b>, <b>Web</b>. Name it <b>error402</b> and paste this address:</p><Code text={everywhere} label="connector address"/></Step>
          <Step title="Open Claude on your phone"><p>Sign in with the same account. The connector is already there. Turn on error402 in a new chat.</p></Step>
          <Step title="Ask, then approve"><p>Open the link Claude gives you. To approve a trade on a phone, open it in your wallet app’s own browser.</p></Step>
        </ol> : agent === 'claude' ? <ol key="claude">
          <Step title="Paste this into a terminal"><Code text={`claude mcp add --transport http --scope user error402 ${here}`} label="Claude command"/></Step>
          <Step title="Start a new session"><p>In the terminal or in the Code tab of the desktop app. Type <b>/mcp</b> in the terminal to see that error402 is connected.</p></Step>
          <Step title="Ask, then approve"><p>Claude answers with a link. Open it, check it and press the button yourself.</p></Step>
        </ol> : <ol key="codex">
          <Step title="Paste this into a terminal"><Code text={`codex mcp add error402 --url ${here}`} label="Codex command"/><p>In the desktop app instead: <b>Settings</b>, <b>MCP servers</b>, <b>Add server</b>, <b>Streamable HTTP</b>, then paste the address from the command.</p></Step>
          <Step title="Restart Codex"><p>Start a new chat. error402 stays connected from now on.</p></Step>
          <Step title="Ask, then approve"><p>Codex answers with a link. Open it, check it and press the button yourself. For your phone, use Claude for now.</p></Step>
        </ol>}
      </div>
      <div className="a-asks"><h3>Then just ask</h3>
        <ul>{ASKS.map((a, i) => <li key={a.say}><q>{a.say}</q><small>{a.gives}</small><Copy text={a.say} label={`example ${i + 1}`}/></li>)}</ul>
        <dl><div><dt>It can</dt><dd>read prices, packs and odds, and fill in a trade or a pack for you</dd></div><div><dt>It cannot</dt><dd>see your wallet, spend anything or press the button</dd></div><div><dt>For now</dt><dd>trades use zkSYS test tokens, and packs are demo openings</dd></div></dl></div>
    </div>
  </>;
}
