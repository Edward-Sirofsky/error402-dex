// What X, Telegram, WhatsApp and Discord show for a gift link or a shared pull: the normal page with other words in its head.
import { giftUrl, money, PICTURE, postText, pullUrl, RIP_API, shortName, type Gift, type Shared } from './gift.js';

export type Preview = { title: string; about: string; url: string; image: string; alt: string };
export const giftPreview = (gift: Gift, site: string): Preview => ({
  title: `You got a ${money(gift.pack.price)} ${gift.pack.category} pack`, about: `${gift.note ? `${gift.note}. ` : ''}Tap to rip it open on error402. No wallet and no sign-up. Demo pack.`,
  url: giftUrl(gift.id, site), image: `${site}gift-preview.jpg`, alt: 'Metal card packs floating in blue and gold light' });
export const pullPreview = (shared: Shared, site: string): Preview => ({
  title: `${shortName(shared.card)}, worth ${money(shared.card.value)}`, about: `Ripped from a ${money(shared.pack.price)} ${shared.pack.category}${shared.real ? '' : ' demo'} pack on error402. Rip your own.`,
  url: pullUrl(shared.id, site), image: `${site}${RIP_API.slice(1)}/${shared.id}.jpg`, alt: postText(shared) });

const escape = (text: string) => text.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export function withPreview(html: string, p: Preview): string {
  const type = p.image.endsWith('.jpg') ? 'image/jpeg' : 'image/png';
  const say: Record<string, string> = { description: p.about, 'og:title': p.title, 'og:description': p.about, 'og:url': p.url, 'og:image': p.image, 'og:image:type': type, 'og:image:width': String(PICTURE.width), 'og:image:height': String(PICTURE.height), 'og:image:alt': p.alt, 'twitter:title': p.title, 'twitter:description': p.about, 'twitter:image': p.image, 'twitter:image:alt': p.alt };
  return html.replace(/<title>[^<]*<\/title>/, () => `<title>${escape(p.title)} | error402</title>`).replace(/(<link rel="canonical" href=")[^"]*/, (_, start: string) => start + escape(p.url))
    .replace(/(<meta (?:name|property)="([^"]+)" content=")[^"]*/g, (whole, start: string, name: string) => name in say ? start + escape(say[name]!) : whole);
}
