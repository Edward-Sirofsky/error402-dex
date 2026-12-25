// The one place where the owner says yes. Payments show the web's own code for it: 402, Payment Required.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import { session, vault, type Ask } from '../state/session';
import { Name, Mark } from '../ui/icons';
import { Sheet, Txt } from '../ui/kit';
import { useColours } from '../ui/theme';
import { PinPad } from './Pin';

export function Approve({ ask }: { ask: Ask }) {
  const c = useColours(), { bio, bioOn } = session.use(), usable = bioOn ? bio : null, trying = useRef(false), [closed, setClosed] = useState(false), shift = useSharedValue(0);
  const byBio = () => { if (trying.current) return; trying.current = true; void vault.keyByBio(ask.why).then(key => { shift.value = withTiming(1, { duration: 200 }); ask.done(key); }, () => setClosed(true)).finally(() => { trying.current = false; }); };
  useEffect(() => { if (!usable) return; const t = setTimeout(byBio, 260); return () => clearTimeout(t); }, []);
  return <Sheet title={ask.pay ? 'Confirm payment' : 'Is it you?'} onClose={ask.closed}><View style={{ flex: 1, paddingBottom: 26 }}><PinPad guarded title={ask.why} sub={usable && !closed ? 'Waiting for you. You can also type your PIN.' : 'Enter your PIN'} bio={usable} onBio={byBio} onPin={async pin => { const key = await vault.keyByPin(pin); ask.done(key); }}
    head={ask.pay ? <View style={{ alignItems: 'center', gap: 9, marginBottom: 12 }}><Name height={46} ink={c.ink} dark={c.dark}/><Txt size={14} weight="medium" tone="muted">Payment Required</Txt></View> : <View style={{ marginBottom: 8 }}><Mark size={70} dark={c.dark} shift={shift}/></View>}/></View></Sheet>;
}
