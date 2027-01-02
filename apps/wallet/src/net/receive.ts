// What the page for receiving says and draws, for the phone app and the browser extension.
import qrcode from 'qrcode-generator';
import type { Net } from './networks';

/** Level Q still reads with a quarter of it covered, which leaves room for the logo in the middle. */
export function qrCells(text: string): boolean[][] { const q = qrcode(0, 'Q'); q.addData(text); q.make(); const n = q.getModuleCount(); return Array.from({ length: n + 4 }, (_, y) => Array.from({ length: n + 4 }, (_, x) => x > 1 && y > 1 && x < n + 2 && y < n + 2 && q.isDark(y - 2, x - 2))); }
export const FOR: Record<Net, string> = {
  bitcoin: 'For Bitcoin only. A payment usually needs about ten minutes to be confirmed.', ethereum: 'For ETH and coins on Ethereum. Coins from another network will not show up here.', solana: 'For SOL and coins on Solana only.',
  avalanche: 'For AVAX and coins on Avalanche C-Chain. Coins from another network will not show up here.', zksys: 'Test network. Only for test coins, which are worth nothing.',
};
