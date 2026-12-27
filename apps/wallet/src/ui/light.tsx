// One light behind the whole app. Every pane of glass looks at the same one, so the light really seems to pass behind it.
import { Canvas, Fill, Rect, Shader, Skia } from '@shopify/react-native-skia';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { AccessibilityInfo, AppState, PixelRatio, Platform, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, Easing, ReduceMotion, SensorType, useAnimatedReaction, useAnimatedSensor, useAnimatedStyle, useDerivedValue, useFrameCallback, useSharedValue, withDelay, withTiming, type SharedValue } from 'react-native-reanimated';
import { session, type Look } from '../state/session';
import { BACKDROP, GLASS } from './shaders';
import { PAGE, RAMP } from './theme';

const make = (code: string) => { const effect = Skia.RuntimeEffect.Make(code); if (!effect) throw new Error('The light could not be drawn.'); return effect; };
const backdrop = make(BACKDROP), glass = make(GLASS), DPR = Math.min(3, PixelRatio.get());
export type Pose = 'home' | 'swap' | 'site' | 'activity' | 'welcome' | 'lock' | 'sheet';
/** Height of the main curve, how far its ends turn up, where it is hottest, and how strong it is. */
const POSES: Record<Pose, [number, number, number, number]> = { home: [.27, .72, .74, 1.05], swap: [.25, .8, .8, 1.08], activity: [.10, .5, .3, .9], site: [.10, .5, .3, .9], welcome: [.13, .5, .7, 1.15], lock: [.17, .42, .5, 1], sheet: [.085, .8, 1.16, 1.2] };
type Basis = { uRamp: number[]; uPage: number[]; uEmber: number; uView: number[]; uPose: number[]; uTime: number; uDark: number; uDpr: number };
type Light = { /** What every pane needs of the light, worked out once for all of them. */ basis: SharedValue<Basis>; /** 1 while a page scrolls. */ moving: SharedValue<number>; /** A page says that it is scrolling. */ rest: () => void; /** A finger holds the page, so the light waits until it lets go. */ grip: () => void; /** The highest full sheet: whatever is below it cannot be seen. */ covered: SharedValue<number>; view: { width: number; height: number }; tilt: SharedValue<number[]>; /** While a sheet is open, the light moves to its foot. */ hold: (on: boolean) => void };
const Context = createContext<Light | null>(null);
/** How far a page has scrolled, and the place the light in its glass was drawn for.
 *  Drawing glass is far too much work to do for every step of a scroll. So the light rests while a page moves, and glides to its new place afterwards. */
export type Scroll = { at: SharedValue<number>; shown: SharedValue<number> };
export const Scrolled = createContext<Scroll | null>(null);
/** 0 for the pages, 1 for the first sheet above them, and so on. */
export const Level = createContext(0);
const RAMP_DARK = RAMP.dark, RAMP_LIGHT = RAMP.light, RAMP_EMBER = RAMP.ember, PAGE_DARK = PAGE.dark, PAGE_LIGHT = PAGE.light, PAGE_EMBER = PAGE.ember;
const blend = (a: number[], b: number[], t: number) => { 'worklet'; return a.map((v, i) => v + (b[i]! - v) * t); };

/** The rims catch the light from another side when the phone is turned, the way real glass does. */
function Tilt({ to }: { to: SharedValue<number[]> }) { const { sensor } = useAnimatedSensor(SensorType.GRAVITY, { interval: 50 }); useAnimatedReaction(() => sensor.value, ({ x, y }) => { to.value = [-.55 - x * .16, .84 + (y + 7) * .05]; }); return null; }
/** Fine threads need no more than two dots per point, and drawing fewer of them keeps the phone cool. */
const FINE = DPR > 2 ? 2 / DPR : 1;
export function LightProvider({ pose: asked, still, children }: { pose: Pose; still: boolean; children: ReactNode }) {
  const [held, setHeld] = useState(0), pose = held > 0 ? 'sheet' : asked, tilt = useSharedValue([-.55, .84]), aim = useSharedValue([-.55, .84]), moving = useSharedValue(0), wake = useSharedValue(0), covered = useSharedValue(0), [live, setLive] = useState(false), hold = useCallback((on: boolean) => setHeld(n => n + (on ? 1 : -1)), []);
  const view = useWindowDimensions(), { look } = session.use(), time = useSharedValue(40), last = useSharedValue(0), dark = useSharedValue(look === 'light' ? 0 : 1), ember = useSharedValue(look === 'ember' ? 1 : 0), from = useSharedValue<number[]>(POSES[pose]), to = useSharedValue<number[]>(POSES[pose]), move = useSharedValue(1);
  // It must never write to a value that it also reads. That would start it again on every picture, and with it every pane of glass, forever.
  const now = useDerivedValue(() => blend(from.value, to.value, move.value));
  // The light drifts so slowly that twenty pictures a second look perfectly smooth, which saves most of the battery.
  const drift = useFrameCallback(({ timestamp }) => { const gap = timestamp - last.value; if (gap < 48 || moving.value) return; last.value = timestamp; time.value += Math.min(gap, 200) / 1000; const [x, y] = tilt.value, [a, b] = aim.value; tilt.value = [x! + (a! - x!) * .18, y! + (b! - y!) * .18]; }, false), calm = useRef(false);
  useEffect(() => { let away = false; const set = () => { const on = !calm.current && !still && !away; drift.setActive(on); setLive(on); }; void AccessibilityInfo.isReduceMotionEnabled().then(on => { calm.current = on; set(); }); const a = AccessibilityInfo.addEventListener('reduceMotionChanged', on => { calm.current = on; set(); }), b = AppState.addEventListener('change', s => { away = s !== 'active'; set(); }); set(); return () => { a.remove(); b.remove(); drift.setActive(false); }; }, [still, drift]);
  useEffect(() => { dark.value = withTiming(look === 'light' ? 0 : 1, { duration: 420 }); ember.value = withTiming(look === 'ember' ? 1 : 0, { duration: 420 }); }, [look, dark, ember]);
  useEffect(() => { from.value = now.value; to.value = POSES[pose]; move.value = 0; move.value = withTiming(1, { duration: calm.current ? 0 : 1100, easing: Easing.bezier(.22, .8, .2, 1) }); }, [pose, from, to, move, now]);
  const palette = useDerivedValue(() => ({ uRamp: blend(blend(RAMP_LIGHT, RAMP_DARK, dark.value), RAMP_EMBER, ember.value), uPage: blend(blend(PAGE_LIGHT, PAGE_DARK, dark.value), PAGE_EMBER, ember.value), uEmber: ember.value, uDark: dark.value }));
  const basis = useDerivedValue<Basis>(() => ({ ...palette.value, uView: [view.width, view.height], uPose: now.value, uTime: time.value, uDpr: DPR }), [view.width, view.height]);
  // Every step of a scroll starts this wait again. The light goes on once nothing has moved for a moment.
  const rest = useCallback(() => { 'worklet'; moving.value = 1; wake.value = 0; wake.value = withDelay(120, withTiming(1, { duration: 1, reduceMotion: ReduceMotion.Never }, done => { 'worklet'; if (done) moving.value = 0; }), ReduceMotion.Never); }, [moving, wake]), grip = useCallback(() => { 'worklet'; cancelAnimation(wake); moving.value = 1; }, [moving, wake]);
  const value = useMemo(() => ({ basis, moving, rest, grip, covered, view: { width: view.width, height: view.height }, tilt, hold }), [basis, moving, rest, grip, covered, view.width, view.height, tilt, hold]);
  const keep = useKept<Basis & { uScale: number }>(), uniforms = useDerivedValue(() => { const b = basis.value, was = keep(); return was && covered.value > 0 && was.uDark === b.uDark && was.uEmber === b.uEmber ? was : keep({ ...b, uScale: FINE })!; });
  return <Context.Provider value={value}><View style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} pointerEvents="none"><Canvas style={{ width: view.width * FINE, height: view.height * FINE, transformOrigin: 'top left', transform: [{ scale: 1 / FINE }] }}><Fill><Shader source={backdrop} uniforms={uniforms}/></Fill></Canvas></View>{live && Platform.OS !== 'web' && <Tilt to={aim}/>}{children}</Context.Provider>;
}

export type Kind = 'pane' | 'field' | 'chosen' | 'button' | 'main' | 'sheet' | 'float' | 'bar' | 'tile';
type Vec4 = [number, number, number, number];
/** The website's settings. a: clearness, light let through, refraction, edge. b: rim, heat at rest, ceiling, body. c: whiteness, light at the foot, filled or sunken, shrink. */
const KINDS: Record<Kind, { a: Vec4; b: Vec4; c: Vec4 }> = {
  pane: { a: [0, 1.15, 58, 30], b: [1, 0, .05, .8], c: [.56, 0, 0, 0] }, sheet: { a: [0, 1.3, 64, 34], b: [1.15, 0, .056, 1.5], c: [.66, 1, 0, 0] }, float: { a: [0, 1.3, 50, 30], b: [1.25, 0, .062, 1.7], c: [.74, .22, 0, 0] }, bar: { a: [.05, 1, 26, 20], b: [1.15, 0, .05, 1.6], c: [.72, 0, 0, 0] }, field: { a: [0, .62, 14, 12], b: [.5, 0, .034, .2], c: [.4, 0, -1, 0] },
  button: { a: [.1, 1, 16, 14], b: [1.25, .12, .06, 2], c: [.72, 0, 0, 0] }, main: { a: [0, .5, 14, 14], b: [1.7, .62, .05, 0], c: [0, 0, 1, 0] }, tile: { a: [.06, 1, 15, 13], b: [1.1, .07, .055, 1.9], c: [.7, 0, 0, 2.2] }, chosen: { a: [0, .7, 14, 14], b: [1.4, .4, .06, 2.4], c: [.85, 0, 0, 0] },
};
/** Android forgets the round corners of a shadow that comes later, when somebody changes the look. So there is always one. */
const UNSEEN = '0 1px 2px rgba(0,0,0,0)';
/** Glass also throws a shadow, and a filled button a little of its own light. */
const SHADOWS: Record<Kind, [string, string]> = {
  pane: ['0 18px 40px -20px rgba(0,0,0,.75)', '0 18px 40px -16px rgba(20,84,170,.30), 0 2px 6px rgba(20,70,140,.08)'], sheet: ['', ''], float: ['0 24px 70px rgba(0,0,0,.7)', '0 24px 60px -10px rgba(20,84,170,.42)'], bar: ['0 14px 34px -10px rgba(0,0,0,.8)', '0 14px 34px -12px rgba(20,84,170,.42), 0 2px 6px rgba(20,70,140,.10)'], field: ['', ''],
  button: [UNSEEN, '0 8px 20px -8px rgba(20,84,170,.32), 0 1px 3px rgba(20,70,140,.10)'], main: ['0 12px 34px -10px rgba(56,132,232,.55)', '0 14px 28px -10px rgba(0,86,216,.60), 0 2px 6px rgba(10,60,140,.22)'], tile: [UNSEEN, '0 6px 14px -6px rgba(20,84,170,.28), 0 1px 2px rgba(20,70,140,.10)'], chosen: [UNSEEN, '0 10px 24px -10px rgba(20,84,170,.40), 0 1px 3px rgba(20,70,140,.10)'],
};
const shadowOf = (kind: Kind, look: Look) => look === 'light' ? SHADOWS[kind][1] : look === 'ember' && kind === 'main' ? '0 12px 34px -10px rgba(226,112,38,.5)' : SHADOWS[kind][0];
/** Where the finger is, and how long ago it was there: glass stays warm for a moment. */
export type Feel = { x: SharedValue<number>; y: SharedValue<number>; on: SharedValue<number> };
export const Felt = createContext<Feel | null>(null);
/** Counts up when a sheet has arrived, because everything on it has moved by then. */
export const Settled = createContext(0);
/** Remembers what was drawn last. Giving back the very same thing tells the canvas that there is nothing to draw. It is hidden in a
 *  function on purpose: a value used directly would make the drawing wait for itself. */
function useKept<T extends object>() { const last = useSharedValue<T | null>(null); return useCallback((next?: T): T | null => { 'worklet'; if (!(globalThis as { _WORKLET?: boolean })._WORKLET) return next ?? null; if (next) last.value = next; return last.value; }, [last]); }
type Place = { x: SharedValue<number>; y: SharedValue<number>; w: number; h: number; ax: number; ay: number };
type Pane = Basis & { uRect: number[]; uAt: number[]; uA: Vec4; uB: Vec4; uC: Vec4; uTouch: number[]; uTilt: number[]; uRound: number };
function usePane(kind: Kind, round: number, at: Place, feel: Feel | null) {
  const { basis, covered, tilt, view: { height } } = useContext(Context)!, shown = useContext(Scrolled)?.shown, level = useContext(Level), keep = useKept<Pane>(), k = KINDS[kind], { x, y, w, h, ax, ay } = at;
  return useDerivedValue<Pane>(() => {
    const b = basis.value, left = x.value + ax, top = y.value + ay - (shown?.value ?? 0), on = feel?.on.value ?? 0, turn = tilt.value, hidden = covered.value > level || top > height + 40 || top + h < -40, was = keep();
    // Nobody sees this pane now, so it stays as it is. Only a new look or a new size reaches it.
    if (hidden && was && was.uDark === b.uDark && was.uEmber === b.uEmber && was.uRect[2] === w && was.uRect[3] === h && was.uA[2] === k.a[2] && was.uB[1] === k.b[1]) return was;
    return keep({ ...b, uRect: [left, top, w, h], uAt: [ax, ay], uA: k.a, uB: k.b, uC: k.c, uTouch: [(feel?.x.value ?? 0) - left, (feel?.y.value ?? 0) - top, on, on * .55], uTilt: turn, uRound: round })!;
  }, [w, h, ax, ay, height, k, round, level]);
}
/** Finds out where something is on the screen, also after its sheet has arrived. */
function useSpot() {
  const scroll = useContext(Scrolled), settled = useContext(Settled), box = useRef<ComponentRef<typeof View>>(null), [size, setSize] = useState<{ w: number; h: number } | null>(null), x = useSharedValue(0), y = useSharedValue(0);
  const measure = useCallback(() => box.current?.measureInWindow((left, top, w, h) => { x.value = left; y.value = top + (scroll?.at.value ?? 0); setSize(s => s && Math.abs(s.w - w) < .5 && Math.abs(s.h - h) < .5 ? s : { w, h }); }), [scroll, x, y]);
  useEffect(() => { if (settled) measure(); }, [settled, measure]); return { box, size, measure, x, y };
}
/** A pane of glass. It follows the page while it scrolls, and warms up under the finger. */
export function Glass({ kind = 'pane', round = 22, style, children }: { kind?: Kind; round?: number; style?: StyleProp<ViewStyle>; children?: ReactNode }) {
  const { box, size, measure, x, y } = useSpot(), { look } = session.use(), shadow = shadowOf(kind, look);
  return <View ref={box} onLayout={measure} style={[{ borderRadius: round }, shadow ? { boxShadow: shadow } : null, style]}>{size && size.w > 1 && size.h > 1 && <Pane kind={kind} round={round} at={{ x, y, w: size.w, h: size.h, ax: 0, ay: 0 }}/>}{children}</View>;
}
/** The glass rounds its own corners. Cutting them once more would cost a phone a lot for nothing, again and again while a page moves. */
function Pane({ kind, round, at }: { kind: Kind; round: number; at: Place }) { const uniforms = usePane(kind, round, at, useContext(Felt)); return <View style={StyleSheet.absoluteFill} pointerEvents="none"><Canvas style={{ width: at.w, height: at.h }}><Fill><Shader source={glass} uniforms={uniforms}/></Fill></Canvas></View>; }

type Item = { x: number; y: number; w: number; h: number; uniforms: ReturnType<typeof usePane> };
const Group = createContext<{ root: React.RefObject<ComponentRef<typeof View> | null>; put: (id: string, item: Item | null) => void; x: SharedValue<number>; y: SharedValue<number> } | null>(null);
/** Many small panes, like keys, share one canvas: that looks the same and costs a phone far less. */
export function Tiles({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { box, size, measure, x, y } = useSpot(), [items, setItems] = useState<Record<string, Item>>({}), put = useCallback((id: string, item: Item | null) => setItems(all => { const next = { ...all }; if (item) next[id] = item; else delete next[id]; return next; }), []), group = useMemo(() => ({ root: box, put, x, y }), [box, put, x, y]);
  return <View ref={box} onLayout={measure} style={style}>{size && <View style={StyleSheet.absoluteFill} pointerEvents="none"><Canvas style={{ width: size.w, height: size.h }}>{Object.entries(items).map(([id, t]) => <Rect key={id} x={t.x} y={t.y} width={t.w} height={t.h}><Shader source={glass} uniforms={t.uniforms}/></Rect>)}</Canvas></View>}<Group.Provider value={group}>{children}</Group.Provider></View>;
}
let count = 0;
export function Tile({ kind = 'tile', round = 16, style, children, label }: { kind?: Kind; round?: number; style?: StyleProp<ViewStyle>; children?: ReactNode; label?: string }) {
  const group = useContext(Group)!, box = useRef<ComponentRef<typeof View>>(null), [id] = useState(() => `t${++count}`), { look } = session.use(), shadow = shadowOf(kind, look), [spot, setSpot] = useState({ x: 0, y: 0, w: 0, h: 0 }), { put, root } = group;
  // The canvas cannot see the app around it, so each tile works out its own numbers here and hands them over.
  const uniforms = usePane(kind, round, { x: group.x, y: group.y, w: spot.w || 1, h: spot.h || 1, ax: spot.x, ay: spot.y }, useContext(Felt));
  const measure = useCallback(() => { if (root.current) box.current?.measureLayout(root.current, (x, y, w, h) => setSpot(s => s.x === x && s.y === y && s.w === w && s.h === h ? s : { x, y, w, h }), () => {}); }, [root]);
  useEffect(() => { if (spot.w) put(id, { ...spot, uniforms }); }, [spot, uniforms, put, id]); useEffect(() => () => put(id, null), [put, id]);
  return <View ref={box} onLayout={measure} {...(label ? { accessible: true, accessibilityLabel: label } : {})} style={[{ borderRadius: round }, shadow ? { boxShadow: shadow } : null, style]}>{children}</View>;
}
/** For pages that scroll. */
export const useMoving = () => { const { moving, rest, grip } = useContext(Context)!; return { moving, rest, grip }; };
/** Tells everything below the highest full sheet that nobody sees it. */
export function useCovered(level: number) { const { covered } = useContext(Context)!; useEffect(() => { covered.value = level; }, [covered, level]); }
/** The page itself. Once a full sheet lies over it, a phone does not have to paint it any more. It is back before the sheet leaves. */
export function Behind({ children, ...rest }: ViewProps) {
  const { covered } = useContext(Context)!, seen = useSharedValue(1), style = useAnimatedStyle(() => ({ opacity: seen.value }));
  useAnimatedReaction(() => covered.value > 0, (now, was) => { if (now === was) return; seen.value = now ? withDelay(520, withTiming(0, { duration: 1, reduceMotion: ReduceMotion.Never }), ReduceMotion.Never) : 1; });
  return <Animated.View {...rest} style={[{ flex: 1 }, style]}>{children}</Animated.View>;
}
/** Sheets call this so that the light comes to them. */
export function useHeldLight() { const { hold } = useContext(Context)!; useEffect(() => { hold(true); return () => hold(false); }, [hold]); }
