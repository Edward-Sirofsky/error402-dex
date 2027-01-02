import { useEffect, useMemo, useState } from 'react';
import type { Coin } from '../../../../packages/markets/src/types';
import { ENGINES, worth } from '../../../../packages/wallet-check/src/live/engines';
import { dollars, nice, readAmount } from '../../../wallet/src/net/amount';
import { addressOn, ETHEREUM_COINS, INFO, NETS, ZKSYS_COINS, type Net } from '../../../wallet/src/net/networks';
import { FOR, qrCells } from '../../../wallet/src/net/receive';
import { requestLink } from '../../../wallet/src/net/request';
import { money, owner } from '../../../wallet/src/state/money';
import { session } from '../wallet/session';
import { CoinIcon, Mark, NetIcon } from '../ui/icons';
import { Address, asAmount, Big, Btn, Chip, copy, fit, Main, Note, Page, useFonts } from '../ui/kit';
/** What people usually ask for on a network, and then what is in the wallet anyway. */
function useCoins(net: Net): Coin[] { const m = money.use(), first = net === 'bitcoin' ? [INFO.bitcoin.coin] : net === 'ethereum' ? ETHEREUM_COINS.slice(0, 3) : net === 'zksys' ? ZKSYS_COINS : ENGINES[net].first.slice(0, 3); return [...first, ...m[net].list.map(h => h.coin).filter(c => c.verified && !first.some(f => f.id === c.id))].slice(0, 9).map(c => m[net].list.find(h => h.coin.id === c.id)?.coin ?? c); }
const Qr = ({ cells, size }: { cells: boolean[][]; size: number }) => { const n = cells.length; let d = ''; cells.forEach((row, y) => row.forEach((on, x) => { if (on) d += `M${x} ${y}h1v1h-1z`; })); return <svg width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" aria-hidden="true"><path d={d} fill="#071222"/></svg>; };
function AskFor({ net, onSet, onBack }: { net: Net; onSet: (coin: Coin, amount: bigint) => void; onBack: () => void }) {
  const list = useCoins(net), [coin, setCoin] = useState(list[0]!), [typed, setTyped] = useState(''), amount = readAmount(typed, coin.decimals), value = amount && coin.price ? worth(coin, amount) : null; useFonts();
  return <form style={{ display: 'contents' }} onSubmit={e => { e.preventDefault(); if (amount) onSet(coin, amount); }}><Page title="Ask for an amount" onBack={onBack} foot={<Main type="submit" title="Show the code" disabled={!amount}/>}><div className="x-chips">{list.map(c => <Chip key={c.id} title={c.symbol} on={c.id === coin.id} lead={<CoinIcon coin={c} size={20}/>} onClick={() => { setCoin(c); setTyped(''); }}/>)}</div><div className="x-hero" style={{ paddingTop: 70 }}><input className="x-big wide num" style={{ fontSize: fit(typed, 52, 330), height: 68 }} inputMode="decimal" autoFocus autoComplete="off" aria-label={`Amount in ${coin.symbol}`} placeholder="0" value={typed} onChange={e => setTyped(asAmount(e.target.value, coin.decimals, typed))}/><p className="muted num">{value !== null ? `${coin.symbol}, about ${dollars(value)}` : coin.symbol}</p></div></Page></form>;
}
export function Receive({ onClose, start = 'bitcoin' }: { onClose: () => void; start?: Net | undefined }) {
  const [net, setNet] = useState<Net>(start), [copied, setCopied] = useState(false), [asking, setAsking] = useState(false), [want, setWant] = useState<{ coin: Coin; amount: bigint } | null>(null), { written } = session.use(), address = addressOn(owner(), net), code = want ? requestLink(net, address, want.coin, want.amount) : address, cells = useMemo(() => qrCells(code), [code]);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1800); return () => clearTimeout(t); }, [copied]);
  if (asking) return <AskFor net={net} onBack={() => setAsking(false)} onSet={(coin, amount) => { setWant({ coin, amount }); setAsking(false); }}/>;
  return <Page title="Receive" onBack={onClose} foot={<><div className="x-two"><Btn title={want ? 'Any amount' : 'Set an amount'} onClick={() => { if (want) setWant(null); else setAsking(true); }}/><Main icon="copy" title={want ? 'Copy link' : 'Copy'} {...(copied ? { done: 'Copied' } : {})} onClick={() => void copy(code).then(setCopied)}/></div></>}><div className="x-chips mid">{NETS.map(n => <Chip key={n} title={INFO[n].name} on={net === n} lead={<NetIcon net={n}/>} onClick={() => { setNet(n); setCopied(false); setWant(null); }}/>)}</div>
    <div className="x-pane" style={{ padding: '16px 14px 15px', display: 'flex', flexDirection: 'column', gap: 12 }}><div className="x-qr" role="img" aria-label={want ? `QR code that asks for ${nice(want.amount, want.coin.decimals)} ${want.coin.symbol}` : `QR code of your ${INFO[net].name} address`}><Qr cells={cells} size={want ? 146 : 168}/><Mark size={42}/></div>{want && <div className="mid"><Big size={25} text={`${nice(want.amount, want.coin.decimals)} ${want.coin.symbol}`}/></div>}<Address address={address}/><p className={`small mid ${INFO[net].test ? 'warn' : 'quiet'}`}>{want ? 'Most wallets that scan this fill in the amount.' : FOR[net]}</p></div>
    {!written && <Note tone="warn">Write down your recovery words before you receive a larger amount.</Note>}</Page>;
}
