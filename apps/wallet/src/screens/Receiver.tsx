// Choosing who gets it. Sending coins and giving an NFT away use the same parts.
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { View } from 'react-native';
import { short } from '../net/address';
import { INFO } from '../net/networks';
import { careful, placeholder, type Receiver } from '../state/receiver';
import { save } from '../state/session';
import { Icon, NetIcon } from '../ui/icons';
import { Block, Button, Chip, Field, Flat, gloss, Notice, Row, Txt } from '../ui/kit';
import { useColours } from '../ui/theme';
import { AddressText } from './Receive';

export function Who({ r, text, put, onScan, onPick, verb = 'pay' }: { r: Receiver; text: string; put: (text: string) => void; onScan: () => void; onPick: (address: string) => void; verb?: string }) {
  const { net, to, list } = r;
  return <><View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><NetIcon net={net} size={20}/><Txt size={15} tone="quiet" style={{ flex: 1 }}>{`Who gets it? They need an address on ${INFO[net].name}.`}</Txt></View><Field value={text} onChange={put} placeholder={placeholder(net)} multiline maxLength={700} right={<View style={{ flexDirection: 'row', gap: 6 }}>{text ? <Flat icon="close" label="Clear" onPress={() => put('')}/> : <><Chip title="Paste" onPress={() => { void Clipboard.getStringAsync().then(put); }}/><Flat icon="scan" label="Scan a QR code" onPress={onScan}/></>}</View>}/>
    {r.read?.problem && <Notice tone="down">{r.read.problem}</Notice>}{to && <Block style={{ padding: 16, gap: 9 }}><Txt size={14} tone="muted" center>{r.name ?? (r.own ? 'This is your own address' : `Compare it with the person you ${verb}`)}</Txt><AddressText address={to}/></Block>}
    {!text && list.length > 0 && <><Txt size={14} weight="semi" tone="muted">Saved</Txt><Block>{list.map((s, i) => <Row key={s.chain + s.address} icon="people" title={s.name} sub={short(s.address)} last={i === list.length - 1} onPress={() => onPick(s.address)}/>)}</Block></>}</>;
}
export function Careful({ r, warn }: { r: Receiver; warn: 'program' | 'new' | null }) { const w = careful(r, warn); return w && <Notice tone={w.tone}>{w.text}</Notice>; }
/** The owner says that they compared the address. */
export function Compared({ on, onPress }: { on: boolean; onPress: () => void }) { const c = useColours(); return <View style={[{ borderRadius: 20 }, gloss(c), { backgroundColor: c.ember ? 'rgba(18,10,6,.86)' : c.dark ? 'rgba(10,14,23,.86)' : 'rgba(255,255,255,.88)' }]}><Row last lead={<View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: on ? c.accent : c.muted, backgroundColor: on ? c.on : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{on && <Icon name="check" size={17} color="#fff" weight={2.6}/>}</View>} title="I compared the whole address" right={<View/>} onPress={onPress}/></View>; }
/** Offers to remember a new receiver by name. */
export function Remember({ r }: { r: Receiver }) {
  const [keep, setKeep] = useState<string | null>(null), { to, net } = r, store = () => { if (to && keep?.trim()) { save({ chain: net, address: to, name: keep.trim() }); setKeep('saved'); } };
  if (!to || r.name || r.own) return null;
  return keep === null ? <Button title="Save this address" icon="people" onPress={() => setKeep('')}/> : <Field autoFocus value={keep} onChange={setKeep} placeholder="Name, for example Savings" maxLength={24} autoCapitalize="sentences" onSubmitEditing={store} right={<Chip title="Save" disabled={!keep.trim()} onPress={store}/>}/>;
}
