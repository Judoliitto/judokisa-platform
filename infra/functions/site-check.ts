// Calls the site as a visitor would, once a minute (README.md "The site's check"). A run that fails
// counts as one error of the function, and the alarm watches that number. It logs only status codes
// and times: nothing of the answers.
import { createLogger } from "@judokisa/log";

/** Far more than a cold start of the website and the API takes. */
const LIMIT = 10_000;

async function call(fetch: typeof globalThis.fetch, url: string, cookie?: string) {
  const started = Date.now();
  let status = 0;
  try {
    const answer = await fetch(url, {
      headers: cookie ? { cookie } : {},
      redirect: "manual",
      signal: AbortSignal.timeout(LIMIT),
    });
    // The whole body, so that an answer that stops halfway fails too.
    await answer.arrayBuffer();
    status = answer.status;
  } catch {
    // No answer, or not in time: 0.
  }
  return { status, ms: Date.now() - started };
}

export async function check(
  site: string | undefined,
  fetch: typeof globalThis.fetch = globalThis.fetch,
): Promise<void> {
  if (!site) throw new Error("Set SITE_URL.");
  const [page, health] = await Promise.all([
    // The calendar with its past list, which reads the API and the database. A cookie of any kind
    // takes the request past CloudFront's shared cache, which would answer with an old page.
    call(fetch, `${site}/?menneet=1`, "site-check=1"),
    // Never cached, and 503 when the database doesn't answer (BR-OPS-015).
    call(fetch, `${site}/api/v1/health`),
  ]);
  const up = page.status === 200 && health.status === 200;
  createLogger()[up ? "info" : "error"]("site.checked", {
    pageStatus: page.status,
    pageMs: page.ms,
    healthStatus: health.status,
    healthMs: health.ms,
  });
  if (!up) throw new Error("The site check failed.");
}

export const handler = () => check(process.env["SITE_URL"]);
