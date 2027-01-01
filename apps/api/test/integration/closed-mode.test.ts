// Open and closed mode against real PostgreSQL (features/open-api.md, slice 8b). Keys are made at run
// time with the real command.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { runAppKeyCli } from "../../src/app-keys/cli.ts";
import { newAppKey } from "../../src/app-keys/key.ts";
import type { ApiAccess } from "../../src/config.ts";
import type { Database } from "../../src/route.ts";
import { routes } from "../../src/routes/index.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const repositoryRoot = join(import.meta.dirname, "..", "..", "..", "..");
const dbPackage = join(repositoryRoot, "packages", "db");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));

/** The queries of the last requests, to show that a refused one looks nothing up. */
let queries: string[] = [];
const spied: Database = {
  query: (text: string, values?: unknown[]) => {
    queries.push(text);
    return db.pool().query(text, values);
  },
};

async function command(...args: string[]): Promise<string> {
  const lines: string[] = [];
  const env = {
    JUDOKISA_ENV: "local",
    JUDOKISA_CLOCK: clock.now().toISOString(),
    ...db.env(),
  };
  const code = await runAppKeyCli({ args, env, print: (line) => lines.push(line) });
  assert.equal(code, 0);
  return lines.join("\n");
}

async function make(label: string) {
  const text = await command("make", label, "2026-12-31");
  return {
    id: /ID: +(\S+)/.exec(text)?.[1] ?? "",
    key: /Key: +(\S+)/.exec(text)?.[1] ?? "",
  };
}

async function send(access: ApiAccess, path: string, init: RequestInit = {}) {
  queries = [];
  const app = createApp({
    routes,
    access,
    services: {
      ...testIntegrations(clock),
      clock,
      db: spied,
      transactions: createTransactionRunner(db.pool()),
    },
    logSink: () => undefined,
  });
  const response = await app.request(path, init);
  const { "x-request-id": requestId, ...headers } = Object.fromEntries(response.headers);
  const text = await response.text();
  return {
    status: response.status,
    headers,
    // The request ID is the only thing that may differ between two refusals.
    body: requestId === undefined ? text : text.replaceAll(requestId, "<request>"),
  };
}

const withKey = (key: string) => ({ headers: { "Judokisa-App-Key": key } });
const SLOW = "max-age=60, stale-while-revalidate=300";

describe("open and closed mode on the seeded database", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(dbPackage, "migrations"));
    await seed(runner, join(dbPackage, "seed"), await readSeedSources(repositoryRoot));
  });

  beforeEach(async () => {
    await db.pool().query("DELETE FROM app_credentials");
  });

  describe("AC-API-010: closed mode refuses everyone without a key, except for the description", () => {
    const REFUSED = {
      status: 401,
      headers: { "cache-control": "private, no-store", "content-type": "application/problem+json" },
      body: JSON.stringify({
        type: "https://judokisa.fi/api/problems/unauthenticated",
        title: "Unauthenticated",
        status: 401,
        code: "unauthenticated",
        traceId: "<request>",
        detail: "A valid credential is needed for this operation.",
      }),
    };

    it("AC-API-010: the list, a missing competition and an unknown address get the same 401", async () => {
      for (const path of [
        "/api/v1/competitions",
        "/api/v1/competitions/savon-judo-2026",
        "/api/v1/competitions/no-such-competition",
        "/api/v1/nothing-here",
      ]) {
        assert.deepEqual(await send("closed", path), REFUSED, path);
        assert.deepEqual(queries, [], "nothing is looked up");
      }
    });

    it("BR-API-024: so does any other address, method, body or header", async () => {
      const json = { "content-type": "application/json" };
      const requests: [path: string, init?: RequestInit][] = [
        ["/"],
        ["/api/v1"],
        ["/api/v1/"],
        ["/api/v1/health/../competitions"],
        // Next to the health check, which needs no key.
        ["/health"],
        ["/api/v1/health/"],
        ["/api/v1/healthy"],
        ["/api/v1/health/database"],
        ["/api/v1//health"],
        ["/api/v1/HEALTH"],
        ["/api/v1/health", { method: "POST" }],
        ["/api/v1/health", { method: "DELETE" }],
        ["/api/v1/health", { method: "OPTIONS" }],
        ["/api/v1/competitions/"],
        ["/api/v1//competitions"],
        ["/api/v1/competitions/%E0%A4%A"],
        ["/api/v1/competitions?limit=wrong&cursor=wrong"],
        ["/api/v1/auth/local/jwks"],
        // Next to the description, which is read without a key.
        ["/openapi.json"],
        ["/api/v1/openapi"],
        ["/api/v1/openapi.json/"],
        ["/api/v1/openapi.json.bak"],
        ["/api/v1//openapi.json"],
        ["/api/v1/OPENAPI.JSON"],
        ["/api/v2/openapi.json"],
        ["/api/v1/openapi.json", { method: "POST" }],
        ["/api/v1/openapi.json", { method: "PUT" }],
        ["/api/v1/openapi.json", { method: "DELETE" }],
        ["/api/v1/openapi.json", { method: "OPTIONS" }],
        ["/api/v1/auth/refresh", { method: "POST", headers: { cookie: "__Secure-judokisa=x" } }],
        ["/api/v1/competitions", { method: "DELETE" }],
        ["/api/v1/competitions", { method: "POST", headers: json, body: "{ not JSON" }],
        ["/api/v1/competitions", { method: "POST", headers: json, body: "x".repeat(2_000_000) }],
        ["/api/v1/competitions", { headers: { "if-none-match": "*" } }],
        ["/api/v1/competitions", { headers: { authorization: "Bearer abc" } }],
        ["/api/v1/competitions", { headers: { authorization: "wrong" } }],
        ...["/api/v1/competitions", "/api/v1/nothing-here"].map((path): [string, RequestInit] => [
          path,
          {
            method: "OPTIONS",
            headers: { origin: "https://example.com", "access-control-request-method": "GET" },
          },
        ]),
      ];
      for (const [path, init] of requests) {
        assert.deepEqual(
          await send("closed", path, init),
          REFUSED,
          `${init?.method ?? ""} ${path}`,
        );
        assert.deepEqual(queries, [], "nothing is looked up");
      }
      const head = await send("closed", "/api/v1/competitions", { method: "HEAD" });
      assert.deepEqual(head, { ...REFUSED, body: "" });
      assert.deepEqual(await send("closed", "/api/v1/nothing-here", { method: "HEAD" }), head);
      assert.deepEqual(await send("closed", "/api/v1/openapi.json", { method: "HEAD" }), head);
      assert.deepEqual(await send("closed", "/api/v1/health", { method: "HEAD" }), head);
    });

    it("BR-API-024: every built operation refuses a caller without a key", async () => {
      for (const { operationId, method, path } of routes) {
        if (operationId === "getApiDescription" || operationId === "getHealth") continue;
        const address = path.replace(/\{\w+\}/g, "0193a5c0-0000-7000-8000-000000000207");
        const answer = await send("closed", `/api/v1${address}`, { method: method.toUpperCase() });
        assert.deepEqual(answer, REFUSED, `${method} ${path}`);
      }
    });

    it("AC-OPS-010: the health check is answered without a key, with one cheap question", async () => {
      for (const access of ["closed", "open"] as const) {
        assert.deepEqual(await send(access, "/api/v1/health"), {
          status: 200,
          headers: { "cache-control": "private, no-store" },
          body: "",
        });
        assert.deepEqual(queries, ["SELECT 1"]);
      }
      assert.deepEqual(await send("closed", "/api/v1/health", withKey(newAppKey())), REFUSED);
    });

    it("AC-API-010: the description is read without a key, but not with one that doesn't work", async () => {
      const read = await send("closed", "/api/v1/openapi.json");
      assert.equal(read.status, 200);
      assert.equal(read.headers["access-control-allow-origin"], "*");
      assert.deepEqual(queries, [], "nothing is looked up");

      const expired = await command("make", "tester-1", "2026-12-31");
      await db.pool().query("UPDATE app_credentials SET expires_at = $1", [clock.now()]);
      const { id, key: revoked } = await make("tester-2");
      await command("revoke", id);
      const ended = /Key: +(\S+)/.exec(expired)?.[1] ?? "";
      for (const wrong of [ended, revoked, newAppKey(), "wrong", ""]) {
        assert.deepEqual(await send("closed", "/api/v1/openapi.json", withKey(wrong)), REFUSED);
      }
    });

    it("BR-API-024: a sign-in token on the description is checked as in open mode", async () => {
      const token = { headers: { authorization: "Bearer abc" } };
      const closed = await send("closed", "/api/v1/openapi.json", token);
      assert.equal(closed.status, 401);
      assert.equal((await send("open", "/api/v1/openapi.json", token)).status, 401);
    });

    it("BR-API-024: a signed-in user is refused too", async () => {
      const app = createApp({
        routes,
        access: "closed",
        services: {
          ...testIntegrations(clock),
          clock,
          db: spied,
          transactions: createTransactionRunner(db.pool()),
        },
        logSink: () => undefined,
        resolvePrincipal: () =>
          Promise.resolve({
            kind: "account",
            accountId: "0193b6e2-1111-7000-8000-0000000000a2",
            personId: "0193b6e2-1111-7000-8000-000000000012",
            federationRoles: ["administrator"],
            competitionRoles: [],
            clubRoles: [],
            referee: false,
            age: 41,
          }),
      });
      assert.equal((await app.request("/api/v1/competitions")).status, 401);
      // Except the description, which they get as a visitor does.
      const description = await app.request("/api/v1/openapi.json");
      assert.equal(description.status, 200);
      assert.equal(description.headers.get("cache-control"), `public, ${SLOW}`);
    });

    it("BR-API-016: a wrong or revoked key is refused in the same way, also with a sign-in token", async () => {
      const { id, key } = await make("tester-1");
      await command("revoke", id);
      for (const wrong of [key, newAppKey(), "wrong", ""]) {
        for (const path of ["/api/v1/competitions", "/api/v1/nothing-here"]) {
          assert.deepEqual(await send("closed", path, withKey(wrong)), REFUSED);
          const both = { headers: { ...withKey(wrong).headers, authorization: "Bearer abc" } };
          assert.deepEqual(await send("closed", path, both), REFUSED);
        }
      }
    });

    it("with a valid key, two credentials are 400 and an unknown address 404", async () => {
      const { key } = await make("tester-1");
      const both = { headers: { ...withKey(key).headers, authorization: "Bearer abc" } };
      assert.equal((await send("closed", "/api/v1/competitions", both)).status, 400);
      assert.equal((await send("closed", "/api/v1/nothing-here", withKey(key))).status, 404);
    });
  });

  it("AC-API-011: a valid key reads the same competitions as a visitor in open mode, and no draft", async () => {
    const { key } = await make("tester-1");
    const app = await send("closed", "/api/v1/competitions", withKey(key));
    const visitor = await send("open", "/api/v1/competitions");
    assert.equal(app.status, 200);
    assert.equal(app.body, visitor.body);
    assert.match(app.body, /Tampereen Talvijudo 2026/);
    assert.doesNotMatch(app.body, /Espoon Kevätjudo 2027/);
  });

  it("AC-API-017: a closed answer is private, and its other headers are a visitor's", async () => {
    const { key } = await make("tester-1");
    const app = await send("closed", "/api/v1/competitions", withKey(key));
    const visitor = await send("open", "/api/v1/competitions");
    assert.equal(app.headers["cache-control"], `private, ${SLOW}`);
    assert.deepEqual(
      { ...app.headers, "cache-control": "" },
      { ...visitor.headers, "cache-control": "" },
    );
  });

  it("AC-API-017: the description is private with a key, and public without one", async () => {
    const { key } = await make("tester-1");
    const path = "/api/v1/openapi.json";
    const app = await send("closed", path, withKey(key));
    const nobody = await send("closed", path);
    assert.equal(app.headers["cache-control"], `private, ${SLOW}`);
    assert.equal(nobody.headers["cache-control"], `public, ${SLOW}`);
    assert.equal(nobody.body, app.body);
  });

  it("AC-API-008: in closed mode every operation but reading the description requires the key, and in open mode only those offered with a key alone", async () => {
    const { key } = await make("tester-1");
    const path = "/api/v1/openapi.json";
    interface Description {
      paths: Record<string, Record<string, { operationId?: string; security?: unknown }>>;
      components: { securitySchemes: Record<string, { in: string; name: string }> };
    }
    for (const [access, init, security] of [
      ["closed", withKey(key), [{ appKey: [] }]],
      ["closed", {}, [{ appKey: [] }]],
      ["open", {}, [{}, { appKey: [] }]],
    ] as const) {
      const answer = await send(access, path, init);
      assert.equal(answer.status, 200);
      const { paths, components } = JSON.parse(answer.body) as Description;
      const { appKey } = components.securitySchemes;
      assert.deepEqual([appKey?.in, appKey?.name], ["header", "Judokisa-App-Key"]);
      const operations = Object.values(paths).flatMap((item) =>
        Object.values(item).filter(({ operationId }) => operationId !== undefined),
      );
      assert.ok(operations.length > 5);
      const required = [];
      for (const { operationId = "", security: shown } of operations) {
        // Offered only with a key, also in open mode (open-api.md §4).
        const keyOnly = ["getClassResults", "searchCompetitors"].includes(operationId);
        if (keyOnly) required.push(operationId);
        const expected = operationId === "getApiDescription" ? [{}, { appKey: [] }] : security;
        assert.deepEqual(shown, keyOnly ? [{ appKey: [] }] : expected, operationId);
      }
      assert.equal(required.length, 2, "both are in the description");
    }
  });

  it("AC-API-019: open mode needs no key, but refuses a revoked one and answers a valid one privately", async () => {
    const visitor = await send("open", "/api/v1/competitions");
    assert.equal(visitor.status, 200);
    assert.equal(visitor.headers["cache-control"], `public, ${SLOW}`);

    const { id, key } = await make("tester-1");
    const app = await send("open", "/api/v1/competitions", withKey(key));
    assert.equal(app.status, 200);
    assert.equal(app.headers["cache-control"], `private, ${SLOW}`);

    await command("revoke", id);
    // Also where there is nothing (BR-API-016). Without a key that address is 404.
    for (const path of ["/api/v1/competitions", "/api/v1/nothing-here"]) {
      const refused = await send("open", path, withKey(key));
      assert.equal(refused.status, 401);
      assert.match(refused.body, /"code":"unauthenticated"/);
    }
    assert.equal((await send("open", "/api/v1/nothing-here")).status, 404);
  });
});
