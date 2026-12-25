// Showing the words, and making sure they were really written down.
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { useNoScreenshots } from '../state/screen-guard';
import { phone } from '../state/phone';
import { session, setWritten, vault, withOwner } from '../state/session';
import { WORDS } from '../core/phrase';
import { Icon, Mark } from '../ui/icons';
import { Block, Button, buzz, Notice, Page, Sheet, Touch, Txt } from '../ui/kit';
import { Tile, Tiles } from '../ui/light';
import { useColours } from '../ui/theme';

/** An even choice between n things, from the phone's own source of chance. */
const pick = (n: number): number => { const limit = 65_536 - 65_536 % n; for (;;) { const [a, b] = phone.random(2), v = a! * 256 + b!; if (v < limit) return v % n; } };
const mix = <T,>(list: T[]): T[] => { const out = [...list]; for (let i = out.length - 1; i > 0; i--) { const j = pick(i + 1); [out[i], out[j]] = [out[j]!, out[i]!]; } return out; };
export function Backup({ onClose, first }: { onClose: () => void; /** Right after the wallet was made. */ first?: boolean }) {
  useNoScreenshots('words'); const c = useColours(), { covered } = session.use(), [words, setWords] = useState<string[] | null>(null), [step, setStep] = useState<'why' | 'words' | 'check' | 'done'>('why'), [at, setAt] = useState(0), [wrong, setWrong] = useState(false), [problem, setProblem] = useState<string | null>(null);
  useEffect(() => () => setWords(null), []);
  // Out of sight as soon as the app is left. Asking for a face or finger also covers the app for a moment, before there are any words.
  useEffect(() => { if (covered && words) { setWords(null); setStep('why'); setAt(0); } }, [covered]);
  const show = async () => { setProblem(null); try { setWords(await withOwner('Show your recovery words', false, key => vault.words(key))); setStep('words'); } catch (error) { if ((error as { kind?: string }).kind !== 'closed') setProblem((error as Error).message); } };
  const quiz = useMemo(() => { if (!words) return []; const places = mix(words.map((_, i) => i)).slice(0, 3).sort((a, b) => a - b); return places.map(i => { const others = new Set<string>(); while (others.size < 5) { const w = pick(2) ? words[pick(words.length)]! : WORDS[pick(WORDS.length)]!; if (w !== words[i]) others.add(w); } return { i, options: mix([words[i]!, ...others]) }; }); }, [words]);
  const question = quiz[at], answer = (w: string) => { if (!question || !words) return; if (w !== words[question.i]) { buzz('bad'); setWrong(true); return; } setWrong(false); if (at + 1 < quiz.length) setAt(at + 1); else { buzz('good'); setWritten(); setWords(null); setStep('done'); } };
  const title = step === 'check' ? 'Check your words' : step === 'done' ? 'All set' : 'Your recovery words';
  const fixed = step === 'why' ? <><Button kind="main" icon="eye" title="Show my words" onPress={() => void show()}/>{first && <Button title="Do this later" onPress={onClose}/>}</> : step === 'words' ? <Button kind="main" title={session.get().written ? 'Done' : 'I wrote them down'} onPress={() => { if (session.get().written) { onClose(); return; } setAt(0); setStep('check'); }}/> : step === 'done' ? <Button kind="main" title="Go to my wallet" onPress={onClose}/> : undefined;
  return <Sheet title={title} onClose={onClose} {...(step === 'check' ? { onBack: () => { setWrong(false); setAt(0); setStep('words'); } } : {})} fixed={fixed}>
    <Page center={step !== 'words'}>
      {step === 'why' && <><View style={{ gap: 12 }}><Txt size={27} weight="wide">Write them on paper</Txt><Txt size={16} tone="quiet">These words open your wallet on any phone, also when this one is lost or broken.</Txt></View>
        <Block><View style={{ padding: 16, gap: 13 }}>{([['check', 'Write them by hand, in the right order'], ['check', 'Keep the paper somewhere safe at home'], ['close', 'No photo, no cloud, no chat, no email'], ['close', 'Never tell them to anybody who asks']] as const).map(([icon, text]) => <View key={text} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}><Icon name={icon} size={19} color={icon === 'check' ? c.up : c.down}/><Txt weight="medium" style={{ flex: 1 }}>{text}</Txt></View>)}</View></Block>
        {problem && <Notice tone="down">{problem}</Notice>}</>}
      {step === 'words' && words && <><Txt size={15} tone="quiet">{`Write down all ${words.length} words with their numbers. Look around first: nobody else should see them.`}</Txt>
        <Tiles style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4.5 }}>{words.map((w, i) => <View key={i} style={{ width: '50%', padding: 4.5 }}><Tile label={`Word ${i + 1}: ${w}`} round={18} style={{ height: words.length > 12 ? 42 : 54, paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 10 }}><Txt size={13} tone="muted" digits style={{ width: 19 }}>{i + 1}</Txt><Txt size={17.5} weight="semi" maxFontSizeMultiplier={1.1}>{w}</Txt></Tile></View>)}</Tiles>
        <Notice icon="lock">Screenshots are blocked here, and copying is left out on purpose. Other apps could read a copy.</Notice></>}
      {step === 'check' && question && <><View style={{ flexDirection: 'row', gap: 6 }}>{quiz.map((_, i) => <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: i < at ? '#5b9fe8' : i === at ? '#f3b14e' : c.press }}/>)}</View><View style={{ paddingVertical: 34, gap: 6 }}><Txt size={16} tone="quiet" center>Look at your paper</Txt><Txt size={38} weight="wide" center>{`What is\nword ${question.i + 1}?`}</Txt></View>
        <Tiles key={at} style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -5 }}>{question.options.map((w, i) => <Touch key={`${at}-${i}`} onPress={() => answer(w)} label={w} style={{ width: '50%', padding: 5 }}><Tile round={22} style={{ height: 74, alignItems: 'center', justifyContent: 'center' }}><Txt size={19} weight="semi">{w}</Txt></Tile></Touch>)}</Tiles>
        {wrong && <Notice tone="down">That is not the right word. Look at your paper again.</Notice>}</>}
      {step === 'done' && <View style={{ gap: 16, alignItems: 'center', paddingBottom: 40 }}><Mark size={150} dark={c.dark}/><Txt size={33} weight="wide" center style={{ marginTop: 10 }}>Your wallet is safe with you</Txt><Txt size={16.5} tone="quiet" center>Keep the paper. If this phone is ever lost, those words are the only way back.</Txt></View>}
    </Page></Sheet>;
}
