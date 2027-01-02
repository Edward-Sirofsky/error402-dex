// What this wallet sent and swapped, and what became of it.
import { useEffect } from 'react';
import { INFO } from '../../../wallet/src/net/networks';
import { log, settleOpen, type Entry } from '../../../wallet/src/state/log';
import { refresh } from '../../../wallet/src/state/money';
import { Icon, NetIcon } from '../ui/icons';
import { Group, List, openLink, Page, Row } from '../ui/kit';
const SAID: Record<Entry['state'], { text: string; tone: string }> = { waiting: { text: 'On its way', tone: 'warn' }, done: { text: 'Done', tone: 'up' }, failed: { text: 'Not sent', tone: 'down' }, never: { text: 'Never arrived', tone: 'down' }, unclear: { text: 'Look it up', tone: 'warn' } };
const dayOf = (at: number) => { const d = new Date(at), today = new Date(), days = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000); return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', ...(d.getFullYear() === today.getFullYear() ? {} : { year: 'numeric' }) }); };
export function Activity({ head }: { head: React.ReactNode }) {
  const { list } = log.use(), open = list.some(e => e.state === 'waiting');
  useEffect(() => { const look = () => void settleOpen().then(changed => { if (changed) for (const n of new Set(list.map(e => e.chain))) void refresh(n); }); look(); if (!open) return; const t = setInterval(look, 6000); return () => clearInterval(t); }, [open]);
  const days = new Map<string, Entry[]>(); for (const e of list) { const d = dayOf(e.at); days.set(d, [...(days.get(d) ?? []), e]); }
  if (!list.length) return <Page nav center head={head}><div className="x-hero" style={{ gap: 9 }}><span className="muted"><Icon name="clock" size={44} weight={1.3}/></span><strong style={{ fontSize: 18 }}>Nothing here yet</strong><p className="quiet" style={{ maxWidth: 250 }}>Payments and swaps from this browser show up here.</p></div></Page>;
  return <Page nav head={head}>{[...days].map(([day, entries]) => [<Group key={day}>{day}</Group>, <List key={`${day}-list`}>{entries.map(e => <Row key={e.id} title={e.title} sub={e.detail} onClick={() => openLink(INFO[e.chain].tx(e.id))} lead={<span className="lead"><Icon name={e.kind === 'swap' ? 'swap' : 'send'} size={19}/><NetIcon net={e.chain} size={17}/></span>} right={<span className={`small medium ${SAID[e.state].tone}`}>{SAID[e.state].text}</span>}/>)}</List>])}<p className="small muted mid">Money you received shows up in your balance. This list stays in this browser.</p></Page>;
}
