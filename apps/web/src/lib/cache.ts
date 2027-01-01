// Who may keep an answer of the website, and for how long (api/conventions.md §10). A public
// page declares its time in its route's `headers`; `guardCache` has the last word on every page
// and data request, so that nothing else is ever kept.

/** The cache times of the public pages. */
export const PAGE_CACHE = {
  /** The calendar and the competition page: never served stale. */
  minute: "public, max-age=60",
  /** Results and competitor pages (BR-REC-008). */
  live: "public, max-age=5",
  /** The class `public-slow`: the club list. */
  slow: "public, max-age=60, stale-while-revalidate=300",
} as const;

/** Errors, signed-in pages and everything that declares no time. */
export const NOT_CACHED = "private, no-store";

/** The search and the API's documentation are not in the list of §10: they send no header. */
const AS_THEY_ARE = /^(\/en)?\/(haku|api-docs)(\/_\.data|\.data|\/)?$/;

/** What says who asks: a session, or an app key. The same as CloudFront checks (infra/). */
const CREDENTIALS = ["cookie", "authorization", "judokisa-app-key"];

/**
 * Sets the `Cache-Control` that the answer leaves with. The route's `headers` is also used for an
 * answer that is not the page, for example a 404 of a parent route, so the status decides first.
 */
export function guardCache(request: Request, status: number, headers: Headers): void {
  const declared = headers.get("Cache-Control");
  const read = request.method === "GET" || request.method === "HEAD";
  if (status !== 200 || !read || headers.has("Set-Cookie")) {
    headers.set("Cache-Control", NOT_CACHED);
  } else if (declared === null) {
    if (!AS_THEY_ARE.test(new URL(request.url).pathname)) headers.set("Cache-Control", NOT_CACHED);
  } else if (declared.startsWith("public")) {
    // The browser may not reuse a copy from before the user's own change (./changed.ts).
    headers.append("Vary", "Cookie");
    // With a credential the visitor's own browser may keep the page, the shared cache never.
    if (CREDENTIALS.some((name) => request.headers.has(name))) {
      headers.set("Cache-Control", declared.replace(/^public\b/, "private"));
    }
  }
}
