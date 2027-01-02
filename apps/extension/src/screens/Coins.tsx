// Choosing a coin, with a clear warning for the ones nobody has checked.
import { useEffect, useState } from 'react';
import type { ChainId, Coin } from '../../../../packages/markets/src/types';
import { ENGINES, worth } from '../../../../packages/wallet-check/src/live/engines';
import { readAddress } from '../../../wallet/src/net/address';
import { dollars, nice, price } from '../../../wallet/src/net/amount';
import { INFO, type Net } from '../../../wallet/src/net/networks';
import { addCoin, holdings, lookUp, money, refresh, type Holding } from '../../../wallet/src/state/money';
import { CoinIcon, NetIcon } from '../ui/icons';
import { Address, Btn, Chip, Field, Group, List, Main, Note, Page, Row } from '../ui/kit';

export function CoinLine({ holding: h, onClick, hide }: { holding: Holding; onClick?: () => void; hide?: boolean }) {
  const value = worth(h.coin, h.amount), change = h.coin.change, { test, name } = INFO[h.chain], none = h.coin.price === null;
  return <Row onClick={onClick} lead={<CoinIcon coin={h.coin} net={h.chain}/>} title={h.coin.symbol} sub={test ? 'Test coin, worth nothing' : !h.coin.verified ? 'Not checked by anybody' : h.coin.native ? name : `${h.coin.name} on ${name}`} end={hide ? '••••' : none ? nice(h.amount, h.coin.decimals) : dollars(value)} endSub={hide ? '••' : none ? test ? undefined : 'No price' : change === null ? nice(h.amount, h.coin.decimals) : `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`} subTone={hide || none || change === null ? '' : change >= 0 ? 'up' : 'down'}/>;
}
const Unchecked = ({ net, coin, list, onUse, onBack, use }: { net: Net; coin: Coin; list: string; onUse: () => void; onBack: () => void; use: string }) => <Page title="Do you know this coin?" onBack={onBack} foot={<><Btn down title={use} onClick={onUse}/><Main title="Go back" onClick={onBack}/></>}><div className="x-hero" style={{ gap: 10 }}><CoinIcon coin={coin} size={58} net={net}/><strong style={{ fontSize: 20 }}>{coin.symbol}</strong></div><p className="quiet">Anybody can make a coin and give it any name. This one is not on {list} list of checked coins, so it could be worthless or impossible to sell.</p><div className="x-pane" style={{ padding: 15 }}><Address address={coin.id}/></div><Note tone="warn">Compare this address with the project’s own website first.</Note></Page>;
const Empty = ({ children }: { children: string }) => <p className="muted mid" style={{ padding: '40px 20px' }}>{children}</p>;
/** The coins in the wallet, for sending. */
export function PickMine({ onPick, onBack }: { onPick: (net: Net, coin: Coin) => void; onBack: () => void }) {
  const m = money.use(), [text, setText] = useState(''), query = text.trim().toLowerCase(), all = holdings(m), list = all.filter(h => !query || `${h.coin.symbol} ${h.coin.name} ${INFO[h.chain].name} ${h.coin.id}`.toLowerCase().includes(query));
  return <Page title="Send which coin?" onBack={onBack}>{all.length > 5 && <Field label="Search your coins" value={text} onChange={setText} placeholder="Search your coins" maxLength={60} autoFocus/>}{list.length ? <List>{list.map(h => <CoinLine key={h.chain + h.coin.id} holding={h} onClick={() => onPick(h.chain, h.coin)}/>)}</List> : <Empty>{query ? 'You have no coin with that name.' : 'There are no coins in this wallet yet. Press Receive to get some.'}</Empty>}</Page>;
}
/** Any coin on one network, for swapping. */
export function PickSwap({ title, chain, onPick, onBack }: { title: string; chain: ChainId; onPick: (coin: Coin) => void; onBack: () => void }) {
  const m = money.use(), engine = ENGINES[chain], [text, setText] = useState(''), [found, setFound] = useState<{ for: string; list: Coin[] | null; error?: string }>({ for: '', list: [] }), [risky, setRisky] = useState<Coin | null>(null), query = text.trim();
  useEffect(() => { if (!query) return; let alive = true; const t = setTimeout(() => engine.search(query).then(list => { if (alive) setFound({ for: query, list }); }, error => { if (alive) setFound({ for: query, list: null, error: (error as Error).message }); }), 300); return () => { alive = false; clearTimeout(t); }; }, [query, engine]);
  const first = m[chain].list.filter(h => !query || `${h.coin.symbol} ${h.coin.name} ${h.coin.id}`.toLowerCase().includes(query.toLowerCase())), rest = (query ? found.for === query ? found.list ?? [] : [] : (m.coins[chain].length ? m.coins[chain] : engine.first).filter(c => !engine.quiet.includes(c.id))).filter(c => !first.some(h => h.coin.id === c.id)), choose = (c: Coin) => c.verified ? onPick(c) : setRisky(c);
  if (risky) return <Unchecked net={chain} coin={risky} list={`${engine.router.name}’s`} use="Use it anyway" onUse={() => onPick(risky)} onBack={() => setRisky(null)}/>;
  return <Page title={title} onBack={onBack}><Field label="Search coins" value={text} onChange={setText} placeholder="Name or address" maxLength={60} autoFocus/>{first.length > 0 && <><Group>In your wallet</Group><List>{first.map(h => <CoinLine key={h.coin.id} holding={h} onClick={() => choose(h.coin)}/>)}</List></>}
    {rest.length > 0 && <><Group>{`On ${INFO[chain].name}`}</Group><List>{rest.map(c => <Row key={c.id} lead={<CoinIcon coin={c}/>} title={c.symbol} sub={c.verified ? c.name : 'Not checked by anybody'} end={c.price ? price(c.price) : ''} onClick={() => choose(c)}/>)}</List></>}{!first.length && !rest.length && <Empty>{found.for !== query ? 'Searching…' : found.error ?? 'Nothing found. Paste the coin’s address to be sure.'}</Empty>}</Page>;
}
const BY_HAND = ['ethereum', 'avalanche', 'solana', 'zksys'] as const;
/** Shows a coin that is on no list. It changes nothing on the network, only what this wallet looks for. */
export function AddCoin({ onBack }: { onBack: () => void }) {
  const [net, setNet] = useState<(typeof BY_HAND)[number]>('ethereum'), [text, setText] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), [coin, setCoin] = useState<Coin | null>(null), add = (c: Coin) => { addCoin(net, c); void refresh(net); onBack(); };
  const look = async () => { setProblem(null); const read = net === 'solana' ? { address: text.trim(), problem: null } : readAddress(text, net); if (!read.address) { setProblem(read.problem); return; } setBusy(true); try { const c = await lookUp(net, read.address); if (c.verified) add(c); else setCoin(c); } catch (error) { setProblem((error as Error).message); } finally { setBusy(false); } };
  if (coin) return <Unchecked net={net} coin={coin} list="our" use="Show it in my wallet" onUse={() => add(coin)} onBack={() => setCoin(null)}/>;
  return <Page title="Add a coin" onBack={onBack} foot={<Main title="Look it up" busy={busy} disabled={!text.trim()} onClick={() => void look()}/>}><p className="quiet">Known coins show up by themselves. For any other coin, paste its contract address from the project’s own website.</p><div className="x-chips">{BY_HAND.map(n => <Chip key={n} title={INFO[n].name} lead={<NetIcon net={n}/>} on={n === net} onClick={() => { setNet(n); setProblem(null); }}/>)}</div><Field long label="Address of the coin" value={text} onChange={t => { setText(t); setProblem(null); }} placeholder="Address of the coin" maxLength={60}/>{problem && <Note tone="down">{problem}</Note>}</Page>;
}
