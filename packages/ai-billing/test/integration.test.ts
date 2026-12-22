import { describe, expect, it, vi } from 'vitest';
import { runBillingPreview, parseUsdc } from '../src/preview.js';
import { completionFromResponse, completeText, usdToMicros } from '../src/openrouter.js';

describe('site billing preview', () => {
  it('uses the existing engine to conserve the purchase balance', () => {
    const result = runBillingPreview('solana-devnet', '100');
    expect(result).toMatchObject({ mode: 'simulation', feeUsdc: '10.000000', poolUsdc: '90.000000', receivedErr: '9000.000000', reservedErr: '10.100000', spentErr: '2.020000', releasedErr: '8.080000', remainingErr: '8997.980000' });
    expect(result.steps.map(step => step.action)).toEqual(['deposit', 'reserve', 'usage', 'release', 'treasury-claim', 'treasury-confirm']);
  });
  it('refuses mainnet and zkSYS input rather than mixing networks', () => {
    for (const network of ['solana-mainnet', 'zksys-testnet', undefined]) expect(() => runBillingPreview(network, '100')).toThrow();
  });
  it('isolates repeated previews instead of accumulating fictional balances', () => {
    expect(runBillingPreview('solana-devnet', '100')).toEqual(runBillingPreview('solana-devnet', '100'));
  });
  it.each(['-1', '0', '1001', '1e2', '1.0000001', 'NaN', ' 10', '01', '', '9'.repeat(100)])('rejects malformed or out-of-range amount %s', value => {
    expect(() => parseUsdc(value)).toThrow();
  });
});

describe('provider transport', () => {
  it('parses exact decimal costs, exponent notation, and sub-microdollar charges', () => {
    expect(usdToMicros('0.02')).toBe(20_000n);
    expect(usdToMicros(0.0000001)).toBe(1n);
    expect(usdToMicros('1.23456789')).toBe(1_234_568n);
    expect(usdToMicros('0')).toBe(0n);
  });
  it.each([undefined, null, -1, Infinity, NaN, '-0.02', 'junk', {}, '1e100'])('retains the hold on invalid usage %#', value => {
    expect(() => usdToMicros(value)).toThrow('retain the reservation');
  });
  it('does not interpret missing usage as a free request', () => {
    expect(() => completionFromResponse({ id: 'example', choices: [{ message: { content: 'hello' } }] })).toThrow();
  });
  it('uses the fixed official endpoint and never retries a failed request', async () => {
    const transport = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: 'demo-response', choices: [{ message: { content: 'Mock answer' } }], usage: { cost: 0.02 } }), { status: 200 }));
    const response = await completeText({ apiKey: 'DUMMY_TEST_ONLY', model: 'test/model', prompt: 'Example', maxOutputTokens: 10 }, transport);
    expect(response.costUsdMicros).toBe(20_000n);
    expect(transport).toHaveBeenCalledTimes(1);
    expect(transport.mock.calls[0]?.[0]).toBe('https://openrouter.ai/api/v1/chat/completions');
    expect(transport.mock.calls[0]?.[1].redirect).toBe('error');
    const failed = vi.fn().mockRejectedValue(new Error('private upstream detail'));
    await expect(completeText({ apiKey: 'DUMMY_TEST_ONLY', model: 'test/model', prompt: 'Example', maxOutputTokens: 10 }, failed)).rejects.toThrow('outcome unknown');
    expect(failed).toHaveBeenCalledTimes(1);
  });
});
