// What this wallet sent and swapped, and what became of it.
import { useEffect } from 'react';
import { Linking, View } from 'react-native';
import { log, settleOpen, type Entry } from '../state/log';
import { refresh } from '../state/money';
import { INFO } from '../net/networks';
import { Icon, NetIcon } from '../ui/icons';
import { Page, Row, Sheet, Txt } from '../ui/kit';
import { Glass } from '../ui/light';
import { useColours } from '../ui/theme';

const SAID: Record<Entry['state'], { text: string; tone: 'muted' | 'up' | 'down' | 'warn' }> = { waiting: { text: 'On its way', tone: 'warn' }, done: { text: 'Done', tone: 'up' }, failed: { text: 'Not sent', tone: 'down' }, never: { text: 'Never arrived', tone: 'down' }, unclear: { text: 'Look it up', tone: 'warn' } };
const dayOf = (at: number) => { const d = new Date(at), today = new Date(), days = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000); return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(d.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) }); };
export function Activity({ onClose }: { onClose: () => void }) {
  const c = useColours(), { list } = log.use(), open = list.some(e => e.state === 'waiting');
  useEffect(() => { const look = () => void settleOpen().then(changed => { if (changed) for (const n of new Set(list.map(e => e.chain))) void refresh(n); }); look(); if (!open) return; const t = setInterval(look, 6000); return () => clearInterval(t); }, [open]);
  const days = new Map<string, Entry[]>(); for (const e of list) { const d = dayOf(e.at); days.set(d, [...(days.get(d) ?? []), e]); }
  return <Sheet title="Activity" onClose={onClose}><Page>{list.length ? [...days].map(([day, entries]) => <View key={day} style={{ gap: 9 }}><Txt size={14} weight="semi" tone="quiet">{day}</Txt><Glass kind="pane" round={24}>{entries.map((e, i) => <Row key={e.id} title={e.title} sub={e.detail} last={i === entries.length - 1} onPress={() => void Linking.openURL(INFO[e.chain].tx(e.id))}
    lead={<View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: c.press, alignItems: 'center', justifyContent: 'center' }}><Icon name={e.kind === 'swap' ? 'swap' : 'send'} size={19} color={c.ink}/><View style={{ position: 'absolute', right: -4, bottom: -4 }}><NetIcon net={e.chain} size={18} ring={c.sheet}/></View></View>} right={<Txt size={13.5} weight="medium" tone={SAID[e.state].tone}>{SAID[e.state].text}</Txt>}/>)}</Glass></View>)
    : <View style={{ paddingTop: 90, alignItems: 'center', gap: 10 }}><Icon name="clock" size={44} color={c.muted} weight={1.3}/><Txt size={19} weight="bold" center>Nothing here yet</Txt><Txt tone="quiet" center>Payments and swaps you make with this phone show up here.</Txt></View>}
    {list.length > 0 && <Txt size={13} tone="muted" center>Money you received shows up in your balance. This list stays on this phone.</Txt>}</Page></Sheet>;
}
