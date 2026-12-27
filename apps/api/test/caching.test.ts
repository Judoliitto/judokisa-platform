// AC-API-005: public responses are cacheable and the same for every caller (BR-API-007), and
// everything else is private (specs/api/conventions.md §10). The AC's example reads results,
// which arrive in slice 4; the calendar list stands in for them.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Principal } from "@judokisa/authz";
import { testServices } from "./services.ts";
import { API_BASE, createApp } from "../src/app.ts";
import { defineRoute, type Route, type Services } from "../src/route.ts";
import { problem } from "../src/problem.ts";
import { routes } from "../src/routes/index.ts";

// Sanna Lehtinen and Savon Judo 2026 from specs/sample-data.md; IDs made up for the test.
const SANNA_ID = "0193b6e2-1111-7000-8000-000000000012";
const sanna: Principal = {
  kind: "account",
  accountId: "0193b6e2-1111-7000-8000-0000000000a2",
  personId: SANNA_ID,
  federationRoles: [],
  competitionRoles: [],
  clubRoles: [],
  referee: false,
  age: 41,
};
const visitor: Principal = { kind: "visitor" };

const services: Services = {
  ...testServices("2026-11-20T10:00:00Z"),
  db: {
    query: (() =>
      Promise.resolve({
        rows: [
          {
            id: "0193b6e2-2222-7000-8000-000000002026",
            slug: "savon-judo-2026",
            name: "Savon Judo 2026",
            starts_on: "2026-11-28",
            ends_on: "2026-11-28",
          },
        ],
      })) as unknown as Services["db"]["query"],
  },
};

/** One request to the routes as this caller. */
async function get(table: readonly Route[], path: string, principal: Principal, method = "GET") {
  const app = createApp({
    routes: table,
    services,
    resolvePrincipal: () => Promise.resolve(principal),
    countAppRequest: () => Promise.resolve({ allowed: true }),
    logSink: () => undefined,
  });
  const response = await app.request(`http://localhost${API_BASE}${path}`, { method });
  const headers = Object.fromEntries(response.headers);
  delete headers["x-request-id"]; // new for every request
  return { status: response.status, headers, body: await response.text() };
}

/** A careless public read: it answers by caller and tries to set per-caller headers. */
const careless = defineRoute({
  operationId: "carelessList",
  method: "get",
  path: "/careless",
  permission: "competition.view_public",
  cache: "public-live",
  scope: ({ principal }) => Promise.resolve({ recordId: principal.kind }),
  handler: ({ principal }) =>
    Promise.resolve({
      body: { caller: principal.kind },
      headers: {
        "Set-Cookie": "seen=1",
        Vary: "Authorization",
        "Cache-Control": "private",
      },
    }),
});

/** Stand-in for the caller's own registrations until slice 1 builds them; re-point this then. */
const myRegistrations = defineRoute({
  operationId: "listMyRegistrations",
  method: "get",
  path: "/me/registrations",
  permission: "registration.view",
  cache: "private",
  scope: () => Promise.resolve({ personIds: [SANNA_ID] }),
  handler: ({ principal }) => Promise.resolve({ body: { caller: principal.kind } }),
});

describe("AC-API-005: public responses are cacheable and the same for everyone", () => {
  it("AC-API-005: a visitor and signed-in Sanna get the same public list, with Cache-Control: public", async () => {
    const asVisitor = await get(routes, "/competitions", visitor);
    const asSanna = await get(routes, "/competitions", sanna);
    assert.equal(asVisitor.status, 200);
    assert.match(asVisitor.body, /Savon Judo 2026/);
    assert.deepEqual(asSanna, asVisitor);
    assert.equal(
      asVisitor.headers["cache-control"],
      "public, max-age=60, stale-while-revalidate=300",
    );
    assert.equal(asVisitor.headers["set-cookie"], undefined);
    assert.equal(asVisitor.headers["vary"], undefined);
    assert.equal(asVisitor.headers["access-control-allow-origin"], "*");
    assert.equal(asVisitor.headers["access-control-allow-credentials"], undefined);
  });

  it("AC-API-005: Sanna's own registrations are private, no-store", async () => {
    const own = await get([myRegistrations], "/me/registrations", sanna);
    assert.equal(own.status, 200);
    assert.equal(own.headers["access-control-allow-origin"], undefined);
    assert.equal(own.headers["cache-control"], "private, no-store");
    assert.deepEqual(JSON.parse(own.body), { caller: "account" });
  });

  it("AC-API-005: a refusal is private, no-store", async () => {
    const refused = await get([myRegistrations], "/me/registrations", visitor);
    assert.equal(refused.status, 401);
    assert.equal(refused.headers["access-control-allow-origin"], undefined);
    assert.equal(refused.headers["cache-control"], "private, no-store");
  });

  it("BR-API-007: a public read cannot vary by caller, set a cookie or change its cache class", async () => {
    for (const method of ["GET", "HEAD"]) {
      const asVisitor = await get([careless], "/careless", visitor, method);
      const asSanna = await get([careless], "/careless", sanna, method);
      assert.deepEqual(asSanna, asVisitor);
      assert.equal(asSanna.headers["cache-control"], "public, max-age=5");
      assert.equal(asSanna.headers["set-cookie"], undefined);
      assert.equal(asSanna.headers["vary"], undefined);
      assert.equal(asSanna.headers["access-control-allow-origin"], "*");
    }
    const listed = await get([careless], "/careless", sanna);
    assert.deepEqual(JSON.parse(listed.body), { caller: "visitor" });
  });

  it("BR-API-026: a caller with an app key gets the same answer as private", async () => {
    const app: Principal = {
      kind: "public_read_app",
      appId: "0193b6e2-1111-7000-8000-0000000000f2",
      credentialId: "0193b6e2-1111-7000-8000-0000000000f4",
    };
    for (const [table, path, value] of [
      [routes, "/competitions", "max-age=60, stale-while-revalidate=300"],
      [[careless], "/careless", "max-age=5"],
    ] as const) {
      const asVisitor = await get(table, path, visitor);
      const asApp = await get(table, path, app);
      assert.equal(asVisitor.headers["cache-control"], `public, ${value}`);
      const headers = { ...asVisitor.headers, "cache-control": `private, ${value}` };
      assert.deepEqual(asApp, { ...asVisitor, headers });
    }
  });

  it("conventions §12: public read errors remain readable across origins", async () => {
    for (const status of [404, 422, 500] as const) {
      const failing: Route = {
        ...careless,
        handler: () => {
          throw problem(status, "not_found");
        },
      };
      const response = await get([failing], "/careless", visitor);
      assert.equal(response.status, status);
      assert.equal(response.headers["access-control-allow-origin"], "*");
      assert.equal(response.headers["cache-control"], "private, no-store");
    }
  });

  it("BR-API-007: a public cache class on an action that visitors may not do stops start-up", () => {
    const leaking: Route = { ...myRegistrations, cache: "public-slow" };
    assert.throws(() => createApp({ routes: [leaking], services }), /is not public/);
  });
});
