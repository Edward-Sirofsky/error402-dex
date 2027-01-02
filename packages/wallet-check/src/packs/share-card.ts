// The picture of one pull, 1200 x 630, drawn in the browser: the card in the same light it came out in, what it is worth,
// and where it came from. It becomes the preview of the pull's own page, and people can save it or share it as a file.
import { money, nth, PICTURE, rivals, shortName, type Won } from '../../../gifts/src/gift';
import type { Pack, Pull, Tier } from '../../../packs/src/types';
import { WORDMARK } from '../mark';
import { displayFont, fit, loadDisplayFont } from './art';
import { heatColour, PAGE, TIER_HEAT, TIER_NAME } from './heat';

const { width: W, height: H } = PICTURE, CARD = { x: 262, y: 322, height: 548, tilt: -0.075 }, TEXT = 520, RIGHT = 1140;
const RAYS: Record<Tier, number> = { common: 0.1, uncommon: 0.2, rare: 0.34, epic: 0.46 };
const body = (size: number, weight = 400) => `${weight} ${size}px "Segoe UI", system-ui, -apple-system, Roboto, sans-serif`;
const rgb = (css: string) => css.match(/\d+/g)!.map(Number);

/** The glow of an opening: warm light rising from below, with rays behind the card. Worked out per pixel, so nothing bands. */
function light(ctx: CanvasRenderingContext2D, tier: Tier) {
  const heat = TIER_HEAT[tier], picture = ctx.createImageData(W, H), px = picture.data, page = [1, 3, 5].map(i => parseInt(PAGE.dark.slice(i, i + 2), 16));
  const ramp = Array.from({ length: 512 }, (_, i) => rgb(heatColour(i / 511))), warm = rgb(heatColour(heat)), lobe = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) => Math.exp(-(((x - cx) / sx) ** 2) - ((y - cy) / sy) ** 2);
  const turn = tier === 'epic' ? 0.4 : 1.7, tall = 0.62 + heat * 0.42;
  for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
    const qx = (x - CARD.x - 120) / (W * 0.62), qy = (H - y) / (H * tall), a = lobe(qx, qy, 0, -0.1, 0.66, 0.66), b = lobe(qx, qy, -0.62, -0.2, 0.44, 0.4) * 0.5, c = lobe(qx, qy, 0.82, -0.2, 0.5, 0.42) * 0.42;
    const l = 1 - (1 - a) * (1 - b) * (1 - c), t = l ** (1.75 - heat * 0.83) * (0.86 + heat * 0.12), cover = Math.min(1, l / 0.42), k = cover * cover * (3 - 2 * cover), col = ramp[Math.min(511, Math.max(0, Math.round(t * 511)))];
    const dx = x - CARD.x, dy = y - CARD.y, r = Math.hypot(dx, dy) / 300, at = Math.atan2(dy, dx) + turn;
    const spoke = 0.5 + 0.5 * (Math.sin(at * 7 + 1.3) * 0.5 + Math.sin(at * 13 + 4.1) * 0.3 + Math.sin(at * 23 + 0.6) * 0.2), ray = Math.max(0, spoke - 0.42) ** 1.5 * Math.exp(-r * 0.75) * Math.min(1, r * 1.2) * RAYS[tier] * 2.6, noise = Math.random() + Math.random() - 1;
    for (let n = 0; n < 3; n++) { const v = page[n] + (col[n] - page[n]) * k; px[i + n] = v + (255 - v) * (warm[n] / 255) * ray + noise; }
    px[i + 3] = 255;
  }
  ctx.putImageData(picture, 0, 0);
}
/** Up to two lines, broken between words. The last one is shortened if there is still more. */
function lines(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = []; let line = '';
  for (const word of text.split(' ')) { const longer = line ? `${line} ${word}` : word; if (line && ctx.measureText(longer).width > width) { out.push(line); line = word; } else line = longer; }
  out.push(line); if (out.length > 2) { out.length = 2; out[1] += '…'; } return out;
}
/** The words of a game of Rumble: how it ended, what all their cards are worth, and the best of them. */
function game(ctx: CanvasRenderingContext2D, left: number, pack: Pick<Pack, 'price' | 'category'>, card: Pull, r: Won, warm: string, real: boolean) {
  const width = RIGHT - left, packs = `${money(pack.price)} ${pack.category}${real ? '' : ' demo'} pack`, won = r.place === 1; let y = 112;
  ctx.fillStyle = won ? '#ffe2b0' : '#eef3f9'; displayFont(ctx, 46, 700); fitTo(ctx, won ? 'Rumble win' : `${nth(r.place)} of ${r.seats}`, width, 46); ctx.fillText(won ? 'Rumble win' : `${nth(r.place)} of ${r.seats}`, left - 2, y);
  y += 142; ctx.fillStyle = '#fff'; fit(ctx, money(r.total), width, 150, 700); ctx.fillText(money(r.total), left - 6, y);
  y += 66; ctx.font = body(36, 600); ctx.fillStyle = '#eef3f9'; ctx.fillText(r.cards === 1 ? 'in one card' : `in ${r.cards} cards`, left, y);
  y += 56; ctx.fillStyle = warm; ctx.beginPath(); ctx.arc(left + 9, y - 10, 9, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#eef3f9'; let size = 29; const best = `${r.cards === 1 ? '' : 'Best: '}${shortName(card, 40)}${r.cards === 1 ? '' : `, ${money(card.value)}`}`;
  do ctx.font = body(size, 600); while (ctx.measureText(best).width > width - 32 && --size > 20); ctx.fillText(best, left + 32, y);
  y += 44; ctx.font = body(26); ctx.fillStyle = '#c3cedb'; ctx.fillText(`Rumble against ${rivals(r)}`, left, y); ctx.fillText(`${r.cards === 1 ? 'From a' : 'From'} ${packs}${r.cards === 1 ? '' : 's'}`, left, y + 36);
}
const fitTo = (ctx: CanvasRenderingContext2D, text: string, width: number, size: number) => { while (size > 24 && ctx.measureText(text).width > width) displayFont(ctx, --size, 700); };
type Face = { front: string; tier: Tier };
const load = async (front: string) => { const image = new Image(); image.src = `/api/packs/image/${front}`; await image.decode(); return image; };
/** One card in its case, with a rim in the colour of its rarity. */
function slab(ctx: CanvasRenderingContext2D, front: HTMLImageElement, tier: Tier, at: { x: number; y: number; height: number; tilt: number; most?: number }) {
  const h = at.height, w = Math.min(at.most ?? 400, h * front.naturalWidth / front.naturalHeight), tall = w * front.naturalHeight / front.naturalWidth;
  ctx.save(); ctx.translate(at.x, at.y); ctx.rotate(at.tilt);
  ctx.shadowColor = 'rgba(0,4,12,.75)'; ctx.shadowBlur = 54; ctx.shadowOffsetY = 26; ctx.fillStyle = '#0a1320'; ctx.beginPath(); ctx.roundRect(-w / 2 + 2, -tall / 2 + 2, w - 4, tall - 4, w * 0.045); ctx.fill();
  ctx.shadowColor = 'transparent'; ctx.save(); ctx.beginPath(); ctx.roundRect(-w / 2, -tall / 2, w, tall, w * 0.045); ctx.clip(); ctx.imageSmoothingQuality = 'high'; ctx.drawImage(front, -w / 2, -tall / 2, w, tall);
  const gleam = ctx.createLinearGradient(-w / 2, -tall / 2, w / 2, tall / 2); gleam.addColorStop(0.3, 'rgba(230,242,255,0)'); gleam.addColorStop(0.42, 'rgba(230,242,255,.16)'); gleam.addColorStop(0.5, 'rgba(230,242,255,0)'); ctx.fillStyle = gleam; ctx.fillRect(-w / 2, -tall / 2, w, tall); ctx.restore();
  ctx.strokeStyle = heatColour(Math.max(0.42, TIER_HEAT[tier])); ctx.globalAlpha = 0.75; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(-w / 2, -tall / 2, w, tall, w * 0.045); ctx.stroke(); ctx.restore();
}
/** Places for the cards behind the best one, spread like a hand of cards. */
const FAN = [{ x: -98, y: 0, tilt: -0.17 }, { x: 98, y: 0, tilt: 0.17 }, { x: -148, y: 36, tilt: -0.31 }, { x: 148, y: 36, tilt: 0.31 }];
/** `rumble` makes it the card of a whole game: `others` are the rest of their cards, the best first. */
export async function drawShare(pack: Pick<Pack, 'price' | 'category'>, card: Pull, note = '', real = false, rumble?: Won, others: Face[] = []): Promise<string> {
  const [front, ...behind] = await Promise.all([load(card.front), ...(rumble ? others.slice(0, FAN.length) : []).map(c => load(c.front).then(image => ({ image, tier: c.tier })).catch(() => null)), loadDisplayFont().then(() => null)]) as [HTMLImageElement, ...({ image: HTMLImageElement; tier: Tier } | null)[]], hand = behind.filter(b => b !== null);
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!, won = rumble?.place === 1, warm = heatColour(won ? TIER_HEAT.epic : Math.max(0.42, TIER_HEAT[card.tier]));
  light(ctx, won ? 'epic' : card.tier); // whoever wins the room stands in gold

  // A shade on the right keeps the words readable over the brightest glow.
  const shade = ctx.createLinearGradient(TEXT - 130, 0, TEXT + 120, 0); shade.addColorStop(0, 'rgba(4,8,15,0)'); shade.addColorStop(1, 'rgba(4,8,15,.6)'); ctx.fillStyle = shade; ctx.fillRect(TEXT - 130, 0, W, H);

  // The card, tilted a little, with rounded corners like the case it comes in. After a Rumble the others are behind it.
  for (let i = hand.length - 1; i >= 0; i--) slab(ctx, hand[i]!.image, hand[i]!.tier, { ...FAN[i]!, x: CARD.x + FAN[i]!.x, y: CARD.y + FAN[i]!.y, height: i < 2 ? 374 : 340, most: 240 });
  slab(ctx, front, card.tier, hand.length ? { x: CARD.x, y: CARD.y + 4, height: 436, tilt: 0, most: 300 } : { x: CARD.x, y: CARD.y - 6, height: CARD.height, tilt: CARD.tilt });

  const left = hand.length > 2 ? 566 : TEXT; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  if (rumble) game(ctx, left, pack, card, rumble, warm, real);
  else {
  ctx.font = body(42, 600); const name = lines(ctx, shortName(card, 64), RIGHT - TEXT); let y = name.length > 1 ? 118 : 142;
  ctx.fillStyle = warm; ctx.beginPath(); ctx.arc(TEXT + 11, y - 12, 11, 0, Math.PI * 2); ctx.fill(); ctx.font = body(36, 600); ctx.fillText(`${TIER_NAME[card.tier]} pull`, TEXT + 38, y);
  y += 146; ctx.fillStyle = '#fff'; fit(ctx, money(card.value), RIGHT - TEXT, 150, 700); ctx.fillText(money(card.value), TEXT - 6, y);
  y += 72; ctx.font = body(42, 600); ctx.fillStyle = '#eef3f9'; name.forEach((line, i) => ctx.fillText(line, TEXT, y + i * 52)); y += (name.length - 1) * 52;
  y += 50; ctx.font = body(29); ctx.fillStyle = '#c3cedb'; ctx.fillText(`from a ${money(pack.price)} ${pack.category}${real ? '' : ' demo'} pack`, TEXT, y); if (note) ctx.fillText(note, TEXT, y + 40);
  }

  // The name of the site, as large as anything people have to remember.
  const scale = 252 / WORDMARK.width; ctx.save(); ctx.translate(left, 558 - 21.6 * scale); ctx.scale(scale, scale);
  const half = (x0: number, y0: number, x1: number, y1: number, colours: readonly string[]) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); colours.forEach((c, i) => g.addColorStop([0, .42, 1][i]!, c)); return g; };
  for (const [path, colour] of [[WORDMARK.letters, '#fff'], [WORDMARK.cold, half(143.7, 2.6, 155, 19.7, ['#a9d6ff', '#5ea6f3', '#2f74d6'])], [WORDMARK.hot, half(165.9, 20.7, 154, 3.6, ['#ffd98a', '#ffb13c', '#e08a17'])]] as const) { ctx.fillStyle = colour; ctx.fill(new Path2D(path)); }
  ctx.restore(); displayFont(ctx, 27, 600); ctx.textAlign = 'right'; ctx.fillStyle = '#eef3f9'; ctx.fillText('error402.io', RIGHT, 557);
  for (const quality of [0.9, 0.8, 0.65]) { const made = canvas.toDataURL('image/jpeg', quality); if (made.length < 540_000) return made; }
  throw new Error('The picture could not be made.');
}
