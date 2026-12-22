import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { canChangeNetwork, networkScope, isNetwork } from '../src/network';
import { SolanaApp } from '../src/SolanaApp';

describe('network separation', () => {
  it('blocks switching during any pending request or unavailable lock storage', () => {
    expect(canChangeNetwork(false, 0, true)).toBe(true);
    expect(canChangeNetwork(true, 0, true)).toBe(false);
    expect(canChangeNetwork(false, 1, true)).toBe(false);
    expect(canChangeNetwork(false, 0, false)).toBe(false);
  });
  it('uses different cache identities for each chain and account', () => {
    const scopes = ['zksys-testnet', 'solana-devnet', 'solana-mainnet'].map(value => {
      if (!isNetwork(value)) throw new Error('Invalid fixture');
      return networkScope(value, 'same-user', 'balance');
    });
    expect(new Set(scopes).size).toBe(3);
    expect(networkScope('solana-devnet', 'a', 'balance')).not.toBe(networkScope('solana-devnet', 'b', 'balance'));
    expect(isNetwork('toString')).toBe(false);
  });
  it('mainnet has no live execution or demo action', () => {
    const html = renderToStaticMarkup(createElement(SolanaApp, { network: 'solana-mainnet', onNetwork: () => {} }));
    expect(html).toContain('Real-money actions disabled');
    expect(html).not.toContain('Run billing example');
    expect(html).not.toContain('TSYS / ZKSYS');
    expect(html).not.toContain('Pali');
    expect(html).toContain('Trading not enabled');
  });
  it('devnet labels the simulation and displays the actual fee split', () => {
    const html = renderToStaticMarkup(createElement(SolanaApp, { network: 'solana-devnet', onNetwork: () => {} }));
    expect(html).toContain('10.000000'); expect(html).toContain('90.000000');
    expect(html).toContain('Run billing example'); expect(html).toContain('Simulated amounts only');
    expect(html).toContain('No live price'); expect(html).toContain('AI balance');
    expect(html).not.toContain('9000');
  });
});
