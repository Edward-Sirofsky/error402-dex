// The private link of a sponsor request: https://…/#sponsor=<key>. The part after # never reaches any server.
export const sponsorLink = (hash = typeof window === 'undefined' ? '' : window.location.hash): string | null => /^#sponsor=([A-Za-z0-9_-]{20,32})$/.exec(hash)?.[1] ?? null;
export const linkTo = (key: string): string => `${window.location.origin}/#sponsor=${key}`;
