// The three looks. Ember is earned with $10,000 of real swaps or card packs, by the same count as on the website.
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { GOAL } from '../../../../packages/spending/src/rules';
import { session, setLook, type Look } from '../state/session';
import { spent, useSpent } from '../state/spent';
import { Ball, Icon } from '../ui/icons';
import { Button, Sheet, Touch, Txt } from '../ui/kit';
import { Glass } from '../ui/light';
import { useColours } from '../ui/theme';

const NAMES: Record<Look, string> = { dark: 'Dark', light: 'White', ember: 'Ember' }, whole = (n: number) => `$${Math.floor(n).toLocaleString('en-US')}`;
export function Looks({ onClose }: { onClose: () => void }) {
  const c = useColours(), { look } = session.use(), s = useSpent(), [news] = useState(s.fresh), goal = s.totals?.goal ?? GOAL, share = s.open ? 1 : Math.min(1, s.total / goal), at = useSharedValue(0), bar = useAnimatedStyle(() => ({ width: `${Math.max(at.value, .012) * 100}%` }));
  useEffect(() => { spent.looked(); void spent.check(); }, []); useEffect(() => { at.value = withDelay(260, withTiming(share, { duration: 900, easing: Easing.bezier(.2, .8, .2, 1) })); }, [share, at]);
  return <Sheet title={news ? 'You unlocked Ember' : 'Look'} full={false} onClose={onClose} fixed={<Button kind="main" title="Done" onPress={onClose}/>}><View style={{ paddingHorizontal: 18, gap: 12 }}>
    <View style={{ flexDirection: 'row', gap: 9 }}>{(['dark', 'light', 'ember'] as const).map(l => { const shut = l === 'ember' && !s.open; return <Touch key={l} disabled={shut} selected={look === l} label={shut ? 'Ember, locked' : NAMES[l]} onPress={() => setLook(l)} style={{ flex: 1 }}><Glass kind={look === l ? 'chosen' : 'button'} round={24} style={{ height: 122, alignItems: 'center', justifyContent: 'center', gap: 10 }}><View><View style={{ opacity: shut ? .55 : 1 }}><Ball look={l} size={56}/></View>{shut && <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}><Icon name="lock" size={23} color="#fff" weight={2}/></View>}</View><Txt size={14} weight="semi">{NAMES[l]}</Txt></Glass></Touch>; })}</View>
    <Glass kind="pane" round={24} style={{ padding: 16, gap: 11 }}><View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}><Txt size={24} weight="wide" digits>{s.open && !s.totals ? 'Unlocked' : whole(s.total)}</Txt>{(s.totals || !s.open) && <Txt size={14} tone="quiet" digits style={{ paddingBottom: 3 }}>{`of ${whole(goal)}`}</Txt>}</View>
      <View accessibilityRole="progressbar" accessibilityLabel="Spent so far" accessibilityValue={{ min: 0, max: goal, now: Math.min(goal, Math.floor(s.total)) }} style={{ height: 10, borderRadius: 5, backgroundColor: c.press, overflow: 'hidden' }}><Animated.View style={[{ height: 10, borderRadius: 5, backgroundColor: '#e07b2b', boxShadow: 'inset 0 -4px 5px rgba(255,214,160,.55)' }, bar]}/></View>
      <Txt size={14} tone="quiet">{s.open ? 'You earned Ember. It works on the website too, with the same wallet.' : `Spend ${whole(goal)} on swaps or card packs to unlock Ember.`}</Txt>{s.checking > 0 && <Txt size={13} tone="muted">{s.checking === 1 ? 'One swap is still being checked.' : `${s.checking} swaps are still being checked.`}</Txt>}</Glass></View></Sheet>;
}
