// The 402 wallet in a browser: the small window under its button, a whole tab, and the window our website's questions open in.
import { useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { ChainId, Coin } from '../../../packages/markets/src/types';
import type { Net } from '../../wallet/src/net/networks';
import { loadLive } from '../../wallet/src/net/switch';
import { log, settleOpen } from '../../wallet/src/state/log';
import { refreshAll } from '../../wallet/src/state/money';
import type { Nft } from '../../wallet/src/net/nfts';
import { asks, listen, listenSites, sites } from './wallet/asks';
import { follow, late, lock, session, start, touch } from './wallet/session';
import { keepInStep, recall } from './wallet/sync';
import { Activity } from './screens/Activity';
import { Asked } from './screens/Asked';
import { Backup } from './screens/Backup';
import { Approve, Create, Lock, Restore, Welcome } from './screens/Enter';
import { Home } from './screens/Home';
import { GiveNft } from './screens/Nfts';
import { Receive } from './screens/Receive';
import { Send, type Start } from './screens/Send';
import { Looks, Settings, Site } from './screens/Settings';
import { Swap } from './screens/Swap';
import { Glow, type Where } from './ui/Glow';
import { Ball, Icon, Name, type IconName } from './ui/icons';
import { inTab, Note, Page, Round, toTab } from './ui/kit';
import './ui/wallet.css';

type Tab = 'home' | 'swap' | 'activity' | 'settings';
type Over = { is: 'send'; start?: Start } | { is: 'give'; nft: Nft } | { is: 'receive'; net?: Net | undefined } | { is: 'words' | 'look' | 'site' };
const TABS: [Tab, string, IconName][] = [['home', 'Wallet', 'wallet'], ['swap', 'Swap', 'swap'], ['activity', 'Activity', 'clock'], ['settings', 'Settings', 'gear']], ASKING = document.documentElement.dataset.in === 'window';
function Open({ onWhere }: { onWhere: (w: Where) => void }) {
  const { fresh, look } = session.use(), { list } = sites.use(), moving = log.use().list.some(e => e.state === 'waiting'), [tab, setTab] = useState<Tab>('home'), [over, setOver] = useState<Over | null>(() => location.hash === '#words' ? { is: 'words' } : null), [swap, setSwap] = useState<{ chain: ChainId; coin?: Coin | undefined; n: number }>();
  useEffect(() => { onWhere(over || fresh ? 'page' : tab === 'home' ? 'home' : tab === 'swap' ? 'swap' : 'page'); }, [over, fresh, tab]); useEffect(() => { if (location.hash) history.replaceState(null, '', location.pathname + location.search); }, []);
  // Writing the words down takes a while, and the small window closes at the first click beside it.
  const words = () => { if (inTab()) setOver({ is: 'words' }); else toTab('words'); }, close = () => setOver(null);
  const title = TABS.find(([t]) => t === tab)![1], head: ReactNode = <>{tab === 'home' ? <Name height={22}/> : <h1>{title}</h1>}{tab === 'home' && <span style={{ flex: 1 }}/>}<button type="button" className="x-round" aria-label="Our website" title={Object.keys(list).length ? 'Connected to our website' : 'Our website'} onClick={() => setOver({ is: 'site' })}><Icon name="link" size={18}/>{Object.keys(list).length > 0 && <i className="x-dot"/>}</button><button type="button" className="x-round" aria-label="Change the look" title="Look" onClick={() => setOver({ is: 'look' })}><Ball look={look} size={22}/></button><Round icon="lock" label="Lock" onClick={lock}/></>;
  if (fresh) return <Backup first onClose={() => session.set({ fresh: false })}/>;
  if (over) return over.is === 'send' ? <Send start={over.start} onClose={close}/> : over.is === 'give' ? <GiveNft nft={over.nft} onClose={close}/> : over.is === 'receive' ? <Receive start={over.net} onClose={close}/> : over.is === 'words' ? <Backup onClose={close}/> : over.is === 'look' ? <Looks onBack={close}/> : <Site onBack={close}/>;
  return <>{tab === 'home' ? <Home head={head} onGive={nft => setOver({ is: 'give', nft })} onSend={h => setOver({ is: 'send', ...(h ? { start: { net: h.chain, coin: h.coin } } : {}) })} onReceive={net => setOver({ is: 'receive', net })} onSwap={(chain, coin) => { setSwap(chain ? { chain, coin, n: Date.now() } : undefined); setTab('swap'); }} onWords={words}/> : tab === 'swap' ? <Swap key={swap?.n ?? 0} head={head} start={swap}/> : tab === 'activity' ? <Activity head={head}/> : <Settings head={head} onWords={words} onLook={() => setOver({ is: 'look' })} onSite={() => setOver({ is: 'site' })}/>}
    <nav className="x-bar" aria-label="Pages">{TABS.map(([t, name, icon]) => <button type="button" key={t} aria-current={t === tab ? 'page' : undefined} onClick={() => { if (t !== 'swap') setSwap(undefined); setTab(t); }}><Icon name={icon} size={21}/>{name}{t === 'activity' && moving && <i className="x-dot"/>}</button>)}</nav></>;
}
function App() {
  const { phase, me, look, ask, broken } = session.use(), { list } = asks.use(), [enter, setEnter] = useState<'new' | 'old' | null>(() => location.hash === '#new' ? 'new' : location.hash === '#old' ? 'old' : null), [where, setWhere] = useState<Where>('home');
  useEffect(() => { document.documentElement.dataset.look = look; }, [look]); useEffect(() => { if (phase !== 'welcome') setEnter(null); }, [phase]);
  useEffect(() => { if (phase !== 'open') return; let on = true; void recall().then(() => { if (on) { void refreshAll(); void settleOpen(); } }); const again = setInterval(() => { if (!document.hidden) { void refreshAll(); void settleOpen(); } }, 45_000); return () => { on = false; clearInterval(again); }; }, [phase, me?.evm]);
  // A window for a question that has nothing to ask any more, and no wallet to show, is closed again.
  useEffect(() => { if (ASKING && phase === 'welcome') window.close(); }, [phase]);
  const light: Where = phase === 'welcome' ? enter ? 'page' : 'welcome' : phase !== 'open' ? 'lock' : ask ? 'lock' : ASKING ? 'page' : where;
  return <><Glow look={look} where={light}/><div className={`x-frame${inTab() ? ' x-pane' : ''}`}>{broken ? <Page title="402" center><Note tone="down">{broken}</Note></Page> : phase === 'welcome' ? enter === 'new' ? <Create onBack={() => setEnter(null)}/> : enter === 'old' ? <Restore onBack={() => setEnter(null)}/> : <Welcome onNew={() => setEnter('new')} onOld={() => setEnter('old')}/> : phase === 'locked' ? <Lock note={ASKING && list.length ? 'Unlock it to answer our website.' : undefined}/> : phase === 'open' ? <><div className="x-layer" data-under={!!ask}>{ASKING ? <Asked/> : <Open onWhere={setWhere}/>}</div>{ask && <div className="x-layer"><Approve ask={ask}/></div>}</> : null}</div></>;
}
const root = createRoot(document.getElementById('app')!);
void (async () => { follow(); await Promise.all([start(), listen(), listenSites()]); keepInStep(); void loadLive(); for (const e of ['pointerdown', 'keydown', 'wheel']) addEventListener(e, touch, { passive: true, capture: true }); setInterval(late, 4000); flushSync(() => root.render(<App/>)); })();
