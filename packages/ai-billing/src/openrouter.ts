import { ceilDiv } from './money.js';

export class UsagePendingError extends Error {
  constructor() { super('Provider usage is unavailable or invalid; retain the reservation and reconcile.'); }
}
/** Decimal/exponent parsing avoids floating-point multiplication of monetary amounts. */
export function usdToMicros(value: unknown): bigint {
  if ((typeof value !== 'string' && typeof value !== 'number') || (typeof value === 'number' && !Number.isFinite(value))) throw new UsagePendingError();
  const text = String(value);
  if (text.length > 100) throw new UsagePendingError();
  const match = /^(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(text);
  if (!match) throw new UsagePendingError();
  const exponent = Number(match[3] ?? 0);
  if (!Number.isSafeInteger(exponent) || Math.abs(exponent) > 30) throw new UsagePendingError();
  const digits = BigInt(match[1]! + (match[2] ?? ''));
  const scale = 6 + exponent - (match[2]?.length ?? 0);
  return scale >= 0 ? digits * 10n ** BigInt(scale) : ceilDiv(digits, 10n ** BigInt(-scale));
}
export interface ProviderCompletion { id: string; text: string; costUsdMicros: bigint }
export function completionFromResponse(value: unknown): ProviderCompletion {
  if (!value || typeof value !== 'object') throw new UsagePendingError();
  const data = value as { id?: unknown; usage?: { cost?: unknown }; choices?: { message?: { content?: unknown } }[] };
  if (typeof data.id !== 'string' || !data.id || !Array.isArray(data.choices) || typeof data.choices[0]?.message?.content !== 'string') throw new UsagePendingError();
  return { id: data.id, text: data.choices[0].message!.content as string, costUsdMicros: usdToMicros(data.usage?.cost) };
}
/** Server-only transport. Not exposed by the preview server. No retry on ambiguous failures.
 * Caller must authenticate, validate model pricing, reserve funds and durably record dispatch first.
 * max_tokens is an output limit, NOT a dollar spending guarantee. Streaming is a separate next milestone.
 */
export async function completeText(input: { apiKey: string; model: string; prompt: string; maxOutputTokens: number }, transport: typeof fetch = fetch): Promise<ProviderCompletion> {
  if (!input.apiKey || !input.model || !input.prompt || input.prompt.length > 32_000 || !Number.isSafeInteger(input.maxOutputTokens) || input.maxOutputTokens < 1 || input.maxOutputTokens > 4096) throw new Error('Invalid provider request');
  let response: Response;
  try {
    response = await transport('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(60_000),
      headers: { Authorization: `Bearer ${input.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: input.model, messages: [{ role: 'user', content: input.prompt }], max_tokens: input.maxOutputTokens, stream: false }),
    });
  } catch { throw new Error('Provider request outcome unknown; do not retry or release funds automatically.'); }
  if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}; reconcile the request before releasing funds.`);
  let data: unknown;
  try { data = await response.json(); } catch { throw new UsagePendingError(); }
  return completionFromResponse(data);
}
