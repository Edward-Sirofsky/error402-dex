// Choosing a coin, with a clear warning for the ones nobody has checked.
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { ChainId, Coin } from '../../../../packages/markets/src/types';
import { ENGINES, worth } from '../../../../packages/wallet-check/src/live/engines';
import { addCoin, holdings, lookUp, money, refresh, type Holding } from '../state/money';
import { readAddress } from '../net/address';
import { dollars, nice, price } from '../net/amount';
import { INFO, type Net } from '../net/networks';
import { NetIcon } from '../ui/icons';
import { Block, Button, Chip, CoinIcon, Field, Notice, Page, Row, Sheet, Txt } from '../ui/kit';
import { AddressText } from './Receive';

export function CoinLine({ holding: h, onPress, last, hide }: { holding: Holding; onPress?: () => void; last?: boolean; hide?: boolean }) {
  const value = worth(h.coin, h.amount), change = h.coin.change, { test, name } = INFO[h.chain], none = h.coin.price === null;
  return <Row lead={<CoinIcon coin={h.coin} net={h.chain}/>} title={h.coin.symbol} sub={test ? 'Test coin, worth nothing' : !h.coin.verified ? 'Not checked by anybody' : h.coin.native ? name : `${h.coin.name} on ${name}`} last={last} onPress={onPress} right={<View style={{ alignItems: 'flex-end' }}><Txt weight="semi" digits>{hide ? '••••' : none ? nice(h.amount, h.coin.decimals) : dollars(value)}</Txt><Txt size={13} tone={hide || none || change === null ? 'muted' : change >= 0 ? 'up' : 'down'} digits>{hide ? '••' : none ? test ? '' : 'No price' : change === null ? nice(h.amount, h.coin.decimals) : `${change >= 0 ? '+' : ''}${change.toFixed(2)}%`}</Txt></View>}/>;
}
const Unchecked = ({ net, coin, list, onUse, onBack, onClose, use }: { net: Net; coin: Coin; list: string; onUse: () => void; onBack: () => void; onClose: () => void; use: string }) => <Sheet title="Do you know this coin?" onBack={onBack} onClose={onClose} fixed={<><Button title={use} tone="down" onPress={onUse}/><Button kind="main" title="Go back" onPress={onBack}/></>}><Page><View style={{ alignItems: 'center', gap: 12, paddingVertical: 10 }}><CoinIcon coin={coin} size={66} net={net}/><Txt size={22} weight="bold">{coin.symbol}</Txt></View><Txt tone="quiet">{`Anybody can make a coin and give it any name. This one is not on ${list} list of checked coins, so it could be worthless or impossible to sell.`}</Txt><Block style={{ padding: 16 }}><AddressText address={coin.id} size={15}/></Block><Notice tone="warn">Compare this address with the project’s own website first.</Notice></Page></Sheet>;

/** The coins in the wallet, for sending. */
export function PickMine({ title, only, onPick, onClose }: { title: string; /** The networks that an address can be on. */ only?: Net[]; onPick: (net: Net, coin: Coin) => void; onClose: () => void }) {
  const m = money.use(), [text, setText] = useState(''), query = text.trim().toLowerCase(), all = holdings(m).filter(h => !only || only.includes(h.chain)), list = all.filter(h => !query || `${h.coin.symbol} ${h.coin.name} ${INFO[h.chain].name} ${h.coin.id}`.toLowerCase().includes(query));
  return <Sheet title={title} onClose={onClose}>{all.length > 5 && <View style={{ paddingHorizontal: 18, paddingBottom: 12 }}><Field value={text} onChange={setText} placeholder="Search your coins" maxLength={60}/></View>}<Page>{list.length ? <Block>{list.map((h, i) => <CoinLine key={h.chain + h.coin.id} holding={h} last={i === list.length - 1} onPress={() => onPick(h.chain, h.coin)}/>)}</Block> : <Txt tone="muted" center style={{ paddingTop: 40 }}>{query ? 'You have no coin with that name.' : only ? `You have no coins on ${only.map(n => INFO[n].name).join(', ')} yet.` : 'There are no coins in this wallet yet. Press Receive to get some.'}</Txt>}</Page></Sheet>;
}
/** Any coin on one network, for swapping. */
export function PickSwap({ title, chain, onPick, onClose }: { title: string; chain: ChainId; onPick: (coin: Coin) => void; onClose: () => void }) {
  const m = money.use(), engine = ENGINES[chain], [text, setText] = useState(''), [found, setFound] = useState<{ for: string; list: Coin[] | null; error?: string }>({ for: '', list: [] }), [risky, setRisky] = useState<Coin | null>(null), query = text.trim();
  useEffect(() => { if (!query) return; let alive = true; const t = setTimeout(() => engine.search(query).then(list => { if (alive) setFound({ for: query, list }); }, error => { if (alive) setFound({ for: query, list: null, error: (error as Error).message }); }), 300); return () => { alive = false; clearTimeout(t); }; }, [query, engine]);
  const first = m[chain].list.filter(h => !query || `${h.coin.symbol} ${h.coin.name} ${h.coin.id}`.toLowerCase().includes(query.toLowerCase())), rest = (query ? found.for === query ? found.list ?? [] : [] : (m.coins[chain].length ? m.coins[chain] : engine.first).filter(c => !engine.quiet.includes(c.id))).filter(c => !first.some(h => h.coin.id === c.id)), choose = (c: Coin) => c.verified ? onPick(c) : setRisky(c);
  if (risky) return <Unchecked net={chain} coin={risky} list={`${engine.router.name}’s`} use="Use it anyway" onUse={() => onPick(risky)} onBack={() => setRisky(null)} onClose={onClose}/>;
  return <Sheet title={title} onClose={onClose}><View style={{ paddingHorizontal: 18, paddingBottom: 12 }}><Field value={text} onChange={setText} placeholder="Name or address" maxLength={60}/></View>
    <Page>{first.length > 0 && <><Txt size={14} weight="semi" tone="muted">In your wallet</Txt><Block>{first.map((h, i) => <CoinLine key={h.coin.id} holding={h} last={i === first.length - 1} onPress={() => choose(h.coin)}/>)}</Block></>}
      {rest.length > 0 && <><Txt size={14} weight="semi" tone="muted">{`On ${INFO[chain].name}`}</Txt><Block>{rest.map((c, i) => <Row key={c.id} lead={<CoinIcon coin={c}/>} title={c.symbol} sub={c.verified ? c.name : 'Not checked by anybody'} last={i === rest.length - 1} onPress={() => choose(c)} right={<Txt size={14} tone="muted" digits>{c.price ? price(c.price) : ''}</Txt>}/>)}</Block></>}
      {!first.length && !rest.length && <Txt tone="muted" center style={{ paddingTop: 40 }}>{found.for !== query ? 'Searching…' : found.error ?? 'Nothing found. Paste the coin’s address to be sure.'}</Txt>}</Page></Sheet>;
}
const BY_HAND = ['ethereum', 'avalanche', 'solana', 'zksys'] as const;
/** Shows a coin that is on no list. It changes nothing on the network, only what this phone looks for. */
export function AddCoin({ onClose }: { onClose: () => void }) {
  const [net, setNet] = useState<(typeof BY_HAND)[number]>('ethereum'), [text, setText] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), [coin, setCoin] = useState<Coin | null>(null), add = (c: Coin) => { addCoin(net, c); void refresh(net); onClose(); };
  // A coin on Solana has an address that belongs to no wallet, so only its shape can be checked there.
  const look = async () => { setProblem(null); const read = net === 'solana' ? { address: text.trim(), problem: null } : readAddress(text, net); if (!read.address) { setProblem(read.problem); return; } setBusy(true); try { const c = await lookUp(net, read.address); if (c.verified) add(c); else setCoin(c); } catch (error) { setProblem((error as Error).message); } finally { setBusy(false); } };
  if (coin) return <Unchecked net={net} coin={coin} list="our" use="Show it in my wallet" onUse={() => add(coin)} onBack={() => setCoin(null)} onClose={onClose}/>;
  return <Sheet title="Add a coin" onClose={onClose} fixed={<Button kind="main" title="Look it up" busy={busy} disabled={!text.trim()} onPress={() => void look()}/>}><Page><Txt size={15} tone="quiet">Known coins show up by themselves. For any other coin, paste its contract address from the project’s own website.</Txt><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{BY_HAND.map(n => <Chip key={n} title={INFO[n].name} lead={<NetIcon net={n}/>} on={n === net} onPress={() => { setNet(n); setProblem(null); }}/>)}</View>
    <Field value={text} onChange={t => { setText(t); setProblem(null); }} placeholder="Address of the coin" multiline maxLength={60} right={<Chip title="Paste" onPress={() => { void Clipboard.getStringAsync().then(t => setText(t.trim().slice(0, 60))); }}/>}/>{problem && <Notice tone="down">{problem}</Notice>}</Page></Sheet>;
}
