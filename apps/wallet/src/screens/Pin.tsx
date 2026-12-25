// Typing the PIN: six lights and the app's own keys.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { WalletError, type Bio } from '../core/device';
import { PIN_LENGTH } from '../core/vault';
import { session, vault } from '../state/session';
import { useNoScreenshots } from '../state/screen-guard';
import { Icon } from '../ui/icons';
import { feel } from '../ui/feel';
import { buzz, Keys, Touch, Txt } from '../ui/kit';
import { useColours } from '../ui/theme';

const later = (ms: number) => { const s = Math.ceil(ms / 1000), m = Math.floor(s / 60); return m >= 60 ? '1 hour' : m ? `${m}:${String(s % 60).padStart(2, '0')}` : `${s} s`; };
function Dot({ on, busy, at }: { on: boolean; busy: boolean; at: number }) {
  const c = useColours(), v = useSharedValue(0), wave = useSharedValue(0); useEffect(() => { v.value = withTiming(on ? 1 : 0, { duration: 140 }); }, [on, v]);
  useEffect(() => { wave.value = busy ? withDelay(at * 90, withRepeat(withSequence(withTiming(1, { duration: 260 }), withTiming(0, { duration: 420 })), -1)) : withTiming(0, { duration: 120 }); }, [busy, at, wave]);
  const fill = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ scale: .5 + v.value * .5 }, { translateY: -6 * wave.value }] }));
  return <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: 1.5, boxShadow: on ? `0 0 14px ${at < 3 ? 'rgba(76,149,228,.8)' : 'rgba(243,177,78,.75)'}` : '0 0 1px rgba(0,0,0,0)', borderColor: c.dark ? 'rgba(226,238,255,.34)' : 'rgba(20,70,130,.36)' }}><Animated.View style={[{ position: 'absolute', left: -1.5, top: -1.5, width: 16, height: 16, borderRadius: 8, backgroundColor: at < 3 ? '#4c95e4' : '#f3b14e' }, fill]}/></View>;
}
/** `onPin` may refuse by throwing; what it says is shown and the PIN is emptied. */
export function PinPad({ title, sub, onPin, bio, onBio, head, foot, guarded }: { title: string; sub?: string; onPin: (pin: string) => Promise<void>; bio?: Bio; onBio?: () => void; head?: ReactNode; foot?: ReactNode; /** Wrong PINs are counted, so a waiting time may be running. */ guarded?: boolean }) {
  useNoScreenshots('pin'); const c = useColours(), [pin, setPin] = useState(''), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), [until, setUntil] = useState(0), [, tick] = useState(0), shake = useSharedValue(0), alive = useRef(true);
  useEffect(() => { alive.current = true; if (guarded) void vault.pause().then(ms => { if (ms && alive.current) setUntil(Date.now() + ms); }, () => {}); return () => { alive.current = false; }; }, [guarded]);
  useEffect(() => { if (!until) return; const t = setInterval(() => { if (Date.now() >= until) { void vault.pause().then(ms => setUntil(ms ? Date.now() + ms : 0)); setProblem(null); } tick(n => n + 1); }, 500); return () => clearInterval(t); }, [until]);
  const waiting = Math.max(0, until - Date.now()), move = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  async function press(key: string) {
    if (busy || waiting) return; if (key === 'erase') { setPin(p => p.slice(0, -1)); return; } if (!/^\d$/.test(key) || pin.length >= PIN_LENGTH) return; const next = pin + key; setPin(next); setProblem(null); if (next.length < PIN_LENGTH) return;
    setBusy(true); await new Promise(done => setTimeout(done, 60));
    try { await onPin(next); feel('step'); } catch (error) { if (!alive.current) return; buzz('bad'); shake.value = withSequence(...[-9, 9, -6, 6, 0].map(x => withTiming(x, { duration: 55 })) as [number, number]); const e = error as WalletError; setProblem(e.message); if (e.until) setUntil(Date.now() + e.until); }
    if (alive.current) { setPin(''); setBusy(false); }
  }
  return <View style={{ flex: 1, justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 26, width: '100%' }}>{head}<Txt size={24} weight="bold" center accessibilityRole="header" style={{ letterSpacing: -.4 }}>{title}</Txt>{sub && !problem && !waiting && <Txt size={15} tone="quiet" center>{sub}</Txt>}
      {(problem || waiting > 0) && <Txt size={15} weight="medium" tone="down" center accessibilityLiveRegion="assertive">{waiting ? `Too many wrong PINs. Try again in ${later(waiting)}.` : problem}</Txt>}
      <Animated.View accessibilityLabel={`${pin.length} of ${PIN_LENGTH} digits`} style={[{ flexDirection: 'row', gap: 15, marginTop: 14 }, move]}>{Array.from({ length: PIN_LENGTH }, (_, i) => <Dot key={i} at={i} on={i < pin.length} busy={busy}/>)}</Animated.View></View>
    <View style={{ width: '100%', paddingHorizontal: 22, opacity: waiting ? .4 : 1 }}><Keys onKey={k => void press(k)} corner={bio && onBio ? <Touch label={bio === 'face' ? 'Use your face' : 'Use your finger'} onPress={onBio} hit={10}><View style={{ width: 58, height: 58, alignItems: 'center', justifyContent: 'center' }}><Icon name={bio} size={31} color={c.accent}/></View></Touch> : undefined}/></View>{foot}
  </View>;
}
export const bioName = (bio: Bio): string => bio === 'face' ? 'your face' : 'your finger';
export { session };
