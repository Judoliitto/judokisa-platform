// A new identity's access token, between "Sign in with another email" and the first-time
// profile (features/identity-accounts.md BR-ID-010). Kept in page memory only, never in browser
// storage or history state (§4): reloading the page means signing in again.
let pending: string | null = null;

export function rememberNewIdentity(accessToken: string | null) {
  pending = accessToken;
}

export function newIdentityToken() {
  return pending;
}

/** "14.3.2017" → "2017-03-14"; null when it is not a d.m.yyyy calendar date. */
export function isoFromFinnishDate(value: string): string | null {
  const match = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(value.trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${String(year)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
