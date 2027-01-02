import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { logoOf, WalletChoices } from '../src/live/WalletChoices';
import { type Found, otherWallets } from '../src/live/wallets';
const PAGE = 'https://beta.error402.io/#trade', wallet = (name: string, icon: string | null = null): Found => ({ name, icon, connect: async () => null }), names = (l: { name: string; note: string }[]) => l.map(w => `${w.name}: ${w.note}`), text = (html: string) => html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
it('puts wallets that are here first, in a fixed order, and says where to get the rest', () => {
  expect(names(otherWallets('solana', [wallet('Glow'), wallet('Phantom'), wallet('MetaMask')], PAGE, false, () => {}))).toEqual(['MetaMask: Ready', 'Phantom: Ready', 'Glow: Ready', 'Solflare: Get it', 'Backpack: Get it', 'Jupiter: Get it']);
  expect(names(otherWallets('avalanche', [wallet('Rabby Wallet')], PAGE, false, () => {}))).toEqual(['Rabby Wallet: Ready', 'MetaMask: Get it', 'Core: Get it']);
  expect(names(otherWallets('solana', [wallet('Phantom')], PAGE, false, () => {}, 'Phantom'))[0]).toBe('Phantom: Confirm…');
});
it('opens this page inside the wallet apps on a phone, or only shows the wallet whose browser this is', () => {
  const list = otherWallets('solana', [], PAGE, true, () => {}); expect(names(list)).toEqual(['MetaMask: Open app', 'Phantom: Open app', 'Solflare: Open app', 'Backpack: Open app']); for (const w of list) expect(w.url).toMatch(/^https:\/\/(metamask\.app\.link|phantom\.app|solflare\.com|backpack\.app)\//);
  expect(names(otherWallets('solana', [wallet('Phantom')], PAGE, true, () => {}))).toEqual(['Phantom: Ready']);
});
it('has a real logo on our own site for every wallet it names', async () => {
  const { existsSync, readFileSync } = await import(/* @vite-ignore */ 'node:fs' as string) as { existsSync(file: URL): boolean; readFileSync(file: URL, as: 'utf8'): string };
  for (const name of ['MetaMask', 'Phantom', 'Solflare', 'Backpack', 'Jupiter', 'Core', 'Rabby', 'Rabby Wallet', 'Pali']) { const at = logoOf(name); expect(at, name).toMatch(/^\/wallets\/[a-z]+\.(svg|png)$/); const file = new URL(`../public${at}`, import.meta.url); expect(existsSync(file), name).toBe(true); if (at!.endsWith('.svg')) expect(readFileSync(file, 'utf8')).not.toMatch(/<script|\son\w+=|href=|foreignObject|<style/i); }
  expect(logoOf('Somebody else')).toBeNull(); expect(logoOf('constructor')).toBeNull();
});
it('shows our browser wallet first, then the phone, then the others', () => {
  const html = (here: boolean | null) => text(renderToStaticMarkup(createElement(WalletChoices, { here, onHere: () => {}, onPhone: () => {}, others: [{ name: 'MetaMask', note: 'Get it', url: 'https://metamask.io/download' }] })));
  expect(html(true)).toMatch(/402 in your browser\|Ready to connect.*402 on your phone.*Other wallets.*MetaMask/); expect(html(false)).toMatch(/402 in your browser\|Coming soon to the Chrome Web Store.*402 on your phone/); expect(html(null)).not.toContain('402 in your browser');
});
