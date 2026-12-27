import React, { useEffect, useRef, useState } from 'react';
import { GlassField, setGlass, wantsSolid } from './glass/field';
import { GlassLayer, warmGlass } from './glass/layer';
import { POSES, type Pose } from './glass/light';
import type { Look } from './look';
import type { Shade } from './packs/heat';
import './glass/glass.css';

const MARGIN = 160, PAINTED = 'first-contentful-paint';
/** Calls back once people can see the page. Starting the graphics engine can hold up a browser for a second, the very first time, so that comes after. */
function whenSeen(go: () => void): () => void {
  if (performance.getEntriesByName?.(PAINTED).length) { const next = requestAnimationFrame(go); return () => cancelAnimationFrame(next); }
  let watch: PerformanceObserver | undefined, over = false; const stop = () => { over = true; watch?.disconnect(); clearTimeout(timer); }, run = () => { if (!over) { stop(); go(); } }, timer = window.setTimeout(run, 1500);
  try { watch = new PerformanceObserver(list => { if (list.getEntriesByName(PAINTED).length) run(); }); watch.observe({ type: 'paint', buffered: true }); } catch { /* The timer does it. */ }
  return stop;
}

/** The light behind the page and every pane of glass in front of it, on one canvas. The Packs page draws its own. */
export function Glow({ look }: { look: Look }) {
  const frame = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), theme = useRef(look), wake = useRef(() => {}), [plain, setPlain] = useState(false);
  useEffect(() => { theme.current = look; wake.current(); }, [look]);
  useEffect(() => { let off: (() => void) | undefined; const stop = whenSeen(() => { off = shine(); }); return () => { stop(); off?.(); }; }, []);
  const shine = (): (() => void) | undefined => {
    const el = canvas.current, app = frame.current?.closest<HTMLElement>('.g-app'), solid = wantsSolid(), flat = () => { setGlass(solid ? 'solid' : 'css'); setPlain(true); };
    if (el) el.style.visibility = 'hidden'; // An empty canvas is a black square.
    const gl = el?.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!el || !app || !gl) { flat(); return; }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, field = new GlassField(app, calm);
    const warm = warmGlass(gl), asked = performance.now(); let layer: GlassLayer | null = null, since = 0, rise = false;
    let handle = 0, last = performance.now(), drawn = 0, slow = 0, quality = 1, fresh = 3, gone = false, shown = false;
    const aimed = (): Shade => ({ dark: theme.current === 'light' ? 0 : 1, ember: theme.current === 'ember' ? 1 : 0 }), shade = aimed();
    const pose = [...(POSES[app.dataset.page ?? ''] ?? POSES.trade)] as Pose;
    wake.current = () => { fresh = 3; };
    // The page itself comes first. Its light goes up as soon as the graphics card has prepared it, which only takes long on a first visit.
    const prepare = (now: number) => {
      if (gone) return; if (!warm.done()) { handle = requestAnimationFrame(prepare); return; }
      try { layer = new GlassLayer(gl, warm); } catch (error) { if (import.meta.env.DEV) console.error(error); gone = true; flat(); return; }
      rise = !calm && performance.now() - asked > 250; since = last = now; handle = requestAnimationFrame(tick);
    };
    const tick = (now: number) => {
      if (gone || !layer) return; handle = requestAnimationFrame(tick); const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now;
      const goal = aimed(), aim = POSES[app.dataset.page ?? ''] ?? POSES.trade, moving = shade.dark !== goal.dark || shade.ember !== goal.ember || aim.some((v, i) => Math.abs(v - pose[i]) > 0.002);
      // The light drifts slowly, so 30 pictures a second are enough until something on the page moves.
      const up = rise ? Math.min(1, (now - since) / 900) : 1; if (up < 1) fresh = 3; else rise = false;
      if (!field.busy && !moving && fresh <= 0 && (calm || now - drawn < 30)) { field.panes(now, dt, 0, 0); if (!field.busy) return; }
      fresh--; drawn = now;
      slow = raw > 0.026 && raw < 0.25 ? slow + 1 : Math.max(0, slow - 1); if (slow > 45 && quality > 0.5) { quality *= 0.75; slow = 0; }
      for (const k of ['dark', 'ember'] as const) shade[k] = calm || Math.abs(goal[k] - shade[k]) < 0.01 ? goal[k] : shade[k] + (goal[k] - shade[k]) * (1 - Math.exp(-dt * 9)); pose.forEach((v, i) => { pose[i] = calm ? aim[i] : v + (aim[i] - v) * (1 - Math.exp(-dt * 2.6)); });
      // The canvas travels with the page and reaches past the window, so glass never slides against its own text while scrolling.
      const w = document.documentElement.clientWidth, h = innerHeight, tall = app.scrollHeight, spare = tall > h + 4 ? MARGIN : 0, high = Math.min(tall, h + spare * 2), box = app.getBoundingClientRect();
      const top = Math.max(0, Math.min(tall - high, -box.top - spare)), dpr = Math.max(0.75, Math.min(2, devicePixelRatio || 1) * quality), wide = Math.round(w * dpr), long = Math.round(high * dpr);
      if (el.width !== wide || el.height !== long) { el.width = wide; el.height = long; el.style.width = `${w}px`; el.style.height = `${high}px`; }
      el.style.transform = `translate3d(${-box.left}px,${top}px,0)`;
      layer.resize(w, high, dpr, Math.min(1.5, Math.max(1, dpr)) * quality); const time = calm ? 40 : now / 1000 % 3600;
      layer.light(time, pose, shade, 1 - (1 - up) ** 3, { w, h, top: box.top + top }); layer.soften(); layer.backdrop(time, shade.dark); if (!solid) layer.panes(field.panes(now, dt, 0, box.top + top), time, shade); if (!shown) { shown = true; el.style.visibility = ''; setGlass(solid ? 'solid' : 'live'); }
    };
    handle = requestAnimationFrame(() => { if (!gone) handle = requestAnimationFrame(prepare); });
    const lost = (event: Event) => { event.preventDefault(); gone = true; flat(); }; el.addEventListener('webglcontextlost', lost);
    return () => { gone = true; cancelAnimationFrame(handle); el.removeEventListener('webglcontextlost', lost); field.dispose(); if (layer) layer.dispose(); else warm.drop(); wake.current = () => {}; setGlass(solid ? 'solid' : 'css'); };
  };
  return <div ref={frame} className="g-light" data-plain={plain} aria-hidden="true">{!plain && <canvas ref={canvas}/>}</div>;
}
