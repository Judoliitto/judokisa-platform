// AC-OPS-010: the health check (specs/operations.md §3, BR-OPS-015). Its answer on a real database
// and in closed mode: integration/closed-mode.test.ts.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { API_BASE, createApp } from "../src/app.ts";
import type { Database } from "../src/route.ts";
import { DATABASE_LIMIT_MS, HEALTH_PATH } from "../src/routes/health.ts";
import { routes } from "../src/routes/index.ts";
import { testServices } from "./services.ts";

async function check(query: () => Promise<unknown>) {
  const lines: string[] = [];
  const app = createApp({
    routes,
    access: "closed",
    services: {
      ...testServices("2026-11-22T10:00:00+02:00"),
      db: { query: query as Database["query"] },
    },
    logSink: (line) => lines.push(line),
  });
  const response = await app.request(API_BASE + HEALTH_PATH);
  return { response, body: await response.text(), lines };
}

/** The 503, which looks the same whatever went wrong. */
function assertUnavailable({ response, body }: Awaited<ReturnType<typeof check>>): void {
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const { traceId, ...rest } = JSON.parse(body) as Record<string, unknown>;
  assert.equal(traceId, response.headers.get("x-request-id"));
  assert.deepEqual(rest, {
    type: "https://judokisa.fi/api/problems/service-unavailable",
    title: "Service unavailable",
    status: 503,
    code: "service_unavailable",
    detail: "Try again later.",
  });
}

describe("GET /health", () => {
  it("AC-OPS-010: 200 without a body, never cached, and nothing in the log", async () => {
    const { response, body, lines } = await check(() => Promise.resolve({ rows: [] }));
    assert.equal(response.status, 200);
    assert.equal(body, "");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(lines, []);
  });

  it("AC-OPS-010: 503 without the reason when the database refuses; the log has its kind", async () => {
    const answer = await check(() =>
      Promise.reject(new Error("connect ECONNREFUSED db.example.com:5432")),
    );
    assertUnavailable(answer);
    const events = answer.lines.map((line) => (JSON.parse(line) as { event: string }).event);
    assert.deepEqual(events, ["health.database_unreachable", "api.response"]);
    assert.doesNotMatch(answer.lines.join("\n"), /example\.com|ECONNREFUSED/);
  });

  it("AC-OPS-010: 503 in time when the database doesn't answer", async () => {
    const start = performance.now();
    const answer = await check(() => new Promise(() => undefined));
    const took = performance.now() - start;
    assertUnavailable(answer);
    assert.match(answer.lines.join("\n"), /"errorType":"HealthTimeoutError"/);
    assert.ok(took < DATABASE_LIMIT_MS + 900, `took ${String(Math.round(took))} ms`);
  });

  it("AC-OPS-010: the description for outside apps doesn't show it", async () => {
    const app = createApp({
      routes,
      services: testServices("2026-11-22T10:00:00+02:00"),
      logSink: () => undefined,
    });
    const response = await app.request(`${API_BASE}/openapi.json`);
    assert.equal(response.status, 200);
    assert.doesNotMatch(await response.text(), /health/i);
  });
});
