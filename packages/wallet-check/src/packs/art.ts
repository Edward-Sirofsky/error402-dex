// What is engraved on each pack. Drawn by us on a canvas: no artwork, characters or logos from the card makers.
// It is only the outline of the lettering; relief.ts presses it into the metal together with the plate behind it.
import type { Face } from './common';
import { SHORT, WORDMARK } from '../mark';

export const DISPLAY = '"Anybody Variable"';
export const ART_W = 768, ART_H = 1152;
let fontReady: Promise<unknown> | undefined;
export function loadDisplayFont() {
  fontReady ??= Promise.all([document.fonts.load(`700 80px ${DISPLAY}`), document.fonts.load(`600 24px ${DISPLAY}`)]).catch(() => undefined);
  return fontReady;
}
export function displayFont(ctx: CanvasRenderingContext2D, size: number, weight = 700, stretch: 'wide' | 'tall' = 'wide') {
  ctx.font = `${weight} ${size}px ${DISPLAY}, "Segoe UI", sans-serif`;
  (ctx as unknown as { fontStretch?: string }).fontStretch = stretch === 'wide' ? 'ultra-expanded' : 'semi-expanded';
}
export function fit(ctx: CanvasRenderingContext2D, text: string, width: number, max: number, weight = 700, stretch: 'wide' | 'tall' = 'wide'): number {
  displayFont(ctx, 100, weight, stretch);
  const size = Math.min(max, width / Math.max(1, ctx.measureText(text).width) * 100);
  displayFont(ctx, size, weight, stretch);
  return size;
}

/** Where the 402 stands on the pack, in art pixels. */
export const STAMP = { left: 64, base: 1026, scale: 6.6 };
const split = (name: string) => { const w = name.split(' '), half = Math.ceil(w.length / 2); return w.length > 1 && name.length > 8 ? [w.slice(0, half).join(' '), w.slice(half).join(' ')] : [name]; };

/** Red: all lettering. The cold half of the zero also has green, the hot half blue. `behind`: the reverse of the pack, with the 402 alone. */
export function packArt(pack: Face, width = ART_W, behind = false): HTMLCanvasElement {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = width * 1.5;
  const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.scale(width / ART_W, width / ART_W);
  const left = 64, right = ART_W - 64, stamp = (x: number, base: number, scale: number) => {
    ctx.save(); ctx.translate(x - SHORT.left * scale, base - SHORT.base * scale); ctx.scale(scale, scale);
    for (const [path, ink] of [[SHORT.letters, '#f00'], [WORDMARK.cold, '#ff0'], [WORDMARK.hot, '#f0f']] as const) { ctx.fillStyle = ink; ctx.fill(new Path2D(path)); }
    ctx.restore();
  };
  if (behind) { const scale = 8.4; stamp((ART_W - (SHORT.right - SHORT.left) * scale) / 2, ART_H / 2 + (SHORT.base - SHORT.top) * scale / 2, scale); return canvas; }
  ctx.fillStyle = '#f00'; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  // What is inside, first and largest: it has to be readable on the small packs at the back too.
  const lines = split(pack.category), size = Math.min(...lines.map(line => fit(ctx, line, right - left, lines.length > 1 ? 158 : 190, 800, 'tall')));
  displayFont(ctx, size, 800, 'tall');
  let y = 126 + ctx.measureText(lines[0]).actualBoundingBoxAscent;
  lines.forEach((line, i) => { if (i) y += size * 0.9; ctx.fillText(line, left - size * 0.05, y); });
  // Edition and price share the line under it.
  const price = `$${pack.price.toLocaleString('en-US')}`;
  y += 80; displayFont(ctx, 62, 800); ctx.textAlign = 'right'; ctx.fillText(price, right, y);
  if (!pack.edition.startsWith('$')) { const room = right - left - ctx.measureText(price).width - 36; ctx.textAlign = 'left'; fit(ctx, pack.edition, room, 60, 800); ctx.fillText(pack.edition, left, y); }
  stamp(STAMP.left, STAMP.base, STAMP.scale);
  return canvas;
}

let back: HTMLCanvasElement | undefined;
/** The back of a card whose own back is not shown: ridged dark metal with our 402 in the middle. */
export function cardBack(): HTMLCanvasElement {
  if (back) return back;
  const w = 480, h = 768, canvas = back = document.createElement('canvas'), ctx = canvas.getContext('2d')!; canvas.width = w; canvas.height = h;
  const base = ctx.createLinearGradient(0, 0, w, h); base.addColorStop(0, '#16365f'); base.addColorStop(0.5, '#0c2240'); base.addColorStop(1, '#123057'); ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
  // Ridges run around the mark like grooves on a coin, each with a lit and a shaded side.
  for (let r = 96; r < 560; r += 11) for (const [shift, colour] of [[0, 'rgba(160,204,248,.30)'], [2.4, 'rgba(2,8,20,.5)']] as const) { ctx.beginPath(); ctx.ellipse(w / 2, h / 2 + shift, r * 0.86, r, 0, 0, Math.PI * 2); ctx.lineWidth = 2; ctx.strokeStyle = colour; ctx.stroke(); }
  ctx.save(); ctx.translate(w / 2, h / 2); const scale = 250 / (SHORT.right - SHORT.left); ctx.scale(scale, scale); ctx.translate(-(SHORT.left + SHORT.right) / 2, -SHORT.base + 9);
  for (const [path, colour] of [[SHORT.letters, '#dbe9f8'], [WORDMARK.cold, '#5da4ee'], [WORDMARK.hot, '#ffbf58']] as const) { ctx.shadowColor = 'rgba(0,6,18,.8)'; ctx.shadowBlur = 14; ctx.fillStyle = colour; ctx.fill(new Path2D(path)); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(190,220,250,.42)'; ctx.lineWidth = 5; ctx.beginPath(); ctx.roundRect(20, 20, w - 40, h - 40, 26); ctx.stroke();
  return canvas;
}
