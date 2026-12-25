// One camera for everything: an address, a payment, a gift, or the code on our website's screen.
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import type { Code } from '../../../../packages/pair/src/pair';
import { link } from '../state/linked';
import { lookUp, money, owner } from '../state/money';
import { INFO, type Net } from '../net/networks';
import { coinId, readCode, wished, type Request } from '../net/request';
import { SITES } from '../net/site';
import type { Coin } from '../../../../packages/markets/src/types';
import { Mark } from '../ui/icons';
import { Block, Button, buzz, Fact, Notice, Page, Sheet, Txt } from '../ui/kit';
import { useColours } from '../ui/theme';
import { PickMine } from './Coins';
import { short } from '../net/address';
import { Scan } from './Scan';
import type { Start } from './Send';

/** The coin a payment asks for. The one in the wallet is taken first, because it also knows its price. */
async function coinOf(r: Request): Promise<Coin> { const id = coinId(r).toLowerCase(), held = money.get()[r.net].list.find(h => h.coin.id.toLowerCase() === id)?.coin; return held ?? (r.coin === null || r.net === 'bitcoin' ? INFO[r.net].coin : lookUp(r.net, r.coin)); }
type State = { at: 'scan' } | { at: 'busy' } | { at: 'problem'; text: string } | { at: 'coin'; address: string; nets: Net[] } | { at: 'connect'; code: Code };
export function Scanned({ first, onSend, onSite, onClose }: { /** A code that came from outside, for example from a link. */ first?: string; onSend: (start: Start) => void; onSite: (path: string) => void; onClose: () => void }) {
  const [state, setState] = useState<State>(first ? { at: 'busy' } : { at: 'scan' }), alive = useRef(true); useEffect(() => { alive.current = true; if (first) take(first); return () => { alive.current = false; }; }, []);
  function take(text: string) {
    const code = readCode(text, SITES); if (code.kind === 'none') { setState({ at: 'problem', text: code.problem }); return; }
    if (code.kind === 'site') { onSite(code.path); return; } if (code.kind === 'connect') { setState({ at: 'connect', code: code.code }); return; } if (code.kind === 'address') { setState({ at: 'coin', address: code.address, nets: code.nets }); return; }
    const { request: r } = code; setState({ at: 'busy' }); void coinOf(r).then(coin => { if (!alive.current) return; const amount = wished(r, coin.decimals); if (r.amount && !amount) setState({ at: 'problem', text: `The amount in this code does not fit ${coin.symbol}.` }); else onSend({ net: r.net, coin, to: r.to, ...(amount ? { amount } : {}) }); }, error => { if (alive.current) setState({ at: 'problem', text: (error as Error).message }); });
  }
  if (state.at === 'scan') return <Scan title="Scan a code" hint="Pay somebody, open a gift, or connect to our website" onText={take} onClose={onClose}/>;
  if (state.at === 'coin') return <PickMine title={`Send to ${short(state.address)}`} only={state.nets} onClose={onClose} onPick={(net, coin) => onSend({ net, coin, to: state.address })}/>;
  if (state.at === 'connect') return <Connect code={state.code} onClose={onClose}/>;
  if (state.at === 'busy') return <Sheet title="Reading the code" full={false} onClose={onClose}><View style={{ padding: 40, alignItems: 'center' }}><Txt tone="quiet">One moment…</Txt></View></Sheet>;
  return <Sheet title="This code cannot be used" full={false} onClose={onClose} fixed={<Button kind="main" title="Scan another code" onPress={() => setState({ at: 'scan' })}/>}><View style={{ paddingHorizontal: 18, paddingBottom: 6 }}><Txt size={16} tone="quiet">{state.text}</Txt></View></Sheet>;
}
/** The owner decides before the website learns anything. */
function Connect({ code, onClose }: { code: Code; onClose: () => void }) {
  const c = useColours(), [busy, setBusy] = useState(false), [problem, setProblem] = useState<string | null>(null), [done, setDone] = useState(false), [ticked, setTicked] = useState(false), host = code.site.replace(/^https?:\/\//, '');
  const go = async () => { setBusy(true); setProblem(null); try { await link.connect(code, owner()); buzz('good'); setTicked(true); } catch (error) { buzz('bad'); setProblem((error as Error).message); } finally { setBusy(false); } };
  useEffect(() => { if (!ticked) return; const t = setTimeout(() => setDone(true), 1300); return () => clearTimeout(t); }, [ticked]);
  if (done) return <Sheet title="Connected" full={false} onClose={onClose} fixed={<Button kind="main" title="Done" onPress={onClose}/>}><View style={{ alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingBottom: 8 }}><Mark size={84} dark={c.dark}/><Txt size={21} weight="bold" center>{host}</Txt><Txt tone="quiet" center>Go on in your browser. When you swap there, it shows up here for your yes. Keep this app open.</Txt></View></Sheet>;
  return <Sheet title="Connect to the website?" onClose={onClose} fixed={<><Button kind="main" title={busy ? 'Connecting…' : 'Connect'} busy={busy} {...(ticked ? { done: 'Connected' } : {})} onPress={() => { if (!ticked) void go(); }}/><Button title="Not now" onPress={onClose}/></>}><Page><View style={{ alignItems: 'center', gap: 10, paddingVertical: 12 }}><Mark size={84} dark={c.dark}/><Txt size={24} weight="wide" center>{host}</Txt><Txt tone="quiet" center>Only connect if this code is on your own screen.</Txt></View>
    <Block><Fact name="It sees">Your public addresses and balances</Fact><Fact name="It can">Ask you for swaps</Fact><Fact name="It can never" last>Sign, or see your words and PIN</Fact></Block><Txt size={14} tone="quiet" center>You check and approve every swap on this phone. The connection ends after 12 hours or when you close the app.</Txt>{problem && <Notice tone="down">{problem}</Notice>}</Page></Sheet>;
}
export function Linked({ onClose, onScan }: { onClose: () => void; onScan: () => void }) {
  const l = link.state.use(), c = useColours(), on = l.at === 'on';
  return <Sheet title="Our website" full={false} onClose={onClose} fixed={on ? <><Button title="Disconnect" tone="down" onPress={() => { link.close(); onClose(); }}/><Button kind="main" title="Keep it" onPress={onClose}/></> : <Button kind="main" icon="scan" title="Scan the code" onPress={onScan}/>}><View style={{ alignItems: 'center', gap: 12, paddingHorizontal: 24, paddingBottom: 8 }}><Mark size={76} dark={c.dark}/><Txt size={21} weight="bold" center>{on ? `Connected to ${l.host}` : 'Use this wallet on your computer'}</Txt>
    <Txt tone="quiet" center>{on ? `Since ${new Date(l.since).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}. Swaps from the website show up here for your yes.` : 'Open beta.error402.io on your computer, press Connect wallet, choose 402 and scan the code it shows.'}</Txt>{!on && l.ended && <Txt size={14} tone="muted" center>{l.ended}</Txt>}</View></Sheet>;
}
