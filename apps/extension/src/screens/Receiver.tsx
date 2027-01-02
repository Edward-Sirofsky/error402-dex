// Who gets it: the same page, the same checks and the same warnings, whether coins or an NFT are sent.
import { useState } from 'react';
import { short } from '../../../wallet/src/net/address';
import { INFO } from '../../../wallet/src/net/networks';
import { careful, placeholder, type Receiver } from '../../../wallet/src/state/receiver';
import { save } from '../wallet/session';
import { NetIcon } from '../ui/icons';
import { Address, Btn, Chip, Field, Group, List, Main, Note, Page, Round, Row } from '../ui/kit';

export function To({ title, r, text, put, onBack, onNext, onPick, busy, problem }: { title: string; r: Receiver; text: string; put: (text: string) => void; onBack: () => void; onNext: () => void; onPick: (address: string) => void; busy?: boolean; problem?: string | null }) {
  const { net, to, list } = r;
  return <Page title={title} onBack={onBack} foot={<Main title="Continue" busy={!!busy} disabled={!to} onClick={onNext}/>}>
    <p className="quiet" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '0 3px' }}><NetIcon net={net} size={20}/>{`They need an address on ${INFO[net].name}.`}</p><Field long autoFocus label="Address" value={text} onChange={put} placeholder={placeholder(net)} maxLength={700} right={text ? <Round icon="close" label="Clear" onClick={() => put('')}/> : undefined}/>
    {r.read?.problem && <Note tone="down">{r.read.problem}</Note>}{problem && <Note tone="down">{problem}</Note>}{to && <div className="x-pane" style={{ padding: 14, display: 'grid', gap: 7 }}><p className="small muted mid">{r.name ?? (r.own ? 'This is your own address' : 'Compare it with the person you send to')}</p><Address address={to}/></div>}
    {!text && list.length > 0 && <><Group>Saved</Group><List>{list.map(s => <Row key={s.chain + s.address} icon="people" title={s.name} sub={short(s.address)} onClick={() => onPick(s.address)}/>)}</List></>}</Page>;
}
export function Careful({ r, warn }: { r: Receiver; warn: 'program' | 'new' | null }) { const w = careful(r, warn); return w && <Note tone={w.tone}>{w.text}</Note>; }
/** Offers to remember a new receiver by name. */
export function Remember({ r }: { r: Receiver }) {
  const [keep, setKeep] = useState<string | null>(null), { to, net } = r, store = () => { if (to && keep?.trim()) { save({ chain: net, address: to, name: keep.trim() }); setKeep('saved'); } };
  if (!to || r.name || r.own) return null;
  return keep === null ? <Btn title="Save this address" icon="people" onClick={() => setKeep('')}/> : <form onSubmit={e => { e.preventDefault(); store(); }}><Field autoFocus label="Name" value={keep} onChange={setKeep} placeholder="Name, for example Savings" maxLength={24} right={<Chip title="Save" disabled={!keep.trim()} onClick={store}/>}/></form>;
}
