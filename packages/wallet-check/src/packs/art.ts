// What is engraved on each pack. Drawn by us on a canvas: no artwork, characters or logos from the card makers.
// Red channel: polished lettering. Green channel: the same lettering, softened, from which the metal shader works out
// the bevelled edges. Blue channel: a wide halo where the ridges are pressed flat. Everything else about the pack (ridges, colour, light) is computed in the shader.
import type { Pack } from '../../../packs/src/types';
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

/** Where the 402 stands on the pack, in art pixels. The metal shader needs it to colour the two halves of the zero. */
export const STAMP = { left: 64, base: 1026, scale: 6.6 };
const split = (name: string) => { const w = name.split(' '), half = Math.ceil(w.length / 2); return w.length > 1 && name.length > 8 ? [w.slice(0, half).join(' '), w.slice(half).join(' ')] : [name]; };

export function packArt(pack: Pack): HTMLCanvasElement {
  const canvas = document.createElement('canvas'); canvas.width = ART_W; canvas.height = ART_H;
  const ctx = canvas.getContext('2d')!;
  const left = 64, right = ART_W - 64;
  const draw = () => {
    ctx.fillStyle = '#f00'; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    // What is inside, first and largest: it has to be readable on the small packs at the back too.
    const lines = split(pack.category), size = Math.min(...lines.map(line => fit(ctx, line, right - left, 196, 800, 'tall')));
    displayFont(ctx, size, 800, 'tall');
    let y = 132 + ctx.measureText(lines[0]).actualBoundingBoxAscent;
    lines.forEach((line, i) => { if (i) y += size * 0.92; ctx.fillText(line, left - size * 0.05, y); });
    // Edition and price share the line under it.
    const price = `$${pack.price.toLocaleString('en-US')}`;
    y += 84; displayFont(ctx, 58, 700); ctx.textAlign = 'right'; ctx.fillText(price, right, y);
    if (!pack.edition.startsWith('$')) { const room = right - left - ctx.measureText(price).width - 36; ctx.textAlign = 'left'; fit(ctx, pack.edition, room, 56, 600); ctx.fillText(pack.edition, left, y); }
    // 402, stamped at the bottom
    ctx.save(); ctx.translate(STAMP.left - SHORT.left * STAMP.scale, STAMP.base - SHORT.base * STAMP.scale); ctx.scale(STAMP.scale, STAMP.scale);
    for (const path of [SHORT.letters, WORDMARK.cold, WORDMARK.hot]) ctx.fill(new Path2D(path));
    ctx.restore();
  };
  // Green: softened copy for the bevel. Red on top, added rather than painted over.
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, ART_W, ART_H);
  const sharp = document.createElement('canvas'); sharp.width = ART_W; sharp.height = ART_H;
  draw();
  sharp.getContext('2d')!.drawImage(canvas, 0, 0);
  const soft = document.createElement('canvas'); soft.width = ART_W; soft.height = ART_H;
  const s = soft.getContext('2d')!;
  s.filter = 'blur(3px)'; s.drawImage(sharp, 0, 0); s.filter = 'none';
  const a = sharp.getContext('2d')!.getImageData(0, 0, ART_W, ART_H), b = s.getImageData(0, 0, ART_W, ART_H);
  // Blue: a wide halo where the ridges are pressed flat, so the lettering sits on smooth metal.
  s.fillStyle = '#000'; s.fillRect(0, 0, ART_W, ART_H); s.filter = 'blur(15px)'; s.drawImage(sharp, 0, 0); s.filter = 'none';
  const c = s.getImageData(0, 0, ART_W, ART_H);
  for (let i = 0; i < a.data.length; i += 4) { a.data[i + 1] = b.data[i]; a.data[i + 2] = Math.min(255, c.data[i] * 3.4); }
  ctx.putImageData(a, 0, 0);
  return canvas;
}
