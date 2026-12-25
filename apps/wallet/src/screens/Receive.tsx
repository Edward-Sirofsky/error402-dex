import * as Clipboard from 'expo-clipboard';
import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useState } from 'react';
import { Share, View, useWindowDimensions } from 'react-native';
import type { Coin } from '../../../../packages/markets/src/types';
import { ENGINES, worth } from '../../../../packages/wallet-check/src/live/engines';
import { money, owner } from '../state/money';
import { session } from '../state/session';
import { groups } from '../net/address';
import { dollars, nice, readAmount } from '../net/amount';
import { addressOn, ETHEREUM_COINS, INFO, NETS, ZKSYS_COINS, type Net } from '../net/networks';
import { requestLink } from '../net/request';
import { Mark, NetIcon, Qr } from '../ui/icons';
import { Button, buzz, Chip, CoinIcon, Keys, Notice, Page, Sheet, Txt } from '../ui/kit';

/** Level Q still reads with a quarter of it covered, which leaves room for the logo in the middle. */
export function qrCells(text: string): boolean[][] { const q = qrcode(0, 'Q'); q.addData(text); q.make(); const n = q.getModuleCount(); return Array.from({ length: n + 4 }, (_, y) => Array.from({ length: n + 4 }, (_, x) => x > 1 && y > 1 && x < n + 2 && y < n + 2 && q.isDark(y - 2, x - 2))); }
/** A whole address in groups of four, with both ends in bold because people compare those first. */
export function AddressText({ address, size = 16 }: { address: string; size?: number }) { return <View accessible accessibilityLabel={address} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 9, rowGap: 3 }}>{groups(address).map((g, i, all) => { const end = i < 2 || i >= all.length - 2; return <Txt key={i} size={size} weight={end ? 'bold' : 'medium'} tone={end ? 'ink' : 'quiet'} digits maxFontSizeMultiplier={1.1}>{g}</Txt>; })}</View>; }
const FOR: Record<Net, string> = {
  bitcoin: 'For Bitcoin only. A payment usually needs about ten minutes to be confirmed.', ethereum: 'For ETH and coins on Ethereum. Coins from another network will not show up here.', solana: 'For SOL and coins on Solana only.',
  avalanche: 'For AVAX and coins on Avalanche C-Chain. Coins from another network will not show up here.', zksys: 'Test network. Only for test coins, which are worth nothing.',
};
/** What people usually ask for on a network, and then what is in the wallet anyway. */
function useCoins(net: Net): Coin[] {
  const m = money.use(), first = net === 'bitcoin' ? [INFO.bitcoin.coin] : net === 'ethereum' ? ETHEREUM_COINS.slice(0, 3) : net === 'zksys' ? ZKSYS_COINS : ENGINES[net].first.slice(0, 3); return [...first, ...m[net].list.map(h => h.coin).filter(c => c.verified && !first.some(f => f.id === c.id))].slice(0, 9).map(c => m[net].list.find(h => h.coin.id === c.id)?.coin ?? c);
}
function AskFor({ net, onSet, onBack, onClose }: { net: Net; onSet: (coin: Coin, amount: bigint) => void; onBack: () => void; onClose: () => void }) {
  const list = useCoins(net), [coin, setCoin] = useState(list[0]!), [typed, setTyped] = useState(''), amount = readAmount(typed, coin.decimals), value = amount && coin.price ? worth(coin, amount) : null;
  const press = (k: string) => setTyped(t => k === 'erase' ? t.slice(0, -1) : k === '.' ? t.includes('.') ? t : `${t || '0'}.` : t === '0' ? k : (t.split('.')[1]?.length ?? 0) >= coin.decimals || t.length > 20 ? t : t + k);
  return <Sheet title="Ask for an amount" onBack={onBack} onClose={onClose} fixed={<Button kind="main" title="Show the code" disabled={!amount} onPress={() => { if (amount) onSet(coin, amount); }}/>}><View style={{ flex: 1, justifyContent: 'space-between', paddingHorizontal: 18 }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{list.map(c => <Chip key={c.id} title={c.symbol} on={c.id === coin.id} lead={<CoinIcon coin={c} size={20}/>} onPress={() => { setCoin(c); setTyped(''); }}/>)}</View>
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 7 }}><Txt size={52} weight="wide" center lines={1} adjustsFontSizeToFit digits tone={typed ? 'ink' : 'muted'}>{typed || '0'}</Txt><Txt size={16} tone="muted" digits>{value !== null ? `${coin.symbol}, about ${dollars(value)}` : coin.symbol}</Txt></View><Keys dot onKey={press}/></View></Sheet>;
}
export function Receive({ onClose, start = 'bitcoin' }: { onClose: () => void; start?: Net }) {
  const [net, setNet] = useState<Net>(start), [copied, setCopied] = useState(false), [asking, setAsking] = useState(false), [want, setWant] = useState<{ coin: Coin; amount: bigint } | null>(null), { written } = session.use(), address = addressOn(owner(), net), code = want ? requestLink(net, address, want.coin, want.amount) : address, cells = useMemo(() => qrCells(code), [code]), size = Math.min(236, useWindowDimensions().width - 140);
  useEffect(() => { if (!copied) return; const t = setTimeout(() => setCopied(false), 1800); return () => clearTimeout(t); }, [copied]);
  if (asking) return <AskFor net={net} onBack={() => setAsking(false)} onClose={onClose} onSet={(coin, amount) => { setWant({ coin, amount }); setAsking(false); }}/>;
  return <Sheet title="Receive" onClose={onClose} fixed={<View style={{ flexDirection: 'row', gap: 10 }}><View style={{ flex: 1.25 }}><Button kind="main" icon="copy" title="Copy address" {...(copied ? { done: 'Copied' } : {})} onPress={() => { void Clipboard.setStringAsync(address).then(() => { buzz('good'); setCopied(true); }); }}/></View><View style={{ flex: 1 }}><Button icon="share" title="Share" onPress={() => { void Share.share({ message: want ? `${nice(want.amount, want.coin.decimals)} ${want.coin.symbol} on ${INFO[net].name} to ${address}\n\n${code}` : address }).catch(() => {}); }}/></View></View>}>
    <Page><View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>{NETS.map(n => <Chip key={n} title={INFO[n].name} on={net === n} lead={<NetIcon net={n}/>} onPress={() => { setNet(n); setCopied(false); setWant(null); }}/>)}</View>
      {want && <View style={{ alignItems: 'center', gap: 3 }}><Txt size={29} weight="wide" center lines={1} adjustsFontSizeToFit digits>{`${nice(want.amount, want.coin.decimals)} ${want.coin.symbol}`}</Txt><Txt size={14} tone="quiet" center>Most wallets that scan this fill in the amount by themselves.</Txt></View>}
      <View accessible accessibilityLabel={want ? `QR code that asks for ${nice(want.amount, want.coin.decimals)} ${want.coin.symbol}` : `QR code of your ${INFO[net].name} address`} style={{ alignSelf: 'center', padding: 12, borderRadius: 28, backgroundColor: '#fff', marginVertical: 4 }}><Qr cells={cells} size={size}/><View style={{ position: 'absolute', left: 12 + size / 2 - 22, top: 12 + size / 2 - 22, width: 44, height: 44, borderRadius: 13, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}><Mark size={35} dark={false}/></View></View>
      <AddressText address={address}/>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}><Chip icon="plus" title={want ? 'Change the amount' : 'Ask for an amount'} onPress={() => setAsking(true)}/>{want && <Chip icon="close" title="Any amount" onPress={() => setWant(null)}/>}</View>
      <Txt size={14} tone={INFO[net].test ? 'warn' : 'quiet'} center>{FOR[net]}</Txt>
      {!written && <Notice tone="warn">Write down your recovery words before you receive a larger amount. Without them, a lost phone means lost coins.</Notice>}</Page></Sheet>;
}
