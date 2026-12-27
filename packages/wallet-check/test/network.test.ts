import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { canChangeNetwork, networkScope, isNetwork } from '../src/network';
import MainnetApp from '../src/live/MainnetApp';
import { SolanaApp } from '../src/SolanaApp';
// Our server has answered that swaps are closed, unless a test says that it has not answered yet.
const switched = vi.hoisted(() => ({ answered: true }));
vi.mock('../src/live/switch', async original => ({ ...await original<typeof import('../src/live/switch')>(), useAnswered: () => switched.answered }));

describe('network separation', () => {
  it('blocks switching during any pending request or unavailable lock storage', () => {
    expect(canChangeNetwork(false, 0, true)).toBe(true);
    expect(canChangeNetwork(true, 0, true)).toBe(false);
    expect(canChangeNetwork(false, 1, true)).toBe(false);
    expect(canChangeNetwork(false, 0, false)).toBe(false);
  });
  it('uses different cache identities for each chain and account', () => {
    const scopes = ['zksys-testnet', 'solana-devnet', 'solana-mainnet', 'avalanche-mainnet'].map(value => {
      if (!isNetwork(value)) throw new Error('Invalid fixture');
      return networkScope(value, 'same-user', 'balance');
    });
    expect(new Set(scopes).size).toBe(4);
    expect(networkScope('solana-devnet', 'a', 'balance')).not.toBe(networkScope('solana-devnet', 'b', 'balance'));
    expect(isNetwork('toString')).toBe(false);
  });
  it('main networks open their own page, which offers swaps and never test pools', () => {
    const html = renderToStaticMarkup(createElement(MainnetApp, { network: 'solana-mainnet', onNetwork: () => {} }));
    expect(html).toContain('SOL'); expect(html).toContain('Swaps open soon'); expect(html).not.toContain('Enter an amount');
    for (const no of ['Run billing example', 'TSYS / ZKSYS', 'Pali', 'Pools', 'Short']) expect(html).not.toContain(no);
    const avalanche = renderToStaticMarkup(createElement(MainnetApp, { network: 'avalanche-mainnet', onNetwork: () => {} }));
    expect(avalanche).toContain('AVAX'); expect(avalanche).toContain('KyberSwap'); expect(avalanche).toContain('Swaps open soon');
  });
  it('says nothing about closed swaps before our server has answered, and lets nobody swap yet', () => {
    switched.answered = false;
    try {
      for (const network of ['solana-mainnet', 'avalanche-mainnet'] as const) {
        const html = renderToStaticMarkup(createElement(MainnetApp, { network, onNetwork: () => {} }));
        expect(html).not.toContain('Swaps open soon'); expect(html).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Connect wallet/);
      }
    } finally { switched.answered = true; }
  });
  it('Avalanche says that pools are coming, and takes no deposit', () => {
    const page = (network: 'avalanche-mainnet' | 'solana-mainnet') => renderToStaticMarkup(createElement(MainnetApp, { network, onNetwork: () => {}, start: 'pools' }));
    const html = page('avalanche-mainnet');
    expect(html).toContain('Pools on Avalanche'); expect(html).toContain('Coming soon'); expect(html).toContain('nobody can deposit here');
    expect(html).not.toContain('<input'); expect(html).not.toMatch(/\d%/);
    // Solana has no pools tab, so a visit that arrives with one opens Trade.
    expect(page('solana-mainnet')).not.toContain('Pools'); expect(page('solana-mainnet')).toContain('Swaps open soon');
  });
  it('devnet labels the simulation and displays the actual fee split', () => {
    const html = renderToStaticMarkup(createElement(SolanaApp, { start: 'trade', onNetwork: () => {} }));
    expect(html).toContain('10.000000'); expect(html).toContain('90.000000');
    expect(html).toContain('Run billing example'); expect(html).toContain('Simulated amounts only');
    expect(html).toContain('No live price'); expect(html).toContain('AI balance');
    expect(html).not.toContain('9000');
  });
});
