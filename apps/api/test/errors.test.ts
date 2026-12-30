// AC-API-004: errors carry no personal data (BR-API-002, hard rule 2), and the shared error
// responses of specs/api/conventions.md §5.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Principal } from "@judokisa/authz";
import { TransactionConflictError } from "@judokisa/db";
import { testServices } from "./services.ts";
import { API_BASE, MAX_BODY_BYTES, createApp, type AppOptions } from "../src/app.ts";
import { problem, problemCode, problemId, type FieldIssue } from "../src/problem.ts";
import { defineRoute, type Database, type Route } from "../src/route.ts";

// Iida Lehtinen and Tampereen Talvijudo 2026 from specs/sample-data.md; IDs made up for the test.
const IIDA_ID = "0193b6e2-1111-7000-8000-000000000014";
const TALVIJUDO_ID = "0193b6e2-2222-7000-8000-000000002026";
const iida = {
  participantId: IIDA_ID,
  firstName: "Iida",
  lastName: "Lehtinen",
  dateOfBirth: "2012-08-02",
  email: "iida.lehtinen@example.com",
  weightClass: "-63",
};
/** Anything that would identify Iida, in the forms it could take. */
const PERSONAL = [/Iida/i, /Lehtinen/i, /2012-08-02/, /2\.8\.2012/, /@/];

const iidaAccount: Principal = {
  kind: "account",
  accountId: "0193b6e2-1111-7000-8000-0000000000a1",
  personId: IIDA_ID,
  federationRoles: [],
  competitionRoles: [],
  clubRoles: [],
  referee: false,
  age: 14,
};

interface RegistrationBody {
  participantId: string;
  weightClass: string;
}

/** Stand-in for the registration operation until slice 1 builds it; re-point this test then. */
const createRegistration = defineRoute({
  operationId: "createRegistration",
  method: "post",
  path: "/competitions/{competitionId}/registrations",
  permission: "registration.create",
  scope: ({ params, body }) =>
    Promise.resolve({
      competitionId: params["competitionId"] ?? "",
      personIds: [(body as RegistrationBody).participantId],
    }),
  handler: ({ body }) => {
    const { participantId, weightClass } = body as RegistrationBody;
    const allowed = ["-40", "-44", "-48"];
    if (!allowed.includes(weightClass)) {
      const issue: FieldIssue = {
        pointer: "/weightClass",
        code: problemCode("not_in_category"),
        params: { allowed: [problemCode("-40"), problemCode("-44"), problemCode("-48")] },
      };
      throw problem(422, "validation_failed", {
        errors: [issue],
        params: { participantId: problemId(participantId) },
      });
    }
    return Promise.resolve({ status: 201, body: {} });
  },
});

/** A careless handler that tries to put request data into the problem through casts. */
const carelessRegistration = defineRoute({
  ...createRegistration,
  operationId: "carelessRegistration",
  path: "/careless/{competitionId}/registrations",
  handler: ({ body }) => {
    const data = body as typeof iida;
    // Stands for a value that got past the types (an `any`, a cast).
    const leak = (value: string): never => value as unknown as never;
    throw problem(422, "validation_failed", {
      params: {
        name: leak(`${data.firstName} ${data.lastName}`),
        born: leak(data.dateOfBirth),
        email: leak(data.email),
        lower: leak("iida.lehtinen@example.com"),
      },
      errors: [
        { pointer: leak(`/${data.firstName} ${data.lastName}`), code: leak(data.email) },
        {
          pointer: "/dateOfBirth",
          code: problemCode("invalid"),
          params: { value: leak(data.dateOfBirth) },
        },
      ],
    });
  },
});

const crashingRoute = defineRoute({
  operationId: "crash",
  method: "get",
  path: "/crash",
  permission: "competition.view_public",
  cache: "public-slow",
  handler: () => {
    throw new Error(`Could not register ${iida.firstName} ${iida.lastName} <${iida.email}>`);
  },
});

const echoRoute = defineRoute({
  operationId: "echo",
  method: "post",
  path: "/echo",
  permission: "competition.view_public",
  handler: ({ body }) => Promise.resolve({ body }),
});

function app(routes: Route[], principal?: Principal) {
  const lines: string[] = [];
  const options: AppOptions = {
    routes,
    services: testServices("2026-11-20T10:00:00Z"),
    logSink: (line) => lines.push(line),
    ...(principal ? { resolvePrincipal: () => Promise.resolve(principal) } : {}),
  };
  return { app: createApp(options), lines };
}

function post(path: string, body: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost${API_BASE}${path}`, {
    method: "POST",
    body,
    headers: { "content-type": "application/json", ...headers },
  });
}

function assertNoPersonalData(text: string): void {
  for (const pattern of PERSONAL) assert.doesNotMatch(text, pattern);
}

describe("AC-API-004: errors carry no personal data", () => {
  it("AC-API-004: a registration for Iida Lehtinen that fails validation answers with codes, field pointers and IDs only", async () => {
    const { app: api, lines } = app([createRegistration], iidaAccount);
    const response = await api.request(
      post(`/competitions/${TALVIJUDO_ID}/registrations`, JSON.stringify(iida)),
    );
    assert.equal(response.status, 422);
    assert.equal(response.headers.get("content-type"), "application/problem+json");
    const text = await response.text();
    const body = JSON.parse(text) as Record<string, unknown>;
    assert.equal(body["code"], "validation_failed");
    assert.equal(body["type"], "https://judokisa.fi/api/problems/validation-failed");
    assert.deepEqual(body["params"], { participantId: IIDA_ID });
    assert.deepEqual(body["errors"], [
      {
        pointer: "/weightClass",
        code: "not_in_category",
        params: { allowed: ["-40", "-44", "-48"] },
      },
    ]);
    assert.equal(body["traceId"], response.headers.get("x-request-id"));
    assertNoPersonalData(text);
    assertNoPersonalData(lines.join("\n"));
  });

  it("AC-API-004: personal data a handler forces into a problem is dropped, not sent", async () => {
    const { app: api } = app([carelessRegistration], iidaAccount);
    const response = await api.request(
      post(`/careless/${TALVIJUDO_ID}/registrations`, JSON.stringify(iida)),
    );
    assert.equal(response.status, 422);
    const text = await response.text();
    assertNoPersonalData(text);
    const body = JSON.parse(text) as {
      errors: { pointer: string; code: string }[];
      params?: unknown;
    };
    assert.equal(body.params, undefined);
    assert.deepEqual(body.errors, [
      { pointer: "", code: "invalid" },
      { pointer: "/dateOfBirth", code: "invalid" },
    ]);
  });

  /** An operation that reads once, on a database whose first `conflicts` queries are refused. */
  function readingApi(conflicts: number) {
    let queries = 0;
    const lines: string[] = [];
    const query = () => {
      queries += 1;
      return queries <= conflicts
        ? Promise.reject(Object.assign(new Error(iida.email), { code: "40001" }))
        : Promise.resolve({ rows: [{ n: 1 }], rowCount: 1, command: "SELECT", oid: 0, fields: [] });
    };
    const api = createApp({
      routes: [
        {
          ...echoRoute,
          handler: async ({ services }) => {
            const { rows } = await services.db.query("SELECT 1 AS n");
            return { status: 200, body: rows[0] };
          },
        },
      ],
      services: { ...testServices("2026-11-20T10:00:00Z"), db: { query } as unknown as Database },
      logSink: (line) => lines.push(line),
    });
    return { api, lines, queries: () => queries };
  }

  it("a read that conflicts is tried again without the caller noticing", async () => {
    const { api, lines, queries } = readingApi(2);
    const response = await api.request(post("/echo", "{}"));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { n: 1 });
    assert.equal(queries(), 3);
    assert.doesNotMatch(lines.join("\n"), /error/);
  });

  it("a read that still conflicts at the time limit returns a safe 503", async () => {
    const { api, lines, queries } = readingApi(Infinity);
    const response = await api.request(post("/echo", "{}"));
    assert.equal(response.status, 503);
    const text = await response.text();
    assert.equal((JSON.parse(text) as { code: string }).code, "service_unavailable");
    assert.ok(queries() > 1);
    assertNoPersonalData(text);
    assertNoPersonalData(lines.join("\n"));
    assert.doesNotMatch(lines.join("\n"), /api\.unhandled_error/);
  });

  for (const stage of ["principal resolution", "handler"]) {
    it(`exhausted transaction retries during ${stage} return a safe 503`, async () => {
      const lines: string[] = [];
      const conflict = () => {
        throw new TransactionConflictError("test.write", 3, new Error(iida.email));
      };
      const api = createApp({
        routes: [stage === "handler" ? { ...echoRoute, handler: conflict } : echoRoute],
        ...(stage === "principal resolution" ? { resolvePrincipal: conflict } : {}),
        services: testServices("2026-11-20T10:00:00Z"),
        logSink: (line) => lines.push(line),
      });

      const response = await api.request(post("/echo", "{}"));
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("content-type"), "application/problem+json");
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      const traceId = response.headers.get("x-request-id");
      assert.ok(traceId);
      assert.deepEqual(await response.json(), {
        type: "https://judokisa.fi/api/problems/service-unavailable",
        title: "Service unavailable",
        status: 503,
        code: "service_unavailable",
        detail: "Try again later.",
        traceId,
      });
      const log = lines.join("\n");
      assert.ok(log.includes(traceId));
      assert.doesNotMatch(log, /api\.unhandled_error|test\.write/);
      assertNoPersonalData(log);
    });
  }

  it("AC-API-004: an unexpected error answers 500 with a traceId, never the error message, and logs no personal data", async () => {
    const { app: api, lines } = app([crashingRoute]);
    const response = await api.request(`http://localhost${API_BASE}/crash`);
    assert.equal(response.status, 500);
    const text = await response.text();
    const body = JSON.parse(text) as Record<string, unknown>;
    assert.equal(body["code"], "internal_error");
    assert.equal(typeof body["traceId"], "string");
    assertNoPersonalData(text);
    assert.doesNotMatch(text, /at |\.ts|\/Users|node_modules/);
    const log = lines.join("\n");
    assert.match(log, /api\.unhandled_error/);
    assertNoPersonalData(log);
  });

  it("AC-API-004: a malformed body with personal data in it is not echoed", async () => {
    const { app: api } = app([echoRoute]);
    const response = await api.request(post("/echo", `{"email": "${iida.email}", "name": Iida`));
    assert.equal(response.status, 400);
    const text = await response.text();
    assert.equal((JSON.parse(text) as Record<string, unknown>)["code"], "malformed_request");
    assertNoPersonalData(text);
  });
});

describe("shared error responses (conventions §5, §13; authorization.md §3, §10)", () => {
  const code = async (response: Response): Promise<unknown> =>
    ((await response.json()) as Record<string, unknown>)["code"];

  it("an unknown address is 404 not_found", async () => {
    const { app: api } = app([]);
    const response = await api.request(`http://localhost${API_BASE}/nothing-here`);
    assert.equal(response.status, 404);
    assert.equal(await code(response), "not_found");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
  });

  it("a body that is not JSON is 415", async () => {
    const { app: api } = app([echoRoute]);
    const response = await api.request(
      post("/echo", "a=b", { "content-type": "application/x-www-form-urlencoded" }),
    );
    assert.equal(response.status, 415);
    assert.equal(await code(response), "unsupported_media_type");
  });

  it("a body over 1 MB is 413", async () => {
    const { app: api } = app([echoRoute]);
    const big = JSON.stringify({ text: "x".repeat(MAX_BODY_BYTES) });
    const response = await api.request(post("/echo", big));
    assert.equal(response.status, 413);
    assert.equal(await code(response), "payload_too_large");
  });

  it("a chunked body without Content-Length is 413 as soon as it passes 1 MB", async () => {
    const { app: api } = app([echoRoute]);
    const chunk = new Uint8Array(64 * 1024).fill(0x20);
    const offered = 200; // 12.5 MB, far over the limit
    let pulled = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (pulled === offered) {
          controller.close();
          return;
        }
        pulled++;
        controller.enqueue(chunk);
      },
      cancel() {
        cancelled = true;
      },
    });
    const request = new Request(`http://localhost${API_BASE}/echo`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      duplex: "half",
    });
    assert.equal(request.headers.get("content-length"), null);
    const response = await api.request(request);
    assert.equal(response.status, 413);
    assert.equal(await code(response), "payload_too_large");
    assert.ok(cancelled, "the rest of the body is refused");
    assert.ok(pulled <= MAX_BODY_BYTES / chunk.byteLength + 3, `read ${String(pulled)} chunks`);
  });

  it("a chunked body under the limit is read whole", async () => {
    const { app: api } = app([echoRoute]);
    const parts = ['{"text":"', "Tampereen ", 'Talvijudo"}'];
    const request = new Request(`http://localhost${API_BASE}/echo`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: ReadableStream.from(parts.map((part) => new TextEncoder().encode(part))),
      duplex: "half",
    });
    const response = await api.request(request);
    assert.deepEqual(await response.json(), { text: "Tampereen Talvijudo" });
  });

  it("more than one credential is 400 multiple_credentials", async () => {
    const { app: api } = app([echoRoute]);
    const response = await api.request(
      post("/echo", "{}", { authorization: "Bearer abc", "judokisa-app-key": "key" }),
    );
    assert.equal(response.status, 400);
    assert.equal(await code(response), "multiple_credentials");
  });

  it("a credential that cannot be verified yet is 401, never served as someone", async () => {
    const { app: api } = app([echoRoute]);
    const response = await api.request(post("/echo", "{}", { authorization: "Bearer abc" }));
    assert.equal(response.status, 401);
    assert.equal(await code(response), "unauthenticated");
  });

  it("a visitor calling an operation that needs sign-in is 401 and the handler does not run", async () => {
    const { app: api } = app([createRegistration]);
    const response = await api.request(
      post(`/competitions/${TALVIJUDO_ID}/registrations`, JSON.stringify(iida)),
    );
    assert.equal(response.status, 401);
    assert.equal(await code(response), "unauthenticated");
  });

  it("a signed-in caller registering someone they cannot act for gets 404", async () => {
    const { app: api } = app([createRegistration], iidaAccount);
    const other = { ...iida, participantId: "0193b6e2-1111-7000-8000-000000000009" };
    const response = await api.request(
      post(`/competitions/${TALVIJUDO_ID}/registrations`, JSON.stringify(other)),
    );
    assert.equal(response.status, 404);
    assert.equal(await code(response), "not_found");
  });

  it("a public GET carries its x-cache class; other answers are private", async () => {
    const list = defineRoute({
      operationId: "listThings",
      method: "get",
      path: "/things",
      permission: "competition.view_public",
      cache: "public-slow",
      handler: () => Promise.resolve({ body: { items: [], nextCursor: null } }),
    });
    const { app: api } = app([list, echoRoute]);
    const listed = await api.request(`http://localhost${API_BASE}/things`);
    assert.equal(listed.status, 200);
    assert.equal(
      listed.headers.get("cache-control"),
      "public, max-age=60, stale-while-revalidate=300",
    );
    const echoed = await api.request(post("/echo", "{}"));
    assert.equal(echoed.headers.get("cache-control"), "private, no-store");
  });
});
