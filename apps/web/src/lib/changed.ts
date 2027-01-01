// After the user's own change, their browser reads the public pages anew (api/conventions.md §10).
// A cookie that holds only a time says so: the public pages send `Vary: Cookie`, so a copy kept
// without it, or with an earlier time, is not used, and CloudFront keeps nothing for a request
// with a cookie. It lives as long as a copy of a page may be served, a stale one too: the club
// list's `max-age` and `stale-while-revalidate` together (./cache.ts).

const COOKIE = "judokisa-changed";
const SECONDS = 360;

/** POSTs that only read, and the session's own requests, which change no page. */
const READS = /\/(search|preview)$|\/auth\//;

/** Whether the answered request changed something: a successful write, not a dry run. */
export function isChange(request: Request, response: Response): boolean {
  if (!response.ok || ["GET", "HEAD", "OPTIONS"].includes(request.method)) return false;
  const url = new URL(request.url);
  return url.searchParams.get("dryRun") !== "true" && !READS.test(url.pathname);
}

/** The cookie of a change made at `time`, as `document.cookie` takes it. */
export function changedCookie(time: number, protocol: string): string {
  const secure = protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${String(time)}; Path=/; Max-Age=${String(SECONDS)}; SameSite=Lax${secure}`;
}
