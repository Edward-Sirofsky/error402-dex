// What is engraved on each pack. Drawn by us on a canvas: no artwork, characters or logos from the card makers.
// Red channel: polished lettering. Green channel: the same lettering, softened, from which the metal shader works out
// the bevelled edges. Blue channel: a wide halo where the ridges are pressed flat. Everything else about the pack (ridges, colour, light) is computed in the shader.
import type { Pack } from '../../../packs/src/types';
import { MARK } from '../mark';

export const DISPLAY = '"Anybody Variable"';
export const ART_W = 768, ART_H = 1152;
let fontReady: Promise<unknown> | undefined;
export function loadDisplayFont() {
  fontReady ??= Promise.all([document.fonts.load(`700 80px ${DISPLAY}`), document.fonts.load(`600 24px ${DISPLAY}`)]).catch(() => undefined);
  return fontReady;
}
export function displayFont(ctx: CanvasRenderingContext2D, size: number, weight = 700, stretch = '150%') {
  ctx.font = `${weight} ${size}px ${DISPLAY}, "Segoe UI", sans-serif`;
  (ctx as unknown as { fontStretch?: string }).fontStretch = stretch === '150%' ? 'ultra-expanded' : 'expanded';
}
export function fit(ctx: CanvasRenderingContext2D, text: string, width: number, max: number, weight = 700): number {
  displayFont(ctx, 100, weight);
  const size = Math.min(max, width / Math.max(1, ctx.measureText(text).width) * 100);
  displayFont(ctx, size, weight);
  return size;
}

export function packArt(pack: Pack): HTMLCanvasElement {
  const canvas = document.createElement('canvas'); canvas.width = ART_W; canvas.height = ART_H;
  const ctx = canvas.getContext('2d')!;
  const left = 64, right = ART_W - 64;
  const draw = () => {
    ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
    // Mark
    ctx.fillStyle = '#f00';
    ctx.save(); ctx.translate(left - 14, 114); ctx.scale(2.9, 2.9); ctx.fill(new Path2D(MARK.cold)); ctx.fill(new Path2D(MARK.hot)); ctx.restore();
    // Price, top right
    const price = `$${pack.price.toLocaleString('en-US')}`;
    ctx.textAlign = 'right'; displayFont(ctx, 58, 700); ctx.fillText(price, right, 182);
    // Edition, as large as the pack allows
    ctx.textAlign = 'left';
    const name = pack.edition.startsWith('$') ? pack.category : pack.edition, words = name.split(' ');
    const lines = words.length > 1 && name.length > 9 ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [name];
    const size = Math.min(...lines.map(line => fit(ctx, line, right - left, 190)));
    displayFont(ctx, size, 700);
    const base = 968 - (lines.length - 1) * size * 0.95;
    lines.forEach((line, i) => ctx.fillText(line, left - size * 0.05, base + i * size * 0.95));
    displayFont(ctx, 27, 600, '125%');
    ctx.fillText(name !== pack.category ? pack.category : name === 'Watches' ? 'Watches and cards' : 'Graded card pack', left, 1030);
    ctx.textAlign = 'right'; ctx.fillText(pack.category === 'Watches' ? '1 item' : '1 card', right, 1030);
    ctx.fillRect(left, 1048, right - left, 2.5);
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

/** The huge category name behind the packs. White on transparent; the backdrop shader colours and refracts it. */
export function titleArt(text: string, width: number, height: number, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(2, Math.round(width * scale)); canvas.height = Math.max(2, Math.round(height * scale));
  const ctx = canvas.getContext('2d')!; ctx.scale(scale, scale);
  const size = fit(ctx, text, width * 0.98, height * 0.92, 640);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, width / 2, height / 2 + size * 0.35);
  return canvas;
}
