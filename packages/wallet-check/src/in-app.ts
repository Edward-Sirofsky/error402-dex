// True inside the 402 app, which shows this page in a frame. Its wallet cannot pay for packs from here yet, so only demo packs
// are offered there. Swaps have their own page in the app.
export const inApp = typeof window !== 'undefined' && '__402' in window;
/** In the app the phone answers in the hand as well: a push, or a card's own answer, which grows with its rarity. */
export function feel(kind: 'step' | 'press' | 'good' | 'common' | 'uncommon' | 'rare' | 'epic'): void {
  if (inApp) try { (window as unknown as { ReactNativeWebView: { postMessage: (text: string) => void } }).ReactNativeWebView.postMessage(JSON.stringify({ do: 'feel', kind })); } catch { /* an app without this */ }
}
