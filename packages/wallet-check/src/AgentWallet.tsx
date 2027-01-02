import React, { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { DEFAULT_REVIEW_SITE } from '../../dex/src/agent-handoff';
import { looksSecret, readAddress, shortAddress } from '../../agent-wallet/src/address';
import { DAY_STOPS, MAX_AGENTS, MAX_SAVED, PACK_STOPS, TRADE_STOPS, usd, type Activity, type Change, type OpenAsk, type WalletView } from '../../agent-wallet/src/types';
import { coinAmount } from '../../agent-wallet/src/coins';
import { Code, Copy, isLocal } from './AgentConnect';
import { AgentDemo } from './AgentDemo';
import { change, keepOwner, loadOwner, openWallet, readWallet, WalletError, type Owner, type Result } from './owner';
import cold from './logo/cold.webp'; import hot from './logo/hot.webp';
import { Ink } from './Brand';
import { WRITTEN_402 } from './mark';
import { heatColour, TIER_HEAT, TIER_NAME } from './packs/heat';
import type { Connection } from './wallet';
import './agent-wallet.css';

const heat = (value: number) => ({ '--heat': heatColour(value) }) as CSSProperties;
const picture = (id: string) => `/api/packs/image/${id}`;
const money = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
function ago(at: number, now: number) { const s = Math.max(0, Math.round((now - at) / 1000)); return s < 45 ? 'Just now' : s < 3600 ? `${Math.max(1, Math.round(s / 60))} min ago` : s < 86_400 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86_400)} d ago`; }

/** The dark metal card from the packs, warmer the more of today's budget is gone. */
function Metal({ balance, used, label, children }: { balance: number; used: number; label: string; children?: React.ReactNode }) {
  const warm = 0.22 + used * 0.78; // the inner colours follow the same scale, so blue never mixes straight into gold
  return <div className="w-metal" style={{ ...heat(warm), '--mid': heatColour(warm * 0.66), '--low': heatColour(warm * 0.36), '--warm': warm } as CSSProperties}><div className="w-metal-top"><strong>Agent wallet</strong><span>Practice money, USDC</span></div>
    <p className="w-balance"><small>{label}</small>{money(balance)}</p>{children}</div>;
}

function Start({ connection, onOpen, problem, busy }: { connection?: Connection; onOpen: (own: boolean) => void; problem: string; busy: boolean }) {
  return <div className="w-start">
    <div className="w-pitch">
      <h3>Three steps to start</h3>
      <ol><li><strong>Open a practice wallet</strong>You get $10,000 and a few coins to play with. Not real. Nothing here can cost you anything.</li><li><strong>Connect Claude or Codex</strong>Copy one line. We show you where to paste it.</li><li><strong>Say what you want</strong>In your own words, typed or spoken.</li></ol>
      <div className="w-buttons"><button type="button" className="g-action" disabled={busy} onClick={() => onOpen(false)}>{busy ? 'Opening…' : 'Open my practice wallet'}</button>
        {connection && <button type="button" className="g-secondary" disabled={busy} onClick={() => onOpen(true)}>Use {shortAddress(connection.address)} to approve</button>}</div>
      {problem && <p className="w-problem" role="alert">{problem}</p>}
      <p className="w-fine">{connection ? 'Your wallet only signs a message. It cannot move anything.' : 'No wallet needed. To approve changes with MetaMask or Pali instead, connect it at the top first.'}</p>
      <dl><div><dt>You decide</dt><dd>the biggest pack, the biggest trade and the most per day</dd></div><div><dt>It can send</dt><dd>only to wallets you saved by name, never to an address somebody gives it</dd></div></dl>
    </div>
    <AgentDemo/>
  </div>;
}

function Slider({ name, stops, value, onChange, hint }: { name: string; stops: readonly number[]; value: number; onChange: (value: number) => void; hint: string }) {
  const id = useId(), at = stops.indexOf(value);
  return <div className="w-slider"><label htmlFor={id}>{name}<strong>{usd(value * 100)}</strong></label>
    <input id={id} type="range" min={0} max={stops.length - 1} step={1} value={at} aria-valuetext={usd(value * 100)} style={{ '--at': at / (stops.length - 1), '--tone': heatColour(0.25 + 0.75 * at / (stops.length - 1)) } as CSSProperties} onChange={e => onChange(stops[Number(e.target.value)]!)}/><small>{hint}</small></div>;
}

function CoinsPanel({ wallet }: { wallet: WalletView }) {
  if (!wallet.coins.length) return null;
  return <section className="w-panel w-coins" aria-labelledby="w-coins"><h3 id="w-coins">Coins</h3>
    <ul>{wallet.coins.map(c => <li key={c.coin}><strong>{c.coin}</strong><span>{coinAmount(c.coin, c.units).replace(` ${c.coin}`, '')}</span><b>{c.worth === null ? '…' : money(c.worth)}</b></li>)}</ul></section>;
}

type Act = (key: string, wanted: Change) => Promise<Result | null>;
const Code402 = () => <svg className="w-402" viewBox={`${WRITTEN_402.left - 2.5} ${WRITTEN_402.top - 2.5} ${WRITTEN_402.width + 5} ${WRITTEN_402.height + 5}`} role="img" aria-label="402"><Ink id="w-402-ink"/><path fill="url(#w-402-ink)" d={WRITTEN_402.letters}/>{([['hot', hot], ['cold', cold]] as const).map(([half, src]) => <image key={half} className={`w-402-${half}`} href={src} x="142" y="-2.73" width="28.4" height="28.4"/>)}</svg>;
const RAISED = [['perPack', 'per pack'], ['perTrade', 'per swap'], ['perDay', 'a day on packs']] as const;
/** 402 is the web's own code for "payment required". Here it stops an agent at a limit until its owner has answered. */
function Gate({ ask, wallet, now, act, busy, onDone }: { ask: OpenAsk; wallet: WalletView; now: number; act: Act; busy: string; onDone: (ask: OpenAsk, yes: boolean) => void }) {
  const left = Math.max(0, Math.ceil((ask.until - now) / 1000)), more = ask.raise ? RAISED.filter(([name]) => ask.raise![name] !== wallet.limits[name]) : [];
  const say = async (key: string, wanted: Change) => { if (await act(key, wanted)) onDone(ask, wanted.do === 'approve'); };
  return <section className="w-gate" aria-label={`${ask.by} needs your yes`}><Code402/>
    <div className="w-gate-what"><p><b>{ask.by}</b> needs your yes</p><h3>{ask.text}</h3><p>{ask.why}. Nothing has happened yet.</p></div>
    <div className="w-gate-do"><button type="button" data-yes="true" disabled={!!busy} onClick={() => void say(`yes ${ask.id}`, { do: 'approve', id: ask.id, text: ask.text })}>{busy === `yes ${ask.id}` ? 'One moment…' : 'Allow once'}</button>
      {ask.raise && more.length > 0 && <button type="button" disabled={!!busy} onClick={() => void say(`more ${ask.id}`, { do: 'approve', id: ask.id, text: ask.text, limits: ask.raise! })}>{busy === `more ${ask.id}` ? 'One moment…' : more.length === 1 ? `Raise limit to ${usd(ask.raise[more[0]![0]] * 100)}` : 'Raise my limits'}</button>}
      <button type="button" disabled={!!busy} onClick={() => void say(`no ${ask.id}`, { do: 'decline', id: ask.id })}>Decline</button></div>
    <p className="w-gate-foot"><span>{ask.raise && more.length > 1 ? `Raising means ${more.map(([name, what]) => `${usd(ask.raise![name] * 100)} ${what}`).join(' and ')} from now on.` : ''}</span><span>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} left to answer</span></p></section>;
}
function LimitsPanel({ wallet, act, busy }: { wallet: WalletView; act: Act; busy: string }) {
  const [draft, setDraft] = useState(wallet.limits), { perPack, perTrade, perDay } = wallet.limits;
  useEffect(() => setDraft({ perPack, perTrade, perDay }), [perPack, perTrade, perDay]);
  const changed = draft.perPack !== perPack || draft.perTrade !== perTrade || draft.perDay !== perDay, raised = draft.perPack > perPack || draft.perTrade > perTrade || draft.perDay > perDay;
  return <section className="w-panel w-limits" aria-labelledby="w-limits"><h3 id="w-limits">Limits</h3>
    <Slider name="Biggest pack" stops={PACK_STOPS} value={draft.perPack} onChange={v => setDraft(d => ({ ...d, perPack: v, perDay: Math.max(d.perDay, v) }))} hint="A pack that costs more needs your yes."/>
    <Slider name="Biggest trade" stops={TRADE_STOPS} value={draft.perTrade} onChange={v => setDraft(d => ({ ...d, perTrade: v }))} hint="A bigger swap needs your yes."/>
    <Slider name="Most on packs per day" stops={DAY_STOPS} value={draft.perDay} onChange={v => setDraft(d => ({ ...d, perDay: v, perPack: Math.min(d.perPack, PACK_STOPS.filter(p => p <= v).at(-1)!) }))} hint="All your agents together, over 24 hours."/>
    <div className="w-buttons" data-show={changed}><button type="button" className="g-action" disabled={!changed || !!busy} onClick={() => void act('limits', { do: 'limits', ...draft })}>{busy === 'limits' ? 'Saving…' : raised ? 'Approve higher limits' : 'Save lower limits'}</button><button type="button" className="g-secondary" disabled={!changed || !!busy} onClick={() => setDraft(wallet.limits)}>Undo</button></div></section>;
}

function SavedPanel({ wallet, now, act, busy }: { wallet: WalletView; now: number; act: Act; busy: string }) {
  const [adding, setAdding] = useState(false), [name, setName] = useState('Savings'), [address, setAddress] = useState(''), [problem, setProblem] = useState(''), first = useRef<HTMLInputElement>(null);
  const open = adding || !wallet.saved.length, found = readAddress(address);
  async function save(event: FormEvent) {
    event.preventDefault(); setProblem('');
    // Checked here first, so that a secret pasted by mistake never leaves the page.
    if (looksSecret(address)) { setAddress(''); setProblem('That looked like a private key or seed phrase, so it was cleared and not sent anywhere. Paste the public address.'); return; }
    if (!found) { setProblem('That is not a complete Solana or 0x address. Copy it again from your wallet.'); return; }
    if (await act('save', { do: 'save-wallet', name: name.trim().replace(/\s+/g, ' '), address: found.address })) { setAdding(false); setName(''); setAddress(''); }
  }
  return <section className="w-panel" aria-labelledby="w-saved"><div className="w-head"><h3 id="w-saved">Saved wallets</h3>{!open && wallet.saved.length < MAX_SAVED && <button type="button" className="w-text" onClick={() => { setAdding(true); setTimeout(() => first.current?.focus()); }}>Add wallet</button>}</div>
    <p className="w-fine">The only places your agent can send to. It knows them by name.</p>
    {wallet.saved.length > 0 && <ul className="w-list">{wallet.saved.map(s => { const left = Math.ceil((s.readyAt - now) / 1000); return <li key={s.id}><span className="w-dot" data-on={left <= 0} aria-hidden="true"/><span><strong>{s.name}</strong><small>{shortAddress(s.address)} · {left > 0 ? `Ready in ${left} s` : s.received ? `Received ${money(s.received)}` : 'Ready'}</small></span><button type="button" className="w-text" aria-label={`Remove ${s.name}`} disabled={!!busy} onClick={() => void act('remove', { do: 'remove-wallet', id: s.id })}>Remove</button></li>; })}</ul>}
    {open && <form className="w-form" onSubmit={e => void save(e)}>
      <label>Name<input ref={first} value={name} maxLength={24} autoComplete="off" placeholder="Savings" onChange={e => setName(e.target.value)}/></label>
      <label>Public address<input value={address} maxLength={400} autoComplete="off" spellCheck={false} placeholder="Solana or 0x address" onChange={e => { setAddress(e.target.value); setProblem(''); }}/></label>
      <div className="w-buttons"><button className="g-action" disabled={!!busy || !name.trim() || !address.trim()}>{busy === 'save' ? 'Saving…' : 'Approve and save'}</button>{wallet.saved.length > 0 && <button type="button" className="g-secondary" onClick={() => { setAdding(false); setProblem(''); }}>Cancel</button>}</div>
      <p className="w-fine">A new wallet waits 1 minute before it can be used. With real money that would be a day.</p>{problem && <p className="w-problem" role="alert">{problem}</p>}</form>}
  </section>;
}

function AgentsPanel({ wallet, now, act, busy }: { wallet: WalletView; now: number; act: Act; busy: string }) {
  const [made, setMade] = useState<{ id: string; name: string; key: string }>(), [phone, setPhone] = useState(false);
  const site = typeof window === 'undefined' ? new URL(DEFAULT_REVIEW_SITE) : window.location, local = isLocal(site.hostname);
  const connect = async (name: string) => { const done = await act(`connect ${name}`, { do: 'connect', name }); if (done?.connection) { setPhone(name === 'Claude' && matchMedia('(pointer: coarse)').matches); setMade({ id: done.wallet.agents.at(-1)!.id, name, key: `${site.origin}/mcp/${done.connection}` }); } };
  // The first action proves that it is connected, so the instructions can go.
  const used = !!made && wallet.agents.some(a => a.id === made.id && a.used); useEffect(() => { if (used) setMade(undefined); }, [used]);
  return <section className="w-panel" aria-labelledby="w-agents"><h3 id="w-agents">Connected agents</h3>
    {wallet.agents.length > 0 && <ul className="w-list">{wallet.agents.map(a => <li key={a.id}><span className="w-dot" data-on={!wallet.paused} aria-hidden="true"/><span><strong>{a.name}</strong><small>{a.used ? `Used ${ago(a.used, now).toLowerCase()}` : 'Not used yet'}</small></span><button type="button" className="w-text" aria-label={`Disconnect ${a.name}`} disabled={!!busy} onClick={() => { setMade(undefined); void act('disconnect', { do: 'disconnect', id: a.id }); }}>Disconnect</button></li>)}</ul>}
    {made ? <div className="w-made"><div className="w-head"><strong>Finish connecting {made.name}</strong>{made.name === 'Claude' && <div className="g-periods" role="group" aria-label="Where you use Claude">{([[false, 'Computer'], [true, 'Phone']] as const).map(([value, name]) => <button key={name} type="button" aria-pressed={phone === value} onClick={() => setPhone(value)}>{name}</button>)}</div>}</div>
      {phone && local ? <p>Your phone cannot reach this copy, because it only runs on this computer. Use the public site for your phone.</p>
        : <><p>{phone ? <>On claude.ai open <b>Customize</b>, <b>Connectors</b>, <b>Add</b>, <b>Custom</b>, <b>Web</b>, and paste this address. Then open Claude on your phone.</> : <>Paste this into a terminal, then start a new {made.name} chat.</>}</p>
          <Code label={phone ? 'personal address' : `${made.name} command`} text={phone ? made.key : made.name === 'Codex' ? `codex mcp add error402-wallet --url ${made.key}` : `claude mcp add --transport http --scope user error402-wallet ${made.key}`}/></>}
      <p className="w-fine">You see this once. Whoever has it can use this practice wallet inside your limits, so keep it to yourself. The same connection can also set up real swaps, as a link you approve.</p><button type="button" className="w-text" onClick={() => setMade(undefined)}>Done</button></div>
      : wallet.agents.length < MAX_AGENTS && <div className="w-buttons">{['Claude', 'Codex'].map(name => <button key={name} type="button" className={wallet.agents.length ? 'g-secondary' : 'g-action'} disabled={!!busy} onClick={() => void connect(name)}>{busy === `connect ${name}` ? 'Connecting…' : `Connect ${name}`}</button>)}</div>}
  </section>;
}

const SAYS = ['Swap 10 AVAX to USDT on error402', 'Buy me a $50 Pokémon pack on error402', 'Sell it and send 80% to Savings'];
function Feed({ wallet, now }: { wallet: WalletView; now: number }) {
  const last = useRef(wallet.activity[0]?.id ?? 0), worth = wallet.cards.reduce((sum, c) => sum + c.offer, 0);
  const row = (a: Activity) => <li key={a.id} data-kind={a.kind} data-new={a.id > last.current || undefined}><span className="w-by"><strong>{a.by}</strong><small>{ago(a.at, now)}</small></span>
    <span className="w-what"><span>{a.kind === 'refused' ? `Refused. ${a.text}` : a.text}</span>{a.cards && <span className="w-cards">{a.cards.map((c, i) => <span key={i} style={heat(TIER_HEAT[c.tier])}><img src={picture(c.front)} alt="" loading="lazy"/><span><b>{money(c.value)}</b><small>{TIER_NAME[c.tier]} · {c.name}</small></span></span>)}</span>}</span>
    {a.amount !== undefined && <strong className="w-amount" data-in={a.amount > 0}>{a.amount > 0 ? '+' : '−'}{money(Math.abs(a.amount))}</strong>}</li>;
  return <section className="w-panel w-feed" aria-labelledby="w-feed"><div className="w-head"><h3 id="w-feed">What your agent did</h3>{wallet.cards.length > 0 && <span className="w-fine">{wallet.cards.length} {wallet.cards.length === 1 ? 'card' : 'cards'} held, {money(worth)} if sold back</span>}</div>
    {wallet.activity.length ? <ul aria-live="polite" aria-relevant="additions">{wallet.activity.slice(0, 20).map(row)}</ul> : null}
    {!wallet.activity.some(a => a.by !== 'You') && <><p className="w-fine">{wallet.agents.length ? 'Your agent is connected. Say one of these to it:' : 'Nothing yet. Once an agent is connected, say one of these to it:'}</p>
      <ul className="w-try">{SAYS.map((say, i) => <li key={say}><q>{say}</q><Copy text={say} label={`sentence ${i + 1}`}/></li>)}</ul></>}</section>;
}

export function AgentWallet({ connection }: { connection?: Connection }) {
  const [owner, setOwner] = useState<Owner | null>(() => typeof window === 'undefined' ? null : loadOwner()), [wallet, setWallet] = useState<WalletView>(), [problem, setProblem] = useState(''), [busy, setBusy] = useState(''), [asking, setAsking] = useState(false), [tick, setTick] = useState(0), [answered, setAnswered] = useState<{ ask: OpenAsk; yes: boolean } | null>(null), skew = useRef(0), turn = useRef(0);
  const show = useCallback((next: WalletView) => { skew.current = next.now - Date.now(); setWallet(next); }, []);
  const leave = useCallback(() => { keepOwner(null); setOwner(null); setWallet(undefined); setAsking(false); }, []);
  const failed = useCallback((error: unknown) => { const code = error instanceof WalletError ? error.code : 0; if (code === 401 || code === 404) leave(); setProblem((error as Error).message); }, [leave]);
  // The page follows along while an agent works. An answer that is older than a change made here is dropped.
  useEffect(() => {
    if (!owner) return; const stop = new AbortController(); let timer: ReturnType<typeof setTimeout>;
    const next = async () => { const mine = turn.current; if (document.visibilityState === 'visible') try { const got = await readWallet(owner.session, stop.signal); if (!stop.signal.aborted && mine === turn.current) { show(got.wallet); setProblem(old => old.startsWith('The site did not answer') ? '' : old); } } catch (error) { if (!stop.signal.aborted) failed(error); } if (!stop.signal.aborted) timer = setTimeout(() => void next(), 3000); };
    void next(); return () => { stop.abort(); clearTimeout(timer); };
  }, [owner, show, failed]);
  useEffect(() => { const timer = setInterval(() => setTick(t => t + 1), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => { if (!answered) return; const timer = setTimeout(() => setAnswered(null), 7000); return () => clearTimeout(timer); }, [answered]);
  const act: Act = async (key, wanted) => {
    if (!owner || !wallet || busy) return null; setBusy(key); setProblem(''); turn.current++;
    try { const done = await change(owner, connection, wanted, wallet.limits); if (done.deleted) leave(); else show(done.wallet); return done; } catch (error) { failed(error); return null; } finally { turn.current++; setBusy(''); }
  };
  const open = async (own: boolean) => { setBusy('open'); setProblem(''); try { const made = await openWallet(own ? connection : undefined); show(made.wallet); setOwner(made.owner); } catch (error) { failed(error); } finally { setBusy(''); } };
  if (!owner) return <Start connection={connection} onOpen={own => void open(own)} problem={problem} busy={busy === 'open'}/>;
  if (!wallet) return <p className="w-loading" role="status">{problem || 'Opening your agent wallet…'}</p>;
  void tick; const now = Date.now() + skew.current, day = wallet.limits.perDay * 100, used = Math.min(1, wallet.spentToday / day);
  return <div className="w-wallet">
    {problem && <p className="w-problem" role="alert">{problem}</p>}
    {answered && <section className="w-gate" data-answer={answered.yes ? 'yes' : 'no'} role="status"><Code402/><div className="w-gate-what"><p>{answered.yes ? 'You said yes' : 'You said no'}</p><h3>{answered.ask.text}</h3><p>{answered.yes ? `Done. ${answered.ask.by} gets the result.` : `Nothing happened. ${answered.ask.by} is told to stop.`}</p></div></section>}
    {wallet.asks.filter(a => a.until > now).map(a => <Gate key={a.id} ask={a} wallet={wallet} now={now} act={act} busy={busy} onDone={(ask, yes) => setAnswered({ ask, yes })}/>)}
    <div className="w-side"><Metal balance={wallet.balance} used={used} label="Balance"><div className="w-meter"><span style={{ width: `${Math.max(wallet.spentToday ? 2 : 0, used * 100)}%` }}/></div><p className="w-metal-foot">{usd(wallet.spentToday)} of {usd(day)} used in the last 24 hours</p></Metal>
      <label className="w-switch"><span><strong>{wallet.paused ? 'Agents are paused' : 'Agents can spend'}</strong><small>{wallet.paused ? 'They can look, but not swap, buy, sell or send.' : 'Switch off to stop all of them at once.'}</small></span><input type="checkbox" role="switch" aria-label="Agents can spend" checked={!wallet.paused} disabled={!!busy} onChange={() => void act('pause', { do: wallet.paused ? 'resume' : 'pause' })}/></label>
      <LimitsPanel wallet={wallet} act={act} busy={busy}/></div>
    <div className="w-main"><AgentsPanel wallet={wallet} now={now} act={act} busy={busy}/><CoinsPanel wallet={wallet}/><SavedPanel wallet={wallet} now={now} act={act} busy={busy}/></div>
    <Feed wallet={wallet} now={now}/>
    <div className="w-end"><span>{owner.key ? 'This browser approves changes. With real money, your own wallet will.' : `${shortAddress(owner.address)} approves changes.`}</span>
      {asking ? <span className="w-ask">Delete this practice wallet and its history?<button type="button" className="w-text" disabled={!!busy} onClick={() => void act('delete', { do: 'delete' })}>Delete</button><button type="button" className="w-text" onClick={() => setAsking(false)}>Keep it</button></span>
        : <span><button type="button" className="w-text" disabled={!!busy} onClick={() => void act('refill', { do: 'refill' })}>Refill practice money</button><button type="button" className="w-text" onClick={() => setAsking(true)}>Delete wallet</button></span>}</div>
  </div>;
}
