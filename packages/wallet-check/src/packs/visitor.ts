// Who this browser is to the gift server: one random key, made here and kept here. No account, no name, no wallet.
const PLACE = 'error402-visitor', KEY = /^[A-Za-z0-9_-]{43}$/;
let mine = '';
export function visitor(): string {
  if (mine) return mine;
  try { mine = localStorage.getItem(PLACE) ?? ''; } catch { /* private browsing: the key lasts as long as the page */ }
  if (!KEY.test(mine)) {
    mine = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    try { localStorage.setItem(PLACE, mine); } catch { /* see above */ }
  }
  return mine;
}
export async function askGifts<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body), headers: { authorization: `Bearer ${visitor()}`, ...(body ? { 'content-type': 'application/json' } : {}) } }).catch(() => null);
  const data = await response?.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response?.ok || !data) throw new Error(data?.error ?? 'No connection. Check your internet and try again.');
  return data;
}
