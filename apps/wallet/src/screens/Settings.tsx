import Constants from 'expo-constants';
import { useState } from 'react';
import { Linking, View } from 'react-native';
import { forgetMoney } from '../state/money';
import { clearLog } from '../state/log';
import { forget, LOCK_CHOICES, lock, remove, session, setLockAfter, turnOffBio, turnOnBio, vault, withOwner } from '../state/session';
import { short } from '../net/address';
import { INFO } from '../net/networks';
import { link } from '../state/linked';
import { Ball, Mark, NetIcon } from '../ui/icons';
import { Block, Button, buzz, Chip, Flat, Notice, Page, Row, Sheet, Toggle, Txt } from '../ui/kit';
import { useColours } from '../ui/theme';
import { AddCoin } from './Coins';
import { PinPad } from './Pin';

const wait = (ms: number) => ms ? `After ${ms / 60_000} ${ms === 60_000 ? 'minute' : 'minutes'}` : 'At once';
export function Settings({ onClose, onWords, onLook, onLink }: { onClose: () => void; onWords: () => void; onLook: () => void; onLink: () => void }) {
  const s = session.use(), { at } = link.state.use(), c = useColours(), [page, setPage] = useState<'main' | 'pin' | 'saved' | 'about' | 'remove' | 'coin'>('main'), [problem, setProblem] = useState<string | null>(null), back = () => setPage('main');
  const face = async () => { setProblem(null); try { if (s.bioOn) await turnOffBio(); else await withOwner(s.bio === 'face' ? 'Turn on your face' : 'Turn on your finger', false, key => turnOnBio(async () => key.slice())); } catch (error) { if ((error as { kind?: string }).kind !== 'closed') setProblem('Your phone did not allow it. Your PIN still works.'); } };
  if (page === 'pin') return <NewPin onDone={back} onClose={onClose}/>;
  if (page === 'coin') return <AddCoin onClose={back}/>;
  if (page === 'saved') return <Sheet title="Saved addresses" onBack={back} onClose={onClose}><Page>{s.saved.length ? <Block>{s.saved.map((a, i) => <Row key={a.chain + a.address} lead={<NetIcon net={a.chain} size={28}/>} title={a.name} sub={`${short(a.address)} on ${INFO[a.chain].name}`} last={i === s.saved.length - 1} right={<Flat icon="trash" label={`Remove ${a.name}`} onPress={() => forget(a)}/>}/>)}</Block> : <Txt tone="quiet" center style={{ paddingTop: 40 }}>After you send something, you can save the address with a name.</Txt>}</Page></Sheet>;
  if (page === 'about') return <Sheet title="About 402" onBack={back} onClose={onClose}><Page><View style={{ alignItems: 'center', gap: 10, paddingVertical: 16 }}><Mark size={88} dark={c.dark}/><Txt size={19} weight="bold">402 by error402</Txt><Txt tone="muted">{`Version ${Constants.expoConfig?.version ?? '1.0.0'}`}</Txt></View>
    <Block style={{ padding: 16, gap: 10 }}><Txt size={14.5} tone="quiet">Only you hold the keys. Your words and PIN never leave this phone, and we have no copy of them.</Txt><Txt size={14.5} tone="quiet">To show balances and send payments, the app asks public services of each network. They see your public addresses and your internet address, like with any wallet. There is no tracking and no account.</Txt></Block>
    <Block><Row title="Website" icon="out" onPress={() => void Linking.openURL('https://beta.error402.io')}/><Row title="Source code" sub="Anybody can check how it works" icon="out" last onPress={() => void Linking.openURL('https://github.com/Edward-Sirofsky/error402-dex')}/></Block>
    <Txt size={13} tone="muted" center>Prices from KyberSwap, Jupiter and DefiLlama. Fonts: Inter and Anybody, under the SIL Open Font License.</Txt></Page></Sheet>;
  if (page === 'remove') return <Sheet title="Remove this wallet" onBack={back} onClose={onClose} fixed={<><Button title="Remove it from this phone" tone="down" onPress={() => void withOwner('Remove this wallet', false, async () => {}).then(async () => { await remove(); clearLog(); forgetMoney(); }, () => {})}/><Button kind="main" title="Keep it" onPress={back}/></>}><Page center><Txt size={26} weight="wide">Do you have your words?</Txt><Txt size={16} tone="quiet">This only removes the wallet from this phone. Your coins stay on the networks, and your recovery words open them again.</Txt>{!s.written && <Notice tone="down">You have not written down your words yet. If you remove the wallet now, everything in it is lost for good.</Notice>}{!s.written && <Button title="Write them down first" icon="words" onPress={onWords}/>}</Page></Sheet>;
  return <Sheet title="Settings" onClose={onClose}><Page>
    <Txt size={14} weight="semi" tone="muted">Security</Txt>
    <Block><Row title="Recovery words" sub={s.written ? 'Written down' : 'Not written down yet'} icon="words" {...(s.written ? {} : { tone: 'warn' as const })} onPress={onWords}/><Row title="Change PIN" icon="lock" onPress={() => setPage('pin')} last={!s.bio}/>{s.bio && <Row title={s.bio === 'face' ? 'Use my face' : 'Use my finger'} sub="To open the wallet and confirm payments" icon={s.bio} last right={<Toggle on={s.bioOn} label={s.bio === 'face' ? 'Use my face' : 'Use my finger'} onPress={() => void face()}/>}/>}</Block>
    {problem && <Notice tone="down">{problem}</Notice>}
    <Block style={{ padding: 16, gap: 12 }}><Txt weight="medium">Lock when I leave the app</Txt><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{LOCK_CHOICES.map(ms => <Chip key={ms} title={wait(ms)} on={s.lockAfter === ms} onPress={() => setLockAfter(ms)}/>)}</View></Block>
    <Txt size={14} weight="semi" tone="muted">Wallet</Txt>
    <Block><Row title="Look" sub={s.look === 'dark' ? 'Dark' : s.look === 'light' ? 'White' : 'Ember'} lead={<View style={{ width: 40, alignItems: 'center' }}><Ball look={s.look} size={28}/></View>} onPress={onLook}/><Row title="Our website" sub={at === 'on' ? 'Connected' : 'Use this wallet on your computer'} icon="link" onPress={onLink}/><Row title="Saved addresses" icon="people" onPress={() => setPage('saved')}/><Row title="Add a coin" sub="For coins that do not show up by themselves" icon="plus" onPress={() => setPage('coin')}/><Row title="About 402" icon="info" last onPress={() => setPage('about')}/></Block>
    <Block><Row title="Lock now" icon="lock" onPress={() => { onClose(); lock(); }}/><Row title="Remove this wallet" icon="trash" tone="down" last onPress={() => setPage('remove')}/></Block></Page></Sheet>;
}
/** The old PIN or the finger first, and then the new one twice. */
function NewPin({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [first, setFirst] = useState<string | null>(null);
  return <Sheet title="Change PIN" onBack={onDone} onClose={onClose}><View style={{ flex: 1, paddingBottom: 26 }}>{first ? <PinPad key="again" title="Type it once more" onPin={async pin => { if (pin !== first) { setFirst(null); throw new Error('That was a different PIN. Choose again.'); } await withOwner('Change your PIN', false, key => vault.changePin(key, pin)); buzz('good'); onDone(); }}/> : <PinPad key="first" title="Choose a new PIN" onPin={async pin => { vault.check(pin); setFirst(pin); }}/>}</View></Sheet>;
}
