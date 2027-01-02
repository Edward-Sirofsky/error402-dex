import { useEffect, useState } from 'react';
import { GOAL } from '../../../../packages/spending/src/rules';
import { short } from '../../../wallet/src/net/address';
import { INFO } from '../../../wallet/src/net/networks';
import { HOST, SITE } from '../../../wallet/src/net/site';
import { clearLog } from '../../../wallet/src/state/log';
import { forgetMoney } from '../../../wallet/src/state/money';
import { forgetNfts } from '../../../wallet/src/state/nfts';
import { spent, useSpent } from '../../../wallet/src/state/spent';
import { leave, sites } from '../wallet/asks';
import { forget, LOCK_CHOICES, lock, remove, session, setLockAfter, setLook, setStrict, vault, withOwner, type Look } from '../wallet/session';
import { Ball, Icon, Mark, NetIcon } from '../ui/icons';
import { Btn, Chip, Group, inTab, List, Main, Note, openLink, Page, Round, Row, toTab, Toggle } from '../ui/kit';
import { AddCoin } from './Coins';
import { NewPassword } from './Enter';

const NAMES: Record<Look, string> = { dark: 'Dark', light: 'White', ember: 'Ember' }, whole = (n: number) => `$${Math.floor(n).toLocaleString('en-US')}`;
/** The three looks. Ember is earned with $10,000 of real swaps or card packs, by the same count as on the website. */
export function Looks({ onBack }: { onBack: () => void }) {
  const { look } = session.use(), s = useSpent(), [news] = useState(s.fresh), goal = s.totals?.goal ?? GOAL, share = s.open ? 1 : Math.min(1, s.total / goal), [wide, setWide] = useState(0);
  useEffect(() => { spent.looked(); void spent.check(); }, []); useEffect(() => { const t = setTimeout(() => setWide(share), 200); return () => clearTimeout(t); }, [share]);
  return <Page title={news ? 'You unlocked Ember' : 'Look'} onBack={onBack}><div className="x-looks">{(['dark', 'light', 'ember'] as const).map(l => { const shut = l === 'ember' && !s.open; return <button type="button" key={l} className="x-look" disabled={shut} aria-pressed={look === l} aria-label={shut ? 'Ember, locked' : NAMES[l]} onClick={() => setLook(l)}><span><Ball look={l} size={50}/>{shut && <Icon name="lock" size={21} weight={2}/>}</span>{NAMES[l]}</button>; })}</div>
    <div className="x-pane" style={{ padding: 16, display: 'grid', gap: 11 }}><div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}><strong className="wide num" style={{ fontSize: 23 }}>{s.open && !s.totals ? 'Unlocked' : whole(s.total)}</strong>{(s.totals || !s.open) && <span className="quiet num">{`of ${whole(goal)}`}</span>}</div><div className="x-progress" role="progressbar" aria-label="Spent so far" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={Math.min(goal, Math.floor(s.total))}><i style={{ width: `${Math.max(wide, .012) * 100}%` }}/></div>
      <p className="quiet">{s.open ? 'You earned Ember. It works on the website too, with the same wallet.' : `Spend ${whole(goal)} on swaps or card packs to unlock Ember.`}</p>{s.checking > 0 && <p className="small muted">{s.checking === 1 ? 'One swap is still being checked.' : `${s.checking} swaps are still being checked.`}</p>}</div></Page>;
}
/** Our website, and whether it may see this wallet's addresses. */
export function Site({ onBack }: { onBack: () => void }) {
  const { list } = sites.use(), all = Object.keys(list);
  return <Page title="Our website" onBack={onBack} center foot={<><Main icon="out" title={`Open ${HOST}`} onClick={() => openLink(SITE)}/>{all.map(o => <Btn key={o} down title="Disconnect" onClick={() => void leave(o)}/>)}</>}><div className="x-hero" style={{ gap: 12, paddingBottom: 20 }}><Mark size={96} open={all.length > 0}/><strong className="wide" style={{ fontSize: 24 }}>{all.length ? 'Connected' : 'Swap on our website'}</strong><p className="quiet" style={{ maxWidth: 290 }}>{all.length ? 'The website can see your public addresses and ask for swaps. Nothing happens without your yes.' : 'Press Connect there and choose 402. Every swap opens here first, so you can check it.'}</p></div></Page>;
}
const wait = (ms: number) => `${ms / 60_000} min`;
export function Settings({ head, onWords, onLook, onSite }: { head: React.ReactNode; onWords: () => void; onLook: () => void; onSite: () => void }) {
  const s = session.use(), { list } = sites.use(), [page, setPage] = useState<'main' | 'password' | 'saved' | 'about' | 'remove' | 'coin'>('main'), [problem, setProblem] = useState<string | null>(null), back = () => setPage('main');
  const strict = async () => { setProblem(null); try { await setStrict(!s.strict); } catch (error) { if ((error as { kind?: string }).kind !== 'closed') setProblem((error as Error).message); } };
  if (page === 'password') return <NewPassword title="Change password" button="Change it" onBack={back} onDone={async password => { try { await withOwner('Change your password', false, key => vault.changePin(key, password)); } catch (error) { if ((error as { kind?: string }).kind === 'closed') throw new Error('Nothing was changed.'); throw error; } back(); }}/>;
  if (page === 'coin') return <AddCoin onBack={back}/>;
  if (page === 'saved') return <Page title="Saved addresses" onBack={back}>{s.saved.length ? <List>{s.saved.map(a => <Row key={a.chain + a.address} lead={<NetIcon net={a.chain} size={30}/>} title={a.name} sub={`${short(a.address)} on ${INFO[a.chain].name}`} right={<Round icon="trash" label={`Remove ${a.name}`} onClick={() => forget(a)}/>}/>)}</List> : <p className="quiet mid" style={{ padding: '60px 30px' }}>After you send something, you can save the address with a name.</p>}</Page>;
  if (page === 'about') return <Page title="About 402" onBack={back}><div className="x-hero" style={{ gap: 7, padding: '10px 0' }}><Mark size={80}/><strong style={{ fontSize: 18 }}>402 by error402</strong><span className="muted">{`Version ${chrome.runtime.getManifest().version}`}</span></div>
    <div className="x-pane quiet" style={{ padding: 15, display: 'grid', gap: 9, fontSize: 14 }}><p>Only you hold the keys. Your words and password never leave this browser, and we have no copy of them.</p><p>To show balances and send payments, the wallet asks public services of each network. They see your public addresses and your internet address, like with any wallet. There is no tracking and no account.</p></div>
    <List><Row low title="Website" icon="out" onClick={() => openLink(SITE)}/><Row low title="Source code" icon="out" onClick={() => openLink('https://github.com/Edward-Sirofsky/error402-dex')}/></List><p className="small muted mid">Prices from KyberSwap, Jupiter and DefiLlama.</p></Page>;
  if (page === 'remove') return <Page title="Remove this wallet" onBack={back} center foot={<><Btn down title="Remove it from this browser" onClick={() => void withOwner('Remove this wallet', false, async () => {}).then(async () => { await remove(); clearLog(); forgetMoney(); forgetNfts(true); }, () => {})}/><Main title="Keep it" onClick={back}/></>}><h2 className="wide" style={{ fontSize: 25, lineHeight: 1.15 }}>Do you have your words?</h2><p className="quiet">This only removes the wallet from this browser. Your coins stay on the networks, and your recovery words open them again.</p>{!s.written && <><Note tone="down">You have not written down your words yet. If you remove the wallet now, everything in it is lost for good.</Note><Btn title="Write them down first" icon="words" onClick={onWords}/></>}</Page>;
  return <Page nav head={head}><Group>Security</Group>
    <List><Row title="Recovery words" sub={s.written ? 'Written down' : 'Not written down yet'} icon="words" {...(s.written ? {} : { tone: 'warn' })} onClick={onWords}/><Row low title="Change password" icon="lock" onClick={() => setPage('password')}/><Row title="Ask every time" sub="My password for each payment" icon="check" right={<Toggle on={s.strict} label="Ask for my password for each payment" onClick={() => void strict()}/>}/></List>{problem && <Note tone="down">{problem}</Note>}
    <div className="x-pane" style={{ padding: 15, display: 'grid', gap: 11 }}><span className="medium">Lock when I do nothing for</span><div className="x-chips">{LOCK_CHOICES.map(ms => <Chip key={ms} title={wait(ms)} on={s.lockAfter === ms} onClick={() => setLockAfter(ms)}/>)}</div></div>
    <Group>Wallet</Group><List><Row title="Look" sub={NAMES[s.look]} lead={<span style={{ width: 40, display: 'grid', placeItems: 'center' }}><Ball look={s.look} size={28}/></span>} onClick={onLook}/><Row title="Our website" sub={Object.keys(list).length ? 'Connected' : 'Not connected'} icon="link" onClick={onSite}/><Row low title="Saved addresses" icon="people" onClick={() => setPage('saved')}/><Row low title="Add a coin" icon="plus" onClick={() => setPage('coin')}/>{!inTab() && <Row low title="Open in a tab" icon="out" onClick={() => toTab()}/>}<Row low title="About 402" icon="info" onClick={() => setPage('about')}/></List>
    <List><Row low title="Lock now" icon="lock" onClick={lock}/><Row low title="Remove this wallet" icon="trash" tone="down" onClick={() => setPage('remove')}/></List></Page>;
}
