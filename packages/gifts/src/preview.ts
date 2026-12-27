// What X, Telegram, WhatsApp and Discord show for a gift link or a shared pull: the normal page with other words in its head.
import { giftUrl, money, nth, PICTURE, postText, pullUrl, RIP_API, rivals, shortName, type Gift, type Shared } from './gift.js';

export type Preview = { title: string; about: string; url: string; image: string; alt: string };
export const giftPreview = (gift: Gift, site: string): Preview => ({
  title: gift.friend && gift.size > 1 ? `You got ${gift.size} free ${money(gift.pack.price)} ${gift.pack.category} packs` : `You got a ${money(gift.pack.price)} ${gift.pack.category} pack`, about: `${gift.note ? `${gift.note}. ` : ''}Tap to rip ${gift.friend && gift.size > 1 ? 'them' : 'it'} open on error402. No wallet and no sign-up. Demo pack.`,
  url: giftUrl(gift.id, site), image: `${site}gift-preview.jpg`, alt: 'Metal card packs floating in blue and gold light' });
export const pullPreview = (shared: Shared, site: string): Preview => ({
  title: shared.rumble ? `${shared.rumble.place === 1 ? 'Rumble win' : `${nth(shared.rumble.place)} of ${shared.rumble.seats} in a Rumble`}, ${money(shared.rumble.total)} in cards` : `${shortName(shared.card)}, worth ${money(shared.card.value)}`,
  about: shared.rumble ? `Against ${rivals(shared.rumble)} on error402. Best card: ${shortName(shared.card)}, ${money(shared.card.value)}. Start your own Rumble.` : `Ripped from a ${money(shared.pack.price)} ${shared.pack.category}${shared.real ? '' : ' demo'} pack on error402. Rip your own.`,
  url: pullUrl(shared.id, site), image: `${site}${RIP_API.slice(1)}/${shared.id}.jpg`, alt: postText(shared) });

export const appPreview = (site: string): Preview => ({ title: '402, your agentic wallet', about: 'The phone wallet of error402. Swap, rip packs, send gifts and pay with a QR code. For Android now, iPhone coming soon.', url: `${site}app`, image: `${site}social-preview.jpg`, alt: 'The error402 logo in blue and gold light, with the words: Your agentic DEX' });

const escape = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export function withPreview(html: string, p: Preview): string {
  const type = p.image.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
  const say: Record<string, string> = { description: p.about, 'og:title': p.title, 'og:description': p.about, 'og:url': p.url, 'og:image': p.image, 'og:image:type': type, 'og:image:width': String(PICTURE.width), 'og:image:height': String(PICTURE.height), 'og:image:alt': p.alt, 'twitter:title': p.title, 'twitter:description': p.about, 'twitter:image': p.image, 'twitter:image:alt': p.alt };
  return html.replace(/<title>[^<]*<\/title>/, () => `<title>${escape(p.title)} | error402</title>`).replace(/(<link rel="canonical" href=")[^"]*/, (_, start: string) => start + escape(p.url))
    .replace(/(<meta (?:name|property)="([^"]+)" content=")[^"]*/g, (whole, start: string, name: string) => name in say ? start + escape(say[name]!) : whole);
}
