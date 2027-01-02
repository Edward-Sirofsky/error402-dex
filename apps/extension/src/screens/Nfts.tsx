// NFTs, such as the cards from packs: a wall of pictures, one of them up close, and giving one away. Everything written on an
// NFT comes from a stranger, so it is only ever shown as plain text.
import { useEffect, useMemo, useRef, useState } from 'react';
import { short } from '../../../wallet/src/net/address';
import { nice } from '../../../wallet/src/net/amount';
import { INFO, type Net } from '../../../wallet/src/net/networks';
import { many, NFT_NETS, nftPage, pictures, type Nft } from '../../../wallet/src/net/nfts';
import { give, prepareGive, type GiveReady } from '../../../wallet/src/state/give';
import { money } from '../../../wallet/src/state/money';
import { choose, isHidden, lookNfts, nfts, refreshNfts, shelves } from '../../../wallet/src/state/nfts';
import { worth } from '../../../../packages/wallet-check/src/live/engines';
import { dollars } from '../../../wallet/src/net/amount';
import { Icon, NetIcon } from '../ui/icons';
import { Address, Btn, Check, copy, Fact, List, Main, NetFact, Note, openLink, Outcome, Page, Row } from '../ui/kit';
import { useReceiver } from '../../../wallet/src/state/receiver';
import { Careful, Remember, To } from './Receiver';
import { Stay } from './Send';

/** Its picture, or its first letter where there is none. `quiet`: nothing is loaded for it. */
/** The size on the shelf. Up close it stands in until the large picture is there, because the browser already has it. */
const SMALL = 420;
export function Art({ nft, size, big, quiet }: { nft: Nft; size: number; big?: boolean; quiet?: boolean }) { const list = useMemo(() => quiet ? [] : pictures(nft.art, size), [nft, size, quiet]), soon = useMemo(() => big && !quiet ? pictures(nft.art, SMALL)[0] : undefined, [nft, big, quiet]); return <Shown key={list.join(' ')} list={list} soon={soon} name={nft.name} big={!!big} quiet={!!quiet}/>; }
// A new list starts over. The same one never does, so a picture that is there stays when the wallet looks again.
function Shown({ list, soon, name, big, quiet }: { list: string[]; soon: string | undefined; name: string; big: boolean; quiet: boolean }) {
  const [at, setAt] = useState(0), [there, setThere] = useState(false), [full, setFull] = useState(!soon || soon === list[0]), large = list[at], src = full ? large : soon;
  useEffect(() => { if (full || !large) return; const i = new Image(); i.onload = () => setFull(true); i.onerror = () => setAt(n => n + 1); i.src = large; return () => { i.onload = i.onerror = null; }; }, [full, large]);
  return <span className={`x-art${big ? ' big' : ''}`} data-there={there} data-none={!src}>{src ? <><i className="x-wait" aria-hidden="true"><Icon name="packs" size={big ? 46 : 28} weight={1.4}/></i><img className="back" src={src} alt="" aria-hidden="true" draggable={false} decoding="async" loading={big ? 'eager' : 'lazy'}/><img src={src} alt="" draggable={false} decoding="async" loading={big ? 'eager' : 'lazy'} onLoad={() => setThere(true)} onError={() => { setThere(false); if (full) setAt(n => n + 1); else setFull(true); }}/></> : <b className="wide" aria-hidden="true">{quiet ? <Icon name="warn" size={big ? 54 : 30} weight={1.4}/> : [...name][0]?.toUpperCase()}</b>}</span>;
}
const Piece = ({ nft, onClick, quiet }: { nft: Nft; onClick: () => void; quiet?: boolean }) => <button type="button" className="x-nft" onClick={onClick}><span className="x-stand"><Art nft={nft} size={SMALL} quiet={!!quiet}/><NetIcon net={nft.net} size={22}/>{nft.amount !== '1' && <i className="num">{`\u00d7${many(nft.amount)}`}</i>}</span><span className="t"><strong>{nft.name}</strong><small>{nft.group ?? INFO[nft.net].name}</small></span></button>;
const PART = 30;
function Wall({ list, onOpen, quiet }: { list: Nft[]; onOpen: (n: Nft) => void; quiet?: boolean }) { const [most, setMost] = useState(PART); return <><div className="x-grid">{list.slice(0, most).map(n => <Piece key={n.key} nft={n} quiet={!!quiet} onClick={() => onOpen(n)}/>)}</div>{list.length > most && <Btn title={`Show more (${list.length - most})`} onClick={() => setMost(most + PART * 2)}/>}</>; }

/** What the wallet's first page shows when NFTs are chosen. */
export function NftShelf({ onOpen, onHidden, onReceive }: { onOpen: (n: Nft) => void; onHidden: () => void; onReceive: (net: Net) => void }) {
  const s = nfts.use(), { shown, hidden } = shelves(s), failed = NFT_NETS.filter(n => s[n].error), cut = NFT_NETS.filter(n => s[n].cut), waiting = NFT_NETS.some(n => !s[n].at && !s[n].error); useEffect(() => { void lookNfts(); }, []);
  return <>{shown.length > 0 ? <Wall list={shown} onOpen={onOpen}/> : waiting ? <div className="x-grid" aria-label="Looking for your NFTs">{[0, 1, 2, 3].map(i => <span key={i} className="x-nft"><span className="x-stand"><span className="x-art x-wait"/></span></span>)}</div>
    : failed.length < NFT_NETS.length && <div className="x-pane x-none"><Icon name="packs" size={40} weight={1.3}/><strong>No NFTs yet</strong><p className="quiet">Cards and NFTs somebody sends to this wallet show up here.</p><Btn title="Receive" icon="receive" onClick={() => onReceive('solana')}/></div>}
    {failed.length > 0 && <Note tone="warn"><span>{`Your NFTs on ${failed.map(n => INFO[n].name).join(' and ')} did not load.`}</span><button type="button" className="x-again" onClick={() => { for (const n of failed) void refreshNfts(n); }}>Try again</button></Note>}
    {cut.length > 0 && <p className="small quiet mid">{`You have more on ${cut.map(n => INFO[n].name).join(' and ')} than fits here.`}</p>}
    {hidden.length > 0 && <List><Row low icon="warn" title="Hidden" sub="Sent by people you don’t know" right={<span className="muted num" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{hidden.length}<Icon name="next" size={16}/></span>} onClick={onHidden}/></List>}</>;
}
export function HiddenNfts({ onOpen, onBack }: { onOpen: (n: Nft) => void; onBack: () => void }) {
  const { hidden } = shelves(nfts.use());
  return <Page title="Hidden" onBack={onBack}><Note tone="warn">Strangers send junk to thousands of wallets. Never open a website or scan a code that comes with it. Were you expecting something? Open it here and press Show it.</Note>{hidden.length ? <Wall quiet list={hidden} onOpen={onOpen}/> : <p className="muted mid" style={{ padding: '40px 20px' }}>Nothing is hidden.</p>}</Page>;
}
const FEW = 6;
/** One NFT up close. */
export function NftPage({ nft, onBack, onSend }: { nft: Nft; onBack: () => void; onSend: () => void }) {
  const { choice } = nfts.use(), hidden = isHidden(nft, choice), [copied, setCopied] = useState(false), [all, setAll] = useState(false), { test } = INFO[nft.net], stuck = nft.kind === 'compressed'; useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1600); return () => clearTimeout(t); }, [copied]);
  return <Page title={nft.group ?? 'NFT'} onBack={onBack} foot={<div className="x-two"><Btn title={hidden ? 'Show it' : 'Hide'} onClick={() => { choose(nft, hidden); if (!hidden) onBack(); }}/>{!stuck && !hidden && <Main title="Send" icon="send" onClick={onSend}/>}</div>}>
    <Art nft={nft} size={900} big quiet={hidden}/><div className="x-pane x-says"><strong className="wide">{nft.name}</strong>{nft.amount !== '1' && <span className="quiet num">{`You have ${many(nft.amount)}`}</span>}{!hidden && nft.about && <p className="quiet">{nft.about}</p>}</div>
    {hidden ? <Note tone="warn">{nft.bait ? 'This looks like junk from a stranger, so its picture and text are not shown. Never open a website or scan a code that came with it.' : nft.stranger ? 'Somebody you don’t know sent this. Were you expecting it? Then show it. If not, leave it here.' : 'You hid this one.'}</Note> : <>{nft.traits.length > 0 && <div className="x-traits">{nft.traits.slice(0, all ? 99 : FEW).map((t, i) => <div key={i}><small>{t.name}</small><span>{t.value}</span></div>)}</div>}{!all && nft.traits.length > FEW && <Btn title={`All ${nft.traits.length} details`} onClick={() => setAll(true)}/>}</>}
    {stuck && !hidden && <Note>This is a compressed NFT. The wallet can show it, but not send it yet.</Note>}
    <div className="x-pane"><NetFact net={nft.net}/>{nft.id && <Fact name="Number">{nft.id.length > 16 ? short(nft.id) : nft.id}</Fact>}<button type="button" className="x-fact x-press" aria-label="Copy its address" onClick={() => { void copy(nft.contract).then(ok => setCopied(ok)); }}><span>{nft.id ? 'Contract' : 'Address'}</span><span className="num">{copied ? 'Copied' : short(nft.contract)}<Icon name={copied ? 'check' : 'copy'} size={16}/></span></button><button type="button" className="x-fact x-press" onClick={() => openLink(nftPage(nft))}><span>{`See it on ${test ? 'the network' : INFO[nft.net].explorer}`}</span><span><Icon name="out" size={16}/></span></button></div></Page>;
}
/** Giving it away: who gets it, one honest page, and the owner's yes. */
export function GiveNft({ nft, onClose }: { nft: Nft; onClose: () => void }) {
  const { net } = nft, info = INFO[net], m = money.use(), [step, setStep] = useState<'to' | 'review' | 'sending' | 'done' | 'failed'>('to'), [text, setText] = useState(''), [ready, setReady] = useState<GiveReady | null>(null), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), [sure, setSure] = useState(false), [result, setResult] = useState<{ id?: string; text?: string; sent?: boolean }>({}), alive = useRef(true), going = useRef(false), r = useReceiver(text, net, info.coin), { to, name, own, met, fake } = r;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const review = async (address = to) => { if (!address || busy) return; setBusy(true); setProblem(null); try { const x = await prepareGive(nft, address); if (!alive.current) return; setSure(false); setReady(x); setStep('review'); } catch (error) { if (alive.current) setProblem((error as Error).message); } finally { if (alive.current) setBusy(false); } };
  const go = async () => {
    if (!ready || going.current) return; going.current = true;
    try { const id = await give(ready, name, () => { if (alive.current) setStep('sending'); }); if (alive.current) { setResult({ id }); setStep('done'); } }
    catch (error) { const e = error as { message: string; kind?: string; sent?: boolean; id?: string }; if (!alive.current) return; if (e.kind === 'closed') { setStep('review'); return; } setResult({ text: e.message, sent: !!e.sent, ...(e.id ? { id: e.id } : {}) }); setStep('failed'); } finally { going.current = false; }
  };
  const see = (id: string) => openLink(info.tx(id));
  if (step === 'failed') { const { id } = result, open = !!result.sent; return <Outcome title={open ? 'Not confirmed yet' : 'Not sent'} big={nft.name.length < 24 ? nft.name : 'Your NFT'} text={result.text} onClose={onClose} link={id ? () => see(id) : undefined} again={open ? undefined : () => { setProblem(null); setReady(null); setStep('to'); }}/>; }
  if (step !== 'to' && ready) {
    const before = step === 'review', done = step === 'done', risk = !met && ready.warn !== null, ask = before && (risk || !!fake), native = m[net].list.find(h => h.coin.native)?.coin ?? null, usd = native?.price ? worth(native, ready.fee) : null, fee = `${ready.most ? 'at most ' : ''}${nice(ready.fee, info.coin.decimals, 4)} ${info.coin.symbol}`;
    return <Page title={before ? 'Check before you send' : done ? 'Sent' : 'Sending'} onBack={before ? () => { setStep('to'); setReady(null); } : done ? onClose : undefined} foot={<>{ask && <Check on={sure} title="I compared the whole address" onClick={() => setSure(!sure)}/>}{step === 'sending' && <Stay/>}{done && <Remember r={r}/>}{done && result.id && <Btn title="See it on the network" icon="out" onClick={() => see(result.id!)}/>}
      <Main title={before ? 'Send it' : 'Sending\u2026'} busy={step === 'sending'} {...(done ? { done: 'Sent' } : {})} disabled={ask && !sure} onClick={() => { if (before) void go(); else onClose(); }}/></>}>
      <div className="x-gift"><Art nft={nft} size={SMALL}/><div className="x-title"><strong className="wide">{nft.name}</strong>{nft.group && <span className="muted">{nft.group}</span>}</div></div>
      <div className="x-pane" style={{ padding: 14, display: 'grid', gap: 7 }}><p className="small muted mid">{name ? `To ${name}` : own ? 'To yourself' : 'To this address'}</p><Address address={ready.to}/></div>{before && <Careful r={r} warn={ready.warn}/>}
      <div className="x-pane"><NetFact net={net}/><Fact name="Network fee">{usd !== null ? `${fee} (${dollars(usd)})` : fee}</Fact>{ready.opening > 0n && <Fact name="Included">Makes room for it in their wallet</Fact>}<Fact name="Our fee" tone="up">None</Fact></div></Page>;
  }
  return <To title="Send it to" r={r} text={text} put={t => { setProblem(null); setText(t.trim().slice(0, 700)); }} busy={busy} problem={problem} onBack={onClose} onNext={() => void review()} onPick={address => { setText(address); void review(address); }}/>;
}
