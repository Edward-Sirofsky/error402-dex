// How a payment or swap ended when it did not simply work. What works is told by the button itself, on the page it was pressed.
import { useEffect } from 'react';
import { View } from 'react-native';
import { useSharedValue, withTiming } from 'react-native-reanimated';
import { Icon, Mark } from '../ui/icons';
import { Button, Sheet, Txt } from '../ui/kit';
import { useColours } from '../ui/theme';
export function Outcome({ title, big, text, onClose, link, again }: { title: string; big?: string; text?: string; onClose: () => void; link?: () => void; again?: () => void }) {
  const c = useColours(), shift = useSharedValue(1); useEffect(() => { shift.value = withTiming(0, { duration: 500 }); }, [shift]);
  return <Sheet title={title} onClose={onClose} fixed={<>{again && <Button kind="main" title="Look at it again" onPress={again}/>}{link && <Button icon="out" title="See it on the network" onPress={link}/>}{!again && <Button kind="main" title="Done" onPress={onClose}/>}</>}>
    <View accessibilityLiveRegion="polite" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 13, paddingHorizontal: 26 }}><Mark size={116} dark={c.dark} shift={shift}/>
      {big ? <Txt size={33} weight="wide" center lines={2} adjustsFontSizeToFit digits>{big}</Txt> : null}{text ? <Txt size={16} center>{text}</Txt> : null}</View></Sheet>;
}
/** The web's own code for it, crossed out: it has been paid. */
export function Paid({ by = 'Paid' }: { by?: string }) { const c = useColours(); return <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}><Txt size={14} tone="muted" style={{ textDecorationLine: 'line-through' }}>402 Payment Required</Txt><Icon name="check" size={17} color={c.up} weight={2.2}/><Txt size={14} weight="semi" tone="up">{by}</Txt></View>; }
