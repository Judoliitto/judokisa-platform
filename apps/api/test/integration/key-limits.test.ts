// The limits of each app key against real PostgreSQL (features/open-api.md BR-API-022).
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  testClock,
  type TransactionRunner,
  uuidv7Generator,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createLogger } from "@judokisa/log";
import { createApp } from "../../src/app.ts";
import { appKeyHash, newAppKey } from "../../src/app-keys/key.ts";
import {
  findOldRequests,
  MAX_COMPETITOR_SEARCHES,
  MAX_REQUESTS,
} from "../../src/app-keys/limits.ts";
import { insertPilotCredential } from "../../src/app-keys/repository.ts";
import { retention } from "../../src/jobs/retention.ts";
import { runJobs } from "../../src/jobs/runner.ts";
import { defineRoute, type Route } from "../../src/route.ts";
import { routes } from "../../src/routes/index.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const NOW = new Date("2027-01-15T12:00:00+02:00");
const MINUTE = 60_000;
const clock = testClock(NOW);
const nextId = uuidv7Generator(clock);
let logs: string[] = [];
let handled = 0;

const read = defineRoute({
  operationId: "readSomething",
  method: "get",
  path: "/something",
  permission: "competition.view_public",
  cache: "public-slow",
  handler: () => {
    handled++;
    return Promise.resolve({ body: {} });
  },
});
/** Counted as a competitor search, like searchCompetitors (app-reads.test.ts has the real one). */
const search: Route = {
  ...read,
  operationId: "searchSomething",
  path: "/search",
  competitorSearch: true,
};
const notOffered = defineRoute({
  operationId: "changeSomething",
  method: "post",
  path: "/something",
  permission: "competition.view_public",
  handler: () => Promise.resolve({ body: {} }),
});

/** One running copy of the API. */
function instance(transactions: TransactionRunner = createTransactionRunner(db.pool())) {
  const app = createApp({
    routes: [read, search, notOffered],
    services: { ...testIntegrations(clock), clock, db: db.pool(), transactions },
    logSink: (line) => logs.push(line),
  });
  return async (key: string | null, path = "/something", method = "GET") => {
    const headers: Record<string, string> = key === null ? {} : { "Judokisa-App-Key": key };
    const response = await app.request(`/api/v1${path}`, { method, headers });
    const body = (await response.json()) as { code?: string };
    return { status: response.status, code: body.code, retry: response.headers.get("retry-after") };
  };
}

async function makeKey(label: string) {
  const key = newAppKey();
  const credential = {
    id: nextId(),
    label,
    secretHash: appKeyHash(key),
    expiresAt: new Date(NOW.getTime() + 24 * 60 * MINUTE),
  };
  await createTransactionRunner(db.pool()).write("test.make_key", (tx) =>
    insertPilotCredential(tx, credential, NOW),
  );
  return { id: credential.id, key };
}

/** Requests the key made earlier. */
async function madeBefore(credentialId: string, count: number, at: Date, isSearch = false) {
  await db.pool().query(
    `INSERT INTO app_requests (id, app_credential_id, is_competitor_search, created_at)
     SELECT gen_random_uuid(), $1, $2, $3 FROM generate_series(1, $4)`,
    [credentialId, isSearch, at, count],
  );
}

async function counted(credentialId: string): Promise<number> {
  const { rows } = await db
    .pool()
    .query<{ n: number }>(
      "SELECT count(*)::int AS n FROM app_requests WHERE app_credential_id = $1",
      [credentialId],
    );
  return rows[0]?.n ?? 0;
}

const LIMITED = { status: 429, code: "rate_limited" };

describe("limits of each app key", () => {
  before(() =>
    migrate(
      createTransactionRunner(db.pool()),
      clock,
      join(import.meta.dirname, "../../../../packages/db/migrations"),
    ),
  );
  beforeEach(async () => {
    clock.set(NOW);
    logs = [];
    handled = 0;
    await db.pool().query("DELETE FROM app_requests");
    await db.pool().query("DELETE FROM app_credentials");
  });

  it("AC-API-016: the 601st request in 5 minutes is refused, and another key isn't affected", async () => {
    const send = instance();
    const first = await makeKey("tester-1");
    const second = await makeKey("tester-2");
    for (let n = 1; n <= MAX_REQUESTS; n++) {
      const { status } = await send(first.key);
      assert.equal(status, 200, `request ${String(n)}`);
    }
    clock.advance(2 * MINUTE);
    assert.deepEqual(await send(first.key), { ...LIMITED, retry: "180" });
    assert.equal(handled, MAX_REQUESTS, "a refused request does no work");
    assert.equal((await send(second.key)).status, 200);
  });

  it("AC-API-016: the 31st competitor search in 5 minutes is refused, and other requests aren't", async () => {
    const send = instance();
    const { key } = await makeKey("tester-2");
    for (let n = 1; n <= MAX_COMPETITOR_SEARCHES; n++) {
      assert.equal((await send(key, "/search")).status, 200, `search ${String(n)}`);
    }
    assert.deepEqual(await send(key, "/search"), { ...LIMITED, retry: "300" });
    assert.equal((await send(key)).status, 200);
  });

  it("BR-API-022: the competitor search is marked as one, and no other operation is", () => {
    const marked = routes.filter((route) => route.competitorSearch);
    assert.deepEqual(
      marked.map((route) => route.operationId),
      ["searchCompetitors"],
    );
  });

  it("BR-API-022: Retry-After is the first second when a request is within the limit again", async () => {
    const send = instance();
    const { id, key } = await makeKey("tester-1");
    // A few over the limit, as when many were sent at once.
    await madeBefore(id, 3, new Date(NOW.getTime() - 4 * MINUTE));
    await madeBefore(id, MAX_REQUESTS - 1, new Date(NOW.getTime() - MINUTE));
    assert.deepEqual(await send(key), { ...LIMITED, retry: "60" });
    clock.advance(MINUTE - 1);
    assert.deepEqual(await send(key), { ...LIMITED, retry: "1" });
    clock.advance(1);
    assert.equal((await send(key)).status, 200);
    assert.deepEqual(await send(key), { ...LIMITED, retry: "180" });
  });

  it("BR-API-022: a search over both limits waits for the later one", async () => {
    const send = instance();
    const { id, key } = await makeKey("tester-1");
    await madeBefore(id, MAX_REQUESTS - 30, new Date(NOW.getTime() - 4 * MINUTE));
    await madeBefore(id, MAX_COMPETITOR_SEARCHES, new Date(NOW.getTime() - 2 * MINUTE), true);
    assert.equal((await send(key)).retry, "60");
    assert.equal((await send(key, "/search")).retry, "180");
  });

  it("BR-API-022: every request with a valid key counts, also a refused operation and an unknown address", async () => {
    const send = instance();
    const { id, key } = await makeKey("tester-1");
    assert.equal((await send(key, "/something", "POST")).status, 403);
    assert.equal((await send(key, "/nothing-here")).status, 404);
    assert.equal(await counted(id), 2);
    await madeBefore(id, MAX_REQUESTS - 2, NOW);
    for (const [path, method] of [
      ["/something", "POST"],
      ["/nothing-here", "GET"],
    ] as const) {
      assert.equal((await send(key, path, method)).status, 429);
    }
    assert.equal(await counted(id), MAX_REQUESTS, "a request over the limit isn't counted");
  });

  it("BR-API-022: a visitor and a wrong key are not counted", async () => {
    const send = instance();
    assert.equal((await send(null)).status, 200);
    assert.equal((await send(newAppKey())).status, 401);
    const { rows } = await db.pool().query("SELECT id FROM app_requests");
    assert.equal(rows.length, 0);
  });

  it("BR-API-022: two running copies of the API share the count", async () => {
    const copies = [instance(), instance()] as const;
    const { id, key } = await makeKey("tester-1");
    await madeBefore(id, MAX_REQUESTS - 4, NOW);
    for (let n = 0; n < 4; n++) assert.equal((await copies[n % 2 === 0 ? 0 : 1](key)).status, 200);
    for (const send of copies) assert.equal((await send(key)).status, 429);
  });

  it("§10: requests at the same time never conflict, fail or lose count", async () => {
    const retries: string[] = [];
    const copies = [1, 2].map(() =>
      instance(createTransactionRunner(db.pool(), { onRetry: ({ code }) => retries.push(code) })),
    );
    const { id, key } = await makeKey("tester-1");
    const burst = (count: number) =>
      Promise.all(Array.from({ length: count }, (_, n) => (copies[n % 2] ?? instance())(key)));
    assert.ok((await burst(60)).every(({ status }) => status === 200));
    assert.equal(await counted(id), 60);

    // Near the limit a few may pass over it, but no request gets anything but 200 or 429.
    await madeBefore(id, MAX_REQUESTS - 65, NOW);
    const statuses = (await burst(40)).map(({ status }) => status);
    assert.ok(statuses.every((status) => status === 200 || status === 429));
    assert.ok(statuses.filter((status) => status === 200).length >= 5);
    assert.equal((await burst(1))[0]?.status, 429);
    assert.deepEqual(retries, []);
  });

  it("BR-DEV-008: a request whose count is retried counts once", async () => {
    const send = instance(
      createTransactionRunner(db.pool(), { forcedConflicts: ["app_key.count_request"] }),
    );
    const { id, key } = await makeKey("tester-1");
    await madeBefore(id, MAX_REQUESTS - 1, NOW);
    assert.equal((await send(key)).status, 200);
    assert.equal(await counted(id), MAX_REQUESTS);
    assert.equal((await send(key)).status, 429);
  });

  it("BR-API-022: if a request can't be counted it gets 503 and does no work, and the log has no key", async () => {
    const send = instance({
      write: () => Promise.reject(new Error("the database refused")),
    });
    const { id, key } = await makeKey("tester-1");
    assert.deepEqual(await send(key), {
      status: 503,
      code: "service_unavailable",
      retry: "5",
    });
    assert.equal(handled, 0);
    assert.equal((await send(null)).status, 200, "a visitor isn't affected");
    const log = logs.join("\n");
    assert.match(log, /app_key\.count_failed/);
    assert.ok(log.includes(id));
    assert.ok(!log.includes(key));
  });

  it("the retention job deletes the rows that no longer count", async () => {
    const { id } = await makeKey("tester-1");
    await madeBefore(id, 700, new Date(NOW.getTime() - 5 * MINUTE));
    await madeBefore(id, 2, new Date(NOW.getTime() - 5 * MINUTE + 1));
    const [result] = await runJobs([retention], {
      services: {
        ...testIntegrations(clock),
        clock,
        db: db.pool(),
        transactions: createTransactionRunner(db.pool()),
      },
      log: createLogger({ sink: () => undefined }),
    });
    assert.equal(result?.ok, true);
    assert.equal(await counted(id), 2);
  });

  it("finds at most as many old rows as one run handles", async () => {
    const { id } = await makeKey("tester-1");
    await madeBefore(id, 5, new Date(NOW.getTime() - 5 * MINUTE));
    assert.equal((await findOldRequests(db.pool(), NOW, 3)).length, 3);
    assert.equal((await findOldRequests(db.pool(), NOW)).length, 5);
  });
});
