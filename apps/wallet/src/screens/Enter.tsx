// The way in: a new wallet, a wallet from its words, or the lock.
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';
import Animated, { Easing, FadeIn, FadeInDown, FadeOut, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fromWords, isWord, newEntropy, suggest } from '../core/phrase';
import { wipe } from '../core/device';
import { isPin, PIN_LENGTH, weakPin } from '../core/vault';
import { phone } from '../state/phone';
import { useNoScreenshots } from '../state/screen-guard';
import { make, remove, session, unlockByBio, unlockByPin } from '../state/session';
import { Icon, Mark, Name, type IconName } from '../ui/icons';
import { Block, Button, buzz, Chip, Flat, gloss, Notice, Page, Sheet, Touch, Txt } from '../ui/kit';
import { Glass, Tile, Tiles } from '../ui/light';
import { useColours } from '../ui/theme';
import { bioName, PinPad } from './Pin';

function useBack(run: () => void) { const now = useRef(run); now.current = run; useEffect(() => { const s = BackHandler.addEventListener('hardwareBackPress', () => { now.current(); return true; }); return () => s.remove(); }, []); }
export function Welcome({ onNew, onOld }: { onNew: () => void; onOld: () => void }) {
  const c = useColours(), pad = useSafeAreaInsets(), shift = useSharedValue(0);
  // The plain zero of "402" opens into the mark, rests, and closes again.
  useEffect(() => { shift.value = withDelay(500, withRepeat(withSequence(withTiming(1, { duration: 900, easing: Easing.bezier(.2, .9, .2, 1) }), withDelay(4200, withTiming(0, { duration: 700, easing: Easing.inOut(Easing.cubic) })), withDelay(700, withTiming(0, { duration: 1 }))), -1)); }, [shift]);
  return <View style={{ flex: 1, paddingTop: pad.top + 18, paddingBottom: pad.bottom + 18, paddingHorizontal: 22 }}>
    <Name height={25} ink={c.ink} dark={c.dark}/>
    <View style={{ flex: 1, justifyContent: 'center', gap: 22, paddingBottom: 110 }}><Animated.View entering={FadeIn.duration(700)} style={{ marginLeft: -8 }}><Mark size={132} dark={c.dark} shift={shift}/></Animated.View>
      <Animated.View entering={FadeInDown.delay(180).duration(600)} style={{ gap: 14 }}><Txt size={39} weight="extra" accessibilityRole="header" style={{ letterSpacing: -.8 }}>Your agentic wallet</Txt></Animated.View></View>
    <Animated.View entering={FadeInDown.delay(320).duration(600)} style={{ gap: 11 }}><Button kind="main" title="Create a new wallet" onPress={onNew}/><Button title="I already have one" onPress={onOld}/></Animated.View>
  </View>;
}
const Point = ({ icon, title, children }: { icon: IconName; title: string; children: string }) => { const c = useColours(); return <View style={{ flexDirection: 'row', gap: 15 }}><View style={[{ width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' }, gloss(c)]}><Icon name={icon} size={21} color={c.accent}/></View><View style={{ flex: 1, gap: 2 }}><Txt size={16} weight="semi">{title}</Txt><Txt size={14.5} tone="quiet">{children}</Txt></View></View>; };
/** Chooses a PIN twice, then offers the face or finger, then makes the wallet. */
function Setup({ entropy, written, onBack }: { entropy: () => Uint8Array; written: boolean; onBack: () => void }) {
  const { bio } = session.use(), [first, setFirst] = useState<string | null>(null), [pin, setPin] = useState<string | null>(null), [problem, setProblem] = useState<string | null>(null), [busy, setBusy] = useState(false), pad = useSafeAreaInsets(); useBack(() => { if (!busy) back(); });
  const back = () => { if (first && !pin) setFirst(null); else if (pin) { setPin(null); setFirst(null); } else onBack(); };
  async function finish(chosen: string, withBio: boolean) { setBusy(true); setProblem(null); await new Promise(done => setTimeout(done, 40)); const bytes = entropy(); try { await make(bytes, chosen, written, withBio); buzz('good'); } catch (error) { setBusy(false); setProblem((error as Error).message); throw error; } finally { wipe(bytes); } }
  return <View style={{ flex: 1, paddingTop: pad.top + 12, paddingBottom: pad.bottom + 16 }}><View style={{ paddingHorizontal: 18 }}>{!busy && <Flat icon="back" label="Back" onPress={back}/>}</View>
    {pin && bio ? <View style={{ flex: 1, paddingHorizontal: 22, justifyContent: 'space-between' }}><View style={{ flex: 1, justifyContent: 'center', gap: 16, paddingBottom: 120 }}><Icon name={bio} size={66} color="#5b9fe8" weight={1.2}/><Txt size={28} weight="wide" accessibilityRole="header">{bio === 'face' ? 'Use your face?' : 'Use your finger?'}</Txt><Txt size={16} tone="quiet">{`Open the wallet and confirm payments with ${bioName(bio)}. Your PIN always works too.`}</Txt>{problem && <Notice tone="down">{problem}</Notice>}</View>
      <View style={{ gap: 11 }}><Button kind="main" title={bio === 'face' ? 'Yes, use my face' : 'Yes, use my finger'} busy={busy} onPress={() => void finish(pin, true).catch(() => {})}/><Button title="Only the PIN" disabled={busy} onPress={() => void finish(pin, false).catch(() => {})}/></View></View>
      : first ? <PinPad key="again" title="Type it once more" sub="So there is no typing mistake." onPin={async p => { if (p !== first) { setFirst(null); throw new Error('That was a different PIN. Choose again.'); } if (bio) setPin(p); else await finish(p, false); }}/>
        : <PinPad key="first" title={`Choose a ${PIN_LENGTH}-digit PIN`} sub="It protects the wallet on this phone. Nobody can reset it for you." onPin={async p => { if (!isPin(p) || weakPin(p)) throw new Error('That PIN is easy to guess. Choose another one.'); setFirst(p); }}/>}</View>;
}
export function Create({ onBack }: { onBack: () => void }) {
  const [ready, setReady] = useState(false), pad = useSafeAreaInsets(); useBack(() => { if (!ready) onBack(); });
  if (ready) return <Setup entropy={() => newEntropy(phone)} written={false} onBack={() => setReady(false)}/>;
  return <View style={{ flex: 1, paddingTop: pad.top + 12, paddingBottom: pad.bottom + 18, paddingHorizontal: 22 }}><Flat icon="back" label="Back" onPress={onBack}/>
    <View style={{ flex: 1, justifyContent: 'center', gap: 24, paddingBottom: 40 }}><Txt size={32} weight="wide" accessibilityRole="header">You are the bank now</Txt><Glass kind="pane" round={28} style={{ padding: 18, gap: 22 }}><Point icon="words" title="12 words are your wallet">You get them after choosing a PIN. Whoever has them has your coins.</Point><Point icon="lock" title="They stay on this phone">We never see them, so we cannot give them back to you.</Point><Point icon="warn" title="Nobody should ever ask for them">Not us, not a support chat, not a website. If somebody does, it is a thief.</Point></Glass></View>
    <Button kind="main" title="Choose a PIN" onPress={() => setReady(true)}/></View>;
}

const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
/** Words are typed on the app's own keys, because a keyboard app could remember or send them. */
export function Restore({ onBack }: { onBack: () => void }) {
  useNoScreenshots('words'); const c = useColours(), pad = useSafeAreaInsets(), [count, setCount] = useState<12 | 24>(12), [words, setWords] = useState<string[]>([]), [typed, setTyped] = useState(''), [problem, setProblem] = useState<string | null>(null), [good, setGood] = useState<string[] | null>(null);
  const hints = useMemo(() => suggest(typed), [typed]), full = words.length === count; useBack(() => { if (!good) onBack(); });
  const add = (w: string) => { if (words.length < count) { setWords([...words, w]); setTyped(''); setProblem(null); } }, press = (k: string) => { if (full) return; const next = typed + k; if (!suggest(next, 1).length) { buzz('bad'); return; } setProblem(null); const left = suggest(next, 2); if (next.length >= 4 && left.length === 1) add(left[0]!); else setTyped(next); }, erase = () => { setProblem(null); if (typed) setTyped(typed.slice(0, -1)); else if (words.length) { setTyped(words.at(-1)!.slice(0, -1)); setWords(words.slice(0, -1)); } };
  const check = () => { try { wipe(fromWords(words)); setGood(words); } catch (error) { buzz('bad'); setProblem((error as Error).message); } };
  if (good) return <Setup entropy={() => fromWords(good)} written onBack={() => setGood(null)}/>;
  const wide = count === 24;
  return <View style={{ flex: 1, paddingTop: pad.top + 12, paddingBottom: pad.bottom + 10 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18 }}><Flat icon="back" label="Back" onPress={onBack}/><View style={{ flexDirection: 'row', gap: 7 }}>{([12, 24] as const).map(n => <Chip key={n} title={`${n} words`} on={count === n} onPress={() => { setCount(n); setWords(words.slice(0, n)); }}/>)}</View></View>
    <View style={{ flex: 1, paddingHorizontal: 18, paddingTop: 16, gap: 12 }}><Txt size={25} weight="wide" accessibilityRole="header">Type your words</Txt>
      <Glass kind="pane" round={22} style={{ padding: 9, flexDirection: 'row', flexWrap: 'wrap' }}>{Array.from({ length: count }, (_, i) => { const now = i === words.length, text = words[i] ?? (now ? typed : ''); return <View key={i} style={{ width: wide ? '25%' : '33.333%', padding: 3 }}><View style={{ height: wide ? 32 : 42, borderRadius: 11, paddingHorizontal: wide ? 6 : 9, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: c.field, borderWidth: 1, borderColor: now ? c.accent : 'transparent' }}><Txt size={wide ? 9.5 : 11.5} tone="muted" digits maxFontSizeMultiplier={1}>{i + 1}</Txt><Txt size={wide ? 11.5 : 14} weight="medium" lines={1} maxFontSizeMultiplier={1}>{text}</Txt></View></View>; })}</Glass>
      {problem ? <Notice tone="down">{problem}</Notice> : <Txt size={13.5} tone="quiet">{full ? 'All words are in. Check them once more.' : `Word ${words.length + 1} of ${count}. We use our own keys, so no keyboard app can read along.`}</Txt>}</View>
    {full ? <View style={{ paddingHorizontal: 18, gap: 10 }}><Button kind="main" title="Open my wallet" onPress={check}/><Button title="Change the last word" onPress={erase}/></View> : <View style={{ paddingHorizontal: 6, gap: 7 }}>
      <Tiles style={{ height: 44, flexDirection: 'row', gap: 7, paddingHorizontal: 8 }}>{hints.map(w => <Touch key={w} onPress={() => add(w)} label={w} style={{ flex: 1 }}><Tile kind={w === typed ? 'chosen' : 'tile'} round={15} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><Txt size={14.5} weight="semi" lines={1} maxFontSizeMultiplier={1.05}>{w}</Txt></Tile></Touch>)}</Tiles>
      <Tiles style={{ gap: 7 }}>{ROWS.map((row, r) => <View key={row} style={{ flexDirection: 'row', justifyContent: 'center' }}>{[...row].map(k => <Touch key={k} onPress={() => press(k)} label={k} scale={.9} style={{ width: '10%' }}><Tile round={13} style={{ height: 50, marginHorizontal: 2.5, alignItems: 'center', justifyContent: 'center' }}><Txt size={20} weight="medium" maxFontSizeMultiplier={1}>{k}</Txt></Tile></Touch>)}{r === 2 && <Touch onPress={erase} label="Erase" style={{ width: '15%' }}><View style={{ height: 50, alignItems: 'center', justifyContent: 'center' }}><Icon name="erase" size={25} color={c.ink}/></View></Touch>}</View>)}</Tiles></View>}
  </View>;
}
export { isWord };

export function Lock() {
  const c = useColours(), { bio, bioOn, covered } = session.use(), pad = useSafeAreaInsets(), shift = useSharedValue(0), [forgot, setForgot] = useState(false), [sure, setSure] = useState(false), trying = useRef(false), usable = bioOn ? bio : null;
  const open = async (run: () => Promise<void>) => { shift.value = withTiming(.5, { duration: 260 }); try { await run(); } catch (error) { shift.value = withTiming(0, { duration: 260 }); throw error; } };
  const byBio = () => { if (trying.current) return; trying.current = true; void open(unlockByBio).catch(() => {}).finally(() => { trying.current = false; }); };
  const auto = useRef(false); useEffect(() => { if (usable && !covered && !auto.current) { auto.current = true; const t = setTimeout(byBio, 350); return () => clearTimeout(t); } }, [usable, covered]);
  return <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(160)} style={{ flex: 1, paddingTop: pad.top + 10, paddingBottom: pad.bottom + 10 }}>
    <PinPad guarded title="Welcome back" sub="Enter your PIN" bio={usable} onBio={byBio} onPin={pin => open(() => unlockByPin(pin))} head={<View style={{ marginBottom: 6 }}><Mark size={84} dark={c.dark} shift={shift}/></View>} foot={<Touch onPress={() => setForgot(true)} label="Forgot your PIN?" hit={8}><Glass kind="button" round={20} style={{ height: 40, justifyContent: 'center', paddingHorizontal: 18 }}><Txt size={14.5} weight="medium">Forgot your PIN?</Txt></Glass></Touch>}/>
    {forgot && <Sheet title="Forgot your PIN?" full={false} onClose={() => { setForgot(false); setSure(false); }} fixed={sure ? <><Button title="Yes, remove it from this phone" tone="down" onPress={() => void remove()}/><Button kind="main" title="Keep it" onPress={() => { setSure(false); setForgot(false); }}/></> : <><Button title="I have my words" onPress={() => setSure(true)}/><Button kind="main" title="Try my PIN again" onPress={() => setForgot(false)}/></>}><View style={{ paddingHorizontal: 18, gap: 12 }}>{sure ? <><Txt size={16} weight="semi">Do you really have all your words?</Txt><Txt tone="quiet">This removes the wallet from this phone. Without the words, your coins are gone for good. Nobody can bring them back, and neither can we.</Txt></> : <Txt tone="quiet">Nobody can reset your PIN, and that is what keeps thieves out. With your recovery words you can remove the wallet here and open it again with a new PIN. Your coins stay where they are.</Txt>}</View></Sheet>}
  </Animated.View>;
}
export { Block, Page };
