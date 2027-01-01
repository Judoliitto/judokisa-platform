// The function that calls the site once a minute (README.md "The site's check").
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { check } from "../functions/site-check.ts";

const SITE = "https://site.test";

/** A site that answers each call with the status given for its path. An error means no answer. */
function site(page: number | Error, health: number | Error) {
  const calls: { url: string; cookie: string | null }[] = [];
  const answer: typeof fetch = (url, init) => {
    calls.push({ url: url as string, cookie: new Headers(init?.headers).get("cookie") });
    const status = (url as string).endsWith("/health") ? health : page;
    return status instanceof Error
      ? Promise.reject(status)
      : Promise.resolve(new Response("", { status }));
  };
  return { calls, answer };
}

/** What the function writes while it runs. */
async function run(answer: typeof fetch) {
  const lines: string[] = [];
  const write = mock.method(process.stdout, "write", (line: string) => lines.push(line) > 0);
  try {
    await check(SITE, answer);
    return { lines, failed: false };
  } catch {
    return { lines, failed: true };
  } finally {
    write.mock.restore();
  }
}

test("calls the calendar past the shared cache, and the health check", async () => {
  const { calls, answer } = site(200, 200);
  assert.equal((await run(answer)).failed, false);
  assert.deepEqual(calls, [
    { url: `${SITE}/?menneet=1`, cookie: "site-check=1" },
    { url: `${SITE}/api/v1/health`, cookie: null },
  ]);
});

test("fails when either call doesn't answer 200 in time", async () => {
  const late = new DOMException("late", "TimeoutError");
  for (const [page, health] of [
    [500, 200],
    [200, 503],
    [302, 200],
    [late, 200],
    [200, late],
  ] as const) {
    assert.equal(
      (await run(site(page, health).answer)).failed,
      true,
      `${String(page)} ${String(health)}`,
    );
  }
});

test("logs status codes and times, and no address or answer", async () => {
  const { lines } = await run(site(500, 200).answer);
  assert.equal(lines.length, 1);
  const line = JSON.parse(lines[0] ?? "") as Record<string, unknown>;
  assert.equal(line["pageStatus"], 500);
  assert.equal(line["healthStatus"], 200);
  assert.ok(!lines[0]?.includes("site.test"));
});
