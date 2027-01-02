// The light behind the wallet and every pane of glass in front of it, drawn by the same code as on the website. The window of an
// extension is small and does not scroll as a whole, so one canvas that stays where it is does for everything.
import { useEffect, useRef } from 'react';
import { GlassField, setGlass, wantsSolid, type Parts } from '../../../../packages/wallet-check/src/glass/field';
import { GlassLayer, warmGlass } from '../../../../packages/wallet-check/src/glass/layer';
import type { Pose } from '../../../../packages/wallet-check/src/glass/light';
import type { Look } from '../wallet/session';

export type Where = 'welcome' | 'lock' | 'home' | 'swap' | 'page';
const POSES: Record<Where, Pose> = { welcome: [.13, .5, .7, 1.15], lock: [.17, .42, .5, 1], home: [.27, .72, .74, 1.05], swap: [.25, .8, .8, 1.08], page: [.1, .5, .3, .9] };
const PARTS: Parts = {
  rules: [['.x-pane', 'panel'], ['.x-well', 'well'], ['.x-btn, .x-chip, .x-act, .x-look', 'button'], ['.x-tile, .x-row', 'tile'], [':is(.x-chip, .x-look)[aria-pressed=true], .x-lit', 'lit'], ['.x-main', 'primary']],
  not: '.x-plain, [hidden], [data-under=true]', touched: 'button, a, label', bare: '.x-list .x-row', last: '.x-turn',
};
export function Glow({ look, where }: { look: Look; where: Where }) {
  const canvas = useRef<HTMLCanvasElement>(null), now = useRef({ look, where }), wake = useRef(() => {}); now.current = { look, where };
  useEffect(() => { wake.current(); }, [look, where]);
  useEffect(() => {
    const el = canvas.current!, app = el.closest<HTMLElement>('#app')!, solid = wantsSolid(), flat = () => { setGlass(solid ? 'solid' : 'css'); el.hidden = true; }, gl = el.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' }); if (!gl) { flat(); return; }
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, field = new GlassField(app, calm, PARTS), warm = warmGlass(gl), aimed = () => ({ dark: now.current.look === 'light' ? 0 : 1, ember: now.current.look === 'ember' ? 1 : 0 }), shade = aimed(), pose = [...POSES[now.current.where]] as Pose;
    let layer: GlassLayer | null = null, handle = 0, last = performance.now(), drawn = 0, fresh = 4, slow = 0, quality = 1, gone = false; wake.current = () => { fresh = 4; };
    // Pages slide in for a moment, and their glass has to come along.
    const moving = () => { fresh = Math.max(fresh, 30); }; app.addEventListener('animationstart', moving); app.addEventListener('transitionrun', moving); const back = () => { fresh = 4; }; addEventListener('resize', back); document.addEventListener('visibilitychange', back);
    const tick = (t: number) => {
      if (gone) return; handle = requestAnimationFrame(tick);
      if (!layer) { if (!warm.done()) return; try { layer = new GlassLayer(gl, warm); } catch (error) { if (__DEV__) console.error(error); gone = true; flat(); return; } last = t; }
      const raw = (t - last) / 1000, dt = Math.min(.05, raw), goal = aimed(), aim = POSES[now.current.where], turning = shade.dark !== goal.dark || shade.ember !== goal.ember || aim.some((v, i) => Math.abs(v - pose[i]!) > .002); last = t;
      if (!field.busy && !turning && fresh <= 0 && (calm || t - drawn < 30)) { field.panes(t, dt, 0, 0); if (!field.busy) return; } fresh--; drawn = t;
      slow = raw > .026 && raw < .25 ? slow + 1 : Math.max(0, slow - 1); if (slow > 45 && quality > .5) { quality *= .75; slow = 0; }
      for (const k of ['dark', 'ember'] as const) shade[k] = calm || Math.abs(goal[k] - shade[k]) < .01 ? goal[k] : shade[k] + (goal[k] - shade[k]) * (1 - Math.exp(-dt * 9)); pose.forEach((v, i) => { pose[i] = calm ? aim[i]! : v + (aim[i]! - v) * (1 - Math.exp(-dt * 3.4)); });
      const w = document.documentElement.clientWidth, h = document.documentElement.clientHeight, dpr = Math.max(.75, Math.min(2, devicePixelRatio || 1) * quality), wide = Math.round(w * dpr), long = Math.round(h * dpr); if (!w || !h) return; if (el.width !== wide || el.height !== long) { el.width = wide; el.height = long; }
      layer.resize(w, h, dpr, Math.min(1.5, Math.max(1, dpr)) * quality); const time = calm ? 40 : t / 1000 % 3600;
      layer.light(time, pose, shade, 1, { w, h, top: 0 }); layer.soften(); layer.backdrop(time, shade.dark); if (!solid) layer.panes(field.panes(t, dt, 0, 0), time, shade); if (el.dataset.on !== 'true') { el.dataset.on = 'true'; setGlass(solid ? 'solid' : 'live'); }
    };
    handle = requestAnimationFrame(tick); const lost = (e: Event) => { e.preventDefault(); gone = true; flat(); }; el.addEventListener('webglcontextlost', lost);
    return () => { gone = true; cancelAnimationFrame(handle); el.removeEventListener('webglcontextlost', lost); app.removeEventListener('animationstart', moving); app.removeEventListener('transitionrun', moving); removeEventListener('resize', back); document.removeEventListener('visibilitychange', back); field.dispose(); if (layer) layer.dispose(); else warm.drop(); };
  }, []);
  return <canvas ref={canvas} className="x-light" aria-hidden="true"/>;
}
