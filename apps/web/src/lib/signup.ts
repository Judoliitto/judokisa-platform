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
