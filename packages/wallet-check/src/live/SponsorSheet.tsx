// Becoming a sponsor, following a request, and deciding about requests. One window, three views.
import { stringToHex } from 'viem';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { isStable, rateOf } from '../../../markets/src/fees';
import { SwapError, type Coin } from '../../../markets/src/types';
import { CUT_BPS, DAILY, DOLLAR, LOGO_SIZE, MIN_BUDGET, poolOf, reach, reviewText, STABLES, wishText, wrongWish, type Offer, type Request, type Stable, type State, type Status, type Wish } from '../../../sponsors/src/rules';
import { brief, CoinIcon, useSheet } from './CoinPicker';
import { payStable, type Engine, type Wallet } from './engines';
import { linkTo } from './sponsor-link';
import { PaidButton, SponsorLogo } from './Sponsored';
import { askSponsors, keepRequest, keptRequests } from './sponsors';

type Avalanche = Extract<Wallet, { chain: 'avalanche' }>;
const usd = (micro: number, digits = 0) => (micro / DOLLAR).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: digits, minimumFractionDigits: 0 });
const later = (ms: number) => new Promise<void>(done => setTimeout(done, ms));
async function sign(wallet: Avalanche, text: string): Promise<string> {
  try { return await wallet.provider.request({ method: 'personal_sign', params: [stringToHex(text), wallet.address] } as never) as unknown as string; } catch { throw new SwapError('You did not sign, so nothing was sent.'); }
}
/** Draws any picture into the one size the server accepts. Done here, so the original file never leaves this computer. */
async function toLogo(file: File): Promise<string> {
  const wrong = new SwapError('That picture did not open. Try a PNG or JPG.'); if (file.size > 8_000_000) throw new SwapError('That picture is too large. Try one under 8 MB.');
  const picture = await createImageBitmap(file).catch(() => { throw wrong; }), canvas = document.createElement('canvas'), scale = LOGO_SIZE / Math.max(picture.width, picture.height), w = picture.width * scale, h = picture.height * scale; canvas.width = canvas.height = LOGO_SIZE;
  const ctx = canvas.getContext('2d')!; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(picture, (LOGO_SIZE - w) / 2, (LOGO_SIZE - h) / 2, w, h); picture.close(); return canvas.toDataURL('image/png').split(',')[1]!;
}
type Draft = { coin: Coin | null; name: string; link: string; contact: string; logo: string | null; budget: string; daily: number; stable: Stable };
/** Kept while the page is open, so that connecting a wallet halfway through loses nothing. */
let draft: Draft = { coin: null, name: '', link: '', contact: '', logo: null, budget: '1000', daily: 500, stable: 'USDC' };

export function SponsorSheet({ offer, engine, wallet, onConnect, onChanged, onClose }: { offer: Offer; engine: Engine; wallet: Avalanche | null; onConnect: () => void; onChanged: () => void; onClose: () => void }) {
  const box = useSheet(onClose), boss = !!wallet && !!offer.receiver && wallet.address.toLowerCase() === offer.receiver.toLowerCase(), [kept, setKept] = useState(keptRequests), [view, setView] = useState<string>(() => kept[0]?.key ?? 'form'), shown = boss && view !== 'form' && !kept.some(k => k.key === view) ? 'review' : view;
  useEffect(() => { if (boss) setView('review'); }, [boss]);
  const title = shown === 'review' ? 'Sponsor requests' : shown === 'form' ? 'Pay the fee for your coin' : 'Your sponsorship';
  return <div className="m-veil" onPointerDown={e => { if (e.target === e.currentTarget) onClose(); }}><div className="m-sheet s-sheet" ref={box} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
    <header><h3>{title}</h3><button className="m-close" aria-label="Close" onClick={onClose}>×</button></header>
    <div className="s-body">{shown === 'review' && wallet ? <Review wallet={wallet} onChanged={onChanged}/> : shown === 'form' ? <Form offer={offer} engine={engine} wallet={wallet} onConnect={onConnect} onSent={key => { keepRequest({ key }); setKept(keptRequests()); setView(key); }}/> : <Follow key={shown} secret={shown} wallet={wallet} explorer={engine.tx} onConnect={onConnect} onChanged={onChanged}/>}
      {(kept.length > 0 || boss) && <nav className="s-others" aria-label="Other requests">{boss && shown !== 'review' && <button type="button" className="m-link" onClick={() => setView('review')}>All requests</button>}{kept.filter(k => k.key !== shown).map((k, i) => <button type="button" className="m-link" key={k.key} onClick={() => setView(k.key)}>{kept.length === 1 ? 'Your request' : `Your request ${i + 1}`}</button>)}{shown !== 'form' && <button type="button" className="m-link" onClick={() => setView('form')}>New request</button>}</nav>}</div>
  </div></div>;
}
const Choice = <T extends string | number>({ label, options, value, text, onPick }: { label: string; options: readonly T[]; value: T; text: (v: T) => string; onPick: (v: T) => void }) => <div className="s-choice" role="radiogroup" aria-label={label}>{options.map(o => <button key={o} type="button" role="radio" aria-checked={o === value} onClick={() => onPick(o)}>{text(o)}</button>)}</div>;

function Form({ offer, engine, wallet, onConnect, onSent }: { offer: Offer; engine: Engine; wallet: Avalanche | null; onConnect: () => void; onSent: (key: string) => void }) {
  const [d, setD] = useState(draft), [query, setQuery] = useState(''), [found, setFound] = useState<{ text: string; list?: Coin[]; error?: string }>({ text: '' }), [problem, setProblem] = useState(''), [busy, setBusy] = useState(false), file = useRef<HTMLInputElement>(null);
  const set = (change: Partial<Draft>) => { setProblem(''); setD(old => draft = { ...old, ...change }); };
  useEffect(() => { const text = query.trim(); if (!text) { setFound({ text }); return; } let alive = true; const timer = setTimeout(() => engine.search(text).then(list => { if (alive) setFound({ text, list: list.filter(c => c.verified && c.symbol !== 'WAVAX').slice(0, 6) }); }, error => { if (alive) setFound({ text, error: (error as Error).message }); }), 280); return () => { alive = false; clearTimeout(timer); }; }, [query, engine]);
  const wish: Wish = { coin: d.coin?.id ?? '', name: d.name, link: d.link, contact: d.contact, logo: d.logo, budget: /^\d{1,6}$/.test(d.budget) ? Number(d.budget) : 0, daily: d.daily, stable: d.stable }, other = d.coin?.id === engine.start[0].id ? engine.start[1] : engine.start[0], fine = wish.budget >= MIN_BUDGET, bps = rateOf(d.coin?.id ?? '', offer), face = { name: d.name.trim(), logo: d.logo ? `data:image/png;base64,${d.logo}` : d.coin?.icon ?? null, coin: d.coin ?? engine.start[0] };
  async function send() {
    const wrong = wrongWish(wish); if (wrong) { setProblem(wrong); return; } if (!offer.receiver) { setProblem('This is a preview on your computer. Requests open once the fee wallet is set.'); return; } if (!wallet) { onConnect(); return; }
    setBusy(true); setProblem('');
    try { const at = Date.now(), signature = await sign(wallet, wishText(location.host, wallet.address, wish, d.coin!.symbol, at)), made = await askSponsors<{ key: string }>({ do: 'ask', wish, wallet: wallet.address, at, signature }); onSent(made.key); } catch (error) { setProblem((error as Error).message); } finally { setBusy(false); }
  }
  return <form className="s-form" onSubmit={e => { e.preventDefault(); void send(); }}>
    <p className="s-lead">People swap your coin without our fee, and your logo is on their swap button.</p>
    <div className="s-preview" aria-label="How it will look"><span className="g-action" data-paid="true"><PaidButton sponsor={face} text={`Swap ${other.symbol} for ${d.coin?.symbol ?? 'your coin'}`}/></span></div>
    <div className="s-field"><label htmlFor="s-coin">Coin</label>{d.coin ? <div className="s-coin"><CoinIcon coin={d.coin} size={34}/><span><strong>{d.coin.symbol}</strong><small>{d.coin.name}</small></span><button type="button" className="m-link" onClick={() => { set({ coin: null }); setQuery(''); }}>Change</button></div>
      : <><input id="s-coin" type="text" value={query} placeholder="Name or address on Avalanche" autoComplete="off" spellCheck={false} onChange={e => setQuery(e.target.value)}/>{query.trim() && <ul className="m-list s-found">{found.text === query.trim() ? found.error ? <li className="m-empty">{found.error}</li> : found.list?.length ? found.list.map(c => <li key={c.id}><button type="button" onClick={() => set({ coin: c })}><CoinIcon coin={c} size={32}/><span><strong>{c.symbol}</strong><small>{c.name} · {brief(c.id)}</small></span></button></li>) : <li className="m-empty">No checked coin found. KyberSwap has to list it as checked first.</li> : <li className="m-empty">Searching…</li>}</ul>}</>}</div>
    <div className="s-two"><div className="s-field"><label htmlFor="s-name">Project name</label><input id="s-name" type="text" maxLength={24} value={d.name} autoComplete="organization" onChange={e => set({ name: e.target.value })}/></div>
      <div className="s-field"><label htmlFor="s-link">Website</label><input id="s-link" type="text" inputMode="url" maxLength={120} value={d.link} placeholder="yourproject.com" autoComplete="url" spellCheck={false} onChange={e => set({ link: e.target.value })}/></div></div>
    <div className="s-two"><div className="s-field"><label htmlFor="s-contact">Email, Telegram or X</label><input id="s-contact" type="text" maxLength={80} value={d.contact} autoComplete="email" spellCheck={false} onChange={e => set({ contact: e.target.value })}/><small>Only error402 sees this.</small></div>
      <div className="s-field"><label htmlFor="s-logo">Logo</label><div className="s-logo"><SponsorLogo sponsor={face} size={40}/><button type="button" className="g-secondary" onClick={() => file.current?.click()}>{d.logo ? 'Change' : 'Choose picture'}</button><input ref={file} id="s-logo" type="file" accept="image/png,image/jpeg,image/webp" tabIndex={-1} onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void toLogo(f).then(logo => set({ logo }), error => setProblem((error as Error).message)); }}/></div></div></div>
    <div className="s-field"><label htmlFor="s-budget">Budget</label><div className="s-money"><span>$</span><input id="s-budget" inputMode="numeric" value={d.budget} autoComplete="off" onChange={e => { if (/^\d{0,6}$/.test(e.target.value)) set({ budget: e.target.value }); }}/><Choice label="Pay with" options={['USDC', 'USDT'] as const} value={d.stable} text={v => v} onPick={stable => set({ stable })}/></div></div>
    <div className="s-field"><span className="s-label">Each wallet can swap up to</span><Choice label="Daily limit for each wallet" options={DAILY} value={d.daily} text={v => `$${v.toLocaleString('en-US')}`} onPick={daily => set({ daily })}/><small>a day without a fee. After that they pay the normal fee.</small></div>
    <dl className="s-sum"><div><dt>Covers about</dt><dd>{fine && d.coin ? `${reach(wish.budget, bps).toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })} of swaps` : '—'}</dd></div><div><dt>Our {d.coin ? `${bps / 100}% ` : ''}swap fee, paid by you</dt><dd>{fine ? usd(poolOf(wish.budget * DOLLAR)) : '—'}</dd></div><div><dt>Service fee, {CUT_BPS / 100}%</dt><dd>{fine ? usd(wish.budget * DOLLAR - poolOf(wish.budget * DOLLAR)) : '—'}</dd></div></dl>
    {d.coin && isStable(d.coin.id) && <p className="m-note">Swaps between two stablecoins have no fee already. Your budget covers swaps of {d.coin.symbol} with other coins.</p>}
    <p className="m-note">You pay nothing now: we look at every request first. Once paid, the budget stays until it is spent. <b>There are no refunds.</b> People still pay the small network fee.</p>
    {problem && <p className="m-error" role="alert">{problem}</p>}
    <button className="g-action" disabled={busy}>{busy ? 'Confirm in your wallet…' : wallet || !offer.receiver ? 'Send request' : 'Connect wallet'}</button></form>;
}

const SAY: Record<State, [string, string]> = {
  asked: ['We are looking at your request', 'Keep your private link. It brings you back here, and once we approve you can pay from here.'],
  approved: ['Approved. Ready when you are', 'Your coin is covered as soon as your payment is confirmed.'],
  live: ['Live', 'Swaps of your coin have no error402 fee right now.'],
  paused: ['Paused', 'Nothing is being spent. We will contact you.'], refused: ['Not this time', 'We could not accept this request. You have not paid anything.'],
};
const Row = ({ label, children }: { label: string; children: ReactNode }) => <div><dt>{label}</dt><dd>{children}</dd></div>;
function Numbers({ s }: { s: Status }) {
  const left = Math.max(0, s.pool - s.used);
  return <><div className="s-meter" role="img" aria-label={`${usd(left, 2)} of ${usd(s.pool)} left`}><i style={{ width: `${s.pool ? Math.max(0, Math.min(100, left / s.pool * 100)) : 0}%` }}/></div>
    <dl className="s-sum"><Row label="Left">{usd(left, 2)} of {usd(s.pool)}</Row><Row label="Swapped without a fee">{usd(s.volume)}</Row><Row label="Swaps">{s.swaps.toLocaleString('en-US')}</Row><Row label="Wallets">{s.wallets.toLocaleString('en-US')}</Row></dl></>;
}
function CopyLink({ secret, text = 'Copy private link' }: { secret: string; text?: string }) {
  const [done, setDone] = useState(false); return <button type="button" className="g-secondary" onClick={() => void navigator.clipboard?.writeText(linkTo(secret)).then(() => { setDone(true); setTimeout(() => setDone(false), 1600); }).catch(() => {})}>{done ? 'Copied' : text}</button>;
}
function Follow({ secret, wallet, explorer, onConnect, onChanged }: { secret: string; wallet: Avalanche | null; explorer: (id: string) => string; onConnect: () => void; onChanged: () => void }) {
  const [s, setS] = useState<Status | null>(null), [problem, setProblem] = useState(''), [step, setStep] = useState(''), [tx, setTx] = useState(() => keptRequests().find(k => k.key === secret)?.tx ?? ''), [typed, setTyped] = useState(''), alive = useRef(true), telling = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const load = useCallback(() => askSponsors<{ status: Status }>({ do: 'status', key: secret }).then(a => { if (alive.current) setS(a.status); }, error => { if (alive.current) setProblem((error as Error).message); }), [secret]);
  useEffect(() => { void load(); const timer = setInterval(() => { if (!document.hidden) void load(); }, 20_000); return () => clearInterval(timer); }, [load]);
  /** Repeated until the network shows the payment, also after the page was closed in between. */
  const tell = useCallback(async (hash: string) => {
    if (telling.current) return; telling.current = true; setStep('Looking for your payment…'); setProblem('');
    try { for (let i = 0; i < 20 && alive.current; i++) { const a = await askSponsors<{ status?: Status }>({ do: 'paid', key: secret, tx: hash }); if (a.status) { if (alive.current) setS(a.status); onChanged(); return; } await later(2500); } if (alive.current) setProblem('The network does not show this payment yet. This page asks again when you open it.'); }
    catch (error) { if (alive.current) setProblem((error as Error).message); } finally { telling.current = false; if (alive.current) setStep(''); }
  }, [secret, onChanged]);
  useEffect(() => { if (s?.state === 'approved' && tx) void tell(tx); }, [s?.state, tx, tell]);
  if (!s) return <p className="m-note">{problem || 'Loading…'}</p>;
  const right = !!wallet && wallet.address.toLowerCase() === s.wallet, [head, about] = s.state === 'live' && s.used >= s.pool ? ['Finished', 'Your whole budget was used. Send a new request to go again.'] : SAY[s.state];
  async function pay() {
    if (!wallet || !s?.receiver || step) return; setProblem(''); setStep('Confirm in your wallet…');
    try { await payStable(wallet, STABLES[s.stable], s.receiver, BigInt(s.budget), hash => { keepRequest({ key: secret, tx: hash }); setTx(hash); }); } catch (error) { setProblem((error as Error).message); setStep(''); }
  }
  return <div className="s-form"><div className="s-head"><SponsorLogo sponsor={s} size={52}/><div><strong>{s.name}</strong><small>{s.coin.symbol} on Avalanche</small></div></div>
    <div className="s-state" data-state={s.state}><strong>{head}</strong><p>{about}</p></div>
    {s.pool > 0 ? <Numbers s={s}/> : <dl className="s-sum"><Row label="Budget">{usd(s.budget)} in {s.stable}</Row><Row label="Each wallet">{usd(s.daily)} a day</Row></dl>}
    {s.state === 'approved' && (tx ? <p className="m-note">{step || 'Payment sent.'} <a href={explorer(tx)} target="_blank" rel="noopener noreferrer">See it on the network</a></p>
      : <><p className="m-note">You pay from <b>{brief(s.wallet)}</b> to error402 at <b>{s.receiver && brief(s.receiver)}</b>. The budget stays until it is spent. <b>There are no refunds.</b></p><button type="button" className="g-action" disabled={!!step} onClick={() => right ? void pay() : onConnect()}>{step || (right ? `Pay ${usd(s.budget)} in ${s.stable}` : wallet ? `Switch to ${brief(s.wallet)}` : 'Connect wallet')}</button></>)}
    {s.state === 'approved' && <details className="s-paid"><summary>Already paid?</summary><div className="s-money"><input aria-label="Transaction id" placeholder="Transaction id, 0x…" value={typed} spellCheck={false} onChange={e => setTyped(e.target.value.trim())}/><button type="button" className="g-secondary" disabled={!typed || !!step} onClick={() => void tell(typed)}>Check</button></div></details>}
    {problem && <p className="m-error" role="alert">{problem}</p>}{s.paid && <p className="m-note"><a href={explorer(s.paid)} target="_blank" rel="noopener noreferrer">Your payment on the network</a></p>}
    <CopyLink secret={secret}/></div>;
}

/** Signed once per visit. It lets this page read and decide for half an hour and cannot move money. */
let pass: { wallet: string; at: number; signature: string } | null = null;
function Review({ wallet, onChanged }: { wallet: Avalanche; onChanged: () => void }) {
  const [list, setList] = useState<Request[] | null>(null), [problem, setProblem] = useState(''), [busy, setBusy] = useState(''), [sure, setSure] = useState('');
  const call = async (what: object, name: string) => {
    setBusy(name); setProblem(''); setSure('');
    try { if (!pass || pass.wallet !== wallet.address || Date.now() - pass.at > 28 * 60_000) { const at = Date.now(); pass = { wallet: wallet.address, at, signature: await sign(wallet, reviewText(location.host, wallet.address, at)) }; } setList((await askSponsors<{ requests: Request[] }>({ ...what, at: pass.at, signature: pass.signature })).requests); onChanged(); }
    catch (error) { setProblem((error as Error).message); } finally { setBusy(''); }
  };
  useEffect(() => { if (pass?.wallet === wallet.address) void call({ do: 'review' }, 'list'); }, [wallet.address]);
  if (!list) return <div className="s-form"><p className="s-lead">This wallet receives the fees, so it decides who can sponsor.</p>{problem && <p className="m-error" role="alert">{problem}</p>}<button type="button" className="g-action" disabled={!!busy} onClick={() => void call({ do: 'review' }, 'list')}>{busy ? 'Confirm in your wallet…' : 'Show requests'}</button></div>;
  const button = (r: Request, to: State, text: string, kind = 'g-secondary') => <button type="button" className={kind} disabled={!!busy} onClick={() => to === 'refused' && sure !== r.id ? setSure(r.id) : void call({ do: 'decide', id: r.id, to }, r.id)}>{to === 'refused' && sure === r.id ? 'Really refuse?' : text}</button>;
  return <div className="s-form">{problem && <p className="m-error" role="alert">{problem}</p>}{!list.length && <p className="m-note">No requests yet.</p>}
    {list.map(r => <article className="s-request" key={r.id} data-state={r.state}><div className="s-head"><SponsorLogo sponsor={r} size={44}/><div><strong>{r.name}</strong><small><a href={r.link} target="_blank" rel="noopener noreferrer nofollow">{r.link.replace('https://', '')}</a></small></div><em>{({ asked: 'New', approved: 'Waiting for payment', live: r.used >= r.pool ? 'Finished' : 'Live', paused: 'Paused', refused: 'Refused' } as const)[r.state]}</em></div>
      <dl className="s-sum"><Row label="Coin"><a href={`https://snowtrace.io/token/${r.coin.id}`} target="_blank" rel="noopener noreferrer">{r.coin.symbol} · {brief(r.coin.id)}</a></Row><Row label="Contact">{r.contact}</Row><Row label="Budget">{usd(r.budget)} in {r.stable}</Row><Row label="Each wallet">{usd(r.daily)} a day</Row></dl>{r.pool > 0 && <Numbers s={r}/>}
      <div className="s-do">{r.state === 'asked' && <>{button(r, 'approved', 'Approve', 'g-action')}{button(r, 'refused', 'Refuse')}</>}{r.state === 'approved' && button(r, 'refused', 'Refuse')}{r.state === 'refused' && button(r, 'approved', 'Approve after all')}{r.state === 'live' && button(r, 'paused', 'Pause')}{r.state === 'paused' && button(r, 'live', 'Continue', 'g-action')}<CopyLink secret={r.key} text="Copy their link"/></div></article>)}</div>;
}
