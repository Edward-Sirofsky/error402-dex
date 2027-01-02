// The wallet itself: what it is worth, what is in it, and the three things people do with it.
import { useState } from 'react';
import type { ChainId, Coin } from '../../../../packages/markets/src/types';
import { dollars } from '../../../wallet/src/net/amount';
import { INFO, NETS, SWAPS, type Net } from '../../../wallet/src/net/networks';
import { holdings, money, refreshAll, total, type Holding } from '../../../wallet/src/state/money';
import { kept } from '../../../wallet/src/state/store';
import { session } from '../wallet/session';
import { Icon, NetIcon, type IconName } from '../ui/icons';
import { Btn, fit, List, Main, Note, Page, Row, useFonts } from '../ui/kit';
import type { Nft } from '../../../wallet/src/net/nfts';
import { nfts, shelves } from '../../../wallet/src/state/nfts';
import { CoinPage } from './Coin';
import { CoinLine } from './Coins';
import { HiddenNfts, NftPage, NftShelf } from './Nfts';
const Act = ({ icon, title, onClick }: { icon: IconName; title: string; onClick: () => void }) => <button type="button" className="x-act" onClick={onClick}><Icon name={icon} size={22}/>{title}</button>;
/** Coins or NFTs. The wallet opens where its owner left it. */
const Switch = ({ on, onChange }: { on: 'coins' | 'nfts'; onChange: (on: 'coins' | 'nfts') => void }) => <div className="x-well x-seg" role="tablist" aria-label="What to show" data-at={on}>{([['coins', 'Coins'], ['nfts', 'NFTs']] as const).map(([id, name]) => <button type="button" key={id} role="tab" aria-selected={on === id} onClick={() => onChange(id)}>{name}</button>)}</div>;
export function Home({ head, onGive, onSend, onReceive, onSwap, onWords }: { head: React.ReactNode; onGive: (n: Nft) => void; onSend: (h?: Holding) => void; onReceive: (net?: Net) => void; onSwap: (chain?: ChainId, coin?: Coin) => void; onWords: () => void }) {
  const m = money.use(), { written } = session.use(), [hide, setHide] = useState(() => kept.read('hide', false)), [open, setOpen] = useState<Holding | null>(null), [shelf, setShelf] = useState<'coins' | 'nfts'>(() => kept.read('shelf', 'coins', v => v === 'coins' || v === 'nfts')), [piece, setPiece] = useState<Nft | null>(null), [junk, setJunk] = useState(false), all = shelves(nfts.use()); useFonts();
  const list = holdings(m), sum = total(m), loaded = NETS.every(n => m[n].at || m[n].error), failed = NETS.filter(n => m[n].error), hidden = m.solana.hidden, text = dollars(sum), [whole, part] = text.startsWith('<') ? [text] : text.split('.'), shown = !loaded ? '$…' : hide ? '$••••' : whole!;
  // The coin on its page follows the wallet, so it never shows an old amount.
  const now = open && (list.find(h => h.chain === open.chain && h.coin.id === open.coin.id) ?? open);
  if (now) return <CoinPage net={now.chain} coin={now.coin} amount={now.amount} onBack={() => setOpen(null)} actions={<div className="x-two"><Btn title="Send" onClick={() => onSend(now)}/><Btn title="Receive" onClick={() => onReceive(now.chain)}/>{(SWAPS as Net[]).includes(now.chain) && <Main title="Swap" onClick={() => onSwap(now.chain as ChainId, now.coin)}/>}</div>}/>;
  if (piece) return <NftPage key={piece.key} nft={[...all.shown, ...all.hidden].find(n => n.key === piece.key) ?? piece} onBack={() => setPiece(null)} onSend={() => onGive(piece)}/>;
  if (junk) return <HiddenNfts onBack={() => setJunk(false)} onOpen={setPiece}/>;
  return <Page nav head={head}>
    <button type="button" className="x-balance" aria-label={hide ? 'Show your balance' : `Your balance is ${dollars(sum)}. Press to hide it`} onClick={() => { kept.write('hide', !hide); setHide(!hide); }}><span className="quiet medium">Your balance</span><span className="wide num" style={{ fontSize: fit(shown + (loaded && !hide && part ? '.0' : ''), 46, 330) }}>{shown}{loaded && !hide && part && <small>.{part}</small>}</span></button>
    <div className="x-acts"><Act icon="send" title="Send" onClick={() => onSend()}/><Act icon="receive" title="Receive" onClick={() => onReceive()}/><Act icon="swap" title="Swap" onClick={() => onSwap()}/></div>
    {!written && <button type="button" className="x-pane x-lit x-row" onClick={onWords}><span className="warn"><Icon name="words" size={24}/></span><span className="t"><strong>Write down your recovery words</strong><small>Without them, lost means lost.</small></span><Icon name="next" size={16}/></button>}
    <Switch on={shelf} onChange={s => { kept.write('shelf', s); setShelf(s); }}/>
    {shelf === 'nfts' ? <NftShelf onOpen={setPiece} onHidden={() => setJunk(true)} onReceive={onReceive}/> : <>
    {failed.length > 0 && failed.length < NETS.length && loaded && <Note tone="warn">{`${failed.map(n => INFO[n].name).join(' and ')} did not answer. Those balances may be missing or old.`}</Note>}
    {list.length ? <List>{list.map(h => <CoinLine key={h.chain + h.coin.id} holding={h} hide={hide} onClick={() => setOpen(h)}/>)}</List>
      : failed.length === NETS.length ? <div className="x-pane" style={{ padding: 18, display: 'grid', gap: 11 }}><strong>No connection</strong><p className="quiet">Your coins are safe. They are on the networks, not in this browser.</p><Btn title="Try again" icon="refresh" onClick={() => void refreshAll()}/></div>
      : loaded ? <List>{NETS.map(n => <Row key={n} lead={<NetIcon net={n} size={40}/>} title={INFO[n].name} sub={INFO[n].coin.symbol} end={<span className="muted">{hide ? '••••' : '0'}</span>} onClick={() => onReceive(n)}/>)}</List> : <div className="x-pane mid quiet" style={{ padding: '56px 0' }}>Looking for your coins</div>}
    {hidden > 0 && <p className="small quiet mid">{`${hidden} unknown ${hidden === 1 ? 'coin is' : 'coins are'} hidden, because strangers send fake coins to many wallets.`}</p>}</>}
  </Page>;
}
