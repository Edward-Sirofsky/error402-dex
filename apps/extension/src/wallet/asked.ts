// What our website asked for, kept in the browser's memory until the owner has answered. Every question is an entry of its own,
// so the service worker, which writes them down, and the wallet's window, which answers them, never overwrite each other.
import type { Ask, Reply } from '../../../../packages/pair/src/pair';
import { ONE, type ToPage } from '../../../../packages/pair/src/near';
export type Question = Exclude<Ask, { do: 'drop' }>;
export type Asked = { key: string; tab: number; /** The exact page, so that an answer never reaches another one in the same tab. */ doc: string; id: string; origin: string; at: number; what: { do: 'connect' } | Question; taken?: true; /** On its way, with its number if it is known. */ sent?: string | true; dropped?: true };
export const ASKED = 'ask.', WINDOW = 'window', MOST_OPEN = 5;
export const numberOf = (a: Asked): number => a.what.do === 'connect' ? ONE : a.what.n;
export const listOf = (all: Record<string, unknown>): Asked[] => Object.entries(all).filter(([k]) => k.startsWith(ASKED)).map(([, v]) => v as Asked).sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
export const allAsked = async (): Promise<Asked[]> => listOf(await chrome.storage.session.get(null));
export const tell = (a: Asked, say: ToPage): Promise<void> => chrome.tabs.sendMessage(a.tab, { id: a.id, say }, { documentId: a.doc }).then(() => {}, () => {});
/** Is the page that asked still open? */
export const there = (a: Asked): Promise<boolean> => chrome.tabs.sendMessage(a.tab, { ping: true }, { documentId: a.doc }).then(r => r === true, () => false);
export const NO = 'You said no in 402.', LATE = 'The website took this back, so nothing was sent.';
/** What the website hears when the window was closed. Something that was already on its way may still arrive. */
export const closedReply = (a: Asked): Reply => a.taken ? { do: 'no', n: numberOf(a), say: 'The 402 window was closed before the end. Look at Activity in 402 before you try again.', sent: true, ...(typeof a.sent === 'string' ? { id: a.sent } : {}) } : { do: 'no', n: numberOf(a), say: NO, closed: true };
