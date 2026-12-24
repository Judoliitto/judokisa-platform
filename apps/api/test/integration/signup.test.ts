import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type TestClock,
  type TransactionRunner,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { testIntegrations } from "../services.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
// 22.11.2026 at noon in Finland.
const clock = testClock(new Date("2026-11-22T10:00:00Z"));
let transactions: TransactionRunner;
let identity: LocalIdentity;

const json = { "content-type": "application/json" };
const bearer = (token: string) => ({ authorization: "Bearer " + token });
const eetu = { firstName: "Eetu", lastName: "Lehtinen", dateOfBirth: "2017-03-14", gender: "man" };
const lauri = {
  firstName: "Lauri",
  lastName: "Peltonen",
  dateOfBirth: "2000-01-15",
  gender: "man",
};

describe("sign-up with another email (S2-3)", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool(), { forcedConflicts: ["account.create"] });
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
  });

  function app(time: TestClock = clock, adapter = identity) {
    return createApp({
      routes,
      services: {
        ...testIntegrations(clock),
        db: db.pool(),
        clock: time,
        identity: adapter,
        transactions,
      },
      logSink: () => undefined,
    });
  }
  async function emailSignIn(email: string, api = app()) {
    const response = await api.request("/api/v1/auth/local/email", {
      method: "POST",
      headers: json,
      body: JSON.stringify({ email }),
    });
    return {
      response,
      body: (await response.json()) as { accessToken: string; accountState: string },
    };
  }
  function createAccount(token: string, profile: unknown, api = app()) {
    return api.request("/api/v1/accounts", {
      method: "POST",
      headers: { ...json, ...bearer(token) },
      body: JSON.stringify(profile),
    });
  }
  async function counts() {
    const { rows } = await db
      .pool()
      .query<{ accounts: string; persons: string }>(
        "SELECT (SELECT count(*) FROM accounts) AS accounts, (SELECT count(*) FROM persons) AS persons",
      );
    return rows[0];
  }
  async function identityExists(email: string) {
    const { rows } = await db
      .pool()
      .query("SELECT 1 FROM local_identities WHERE email=$1", [email]);
    return rows.length > 0;
  }

  it("AC-ID-003: a child under 13 cannot sign up alone", async () => {
    const email = "eetu.lehtinen@example.com";
    const before = await counts();
    const { response, body } = await emailSignIn(email);
    assert.equal(response.status, 200);
    assert.equal(body.accountState, "needs_profile");
    assert.equal(response.headers.get("set-cookie"), null);
    assert.ok(await identityExists(email));

    const refused = await createAccount(body.accessToken, eetu);
    assert.equal(refused.status, 422);
    const problem = (await refused.json()) as Record<string, unknown>;
    assert.equal(problem["code"], "under_13_needs_guardian");
    // The trace ID is random and could hold "2017" (#501).
    const { traceId, ...rest } = problem;
    assert.match(String(traceId), /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    assert.doesNotMatch(JSON.stringify(rest), /Eetu|Lehtinen|2017/);

    assert.deepEqual(await counts(), before);
    assert.equal(await identityExists(email), false);
    assert.equal((await createAccount(body.accessToken, eetu)).status, 401);
  });

  it("BR-ID-012: a person who turns 13 today, in Finnish time, may sign up", async () => {
    const leevi = {
      firstName: "Leevi",
      lastName: "Järvinen",
      dateOfBirth: "2013-12-13",
      gender: "man",
    };
    // 12.12.2026 at 23:59 in Finland: still 12.
    const late = testClock(new Date("2026-12-12T21:59:00Z"));
    const adapter = await localIdentity(late, transactions);
    const first = await emailSignIn("leevi.jarvinen@example.com", app(late, adapter));
    const refused = await createAccount(first.body.accessToken, leevi, app(late, adapter));
    assert.equal(refused.status, 422);
    // 13.12.2026 at 00:30 in Finland, still 12.12. in UTC: 13 today.
    late.advance(31 * 60 * 1000);
    const again = await emailSignIn("leevi.jarvinen@example.com", app(late, adapter));
    assert.equal(again.body.accountState, "needs_profile");
    assert.equal(
      (await createAccount(again.body.accessToken, leevi, app(late, adapter))).status,
      201,
    );
  });

  it("an adult signs up and gets an Account and a Person, also through a retried write", async () => {
    const email = "lauri.peltonen@example.com";
    const before = await counts();
    const { body } = await emailSignIn(email);
    assert.equal(body.accountState, "needs_profile");
    // A new identity can call nothing that needs an account (BR-ID-010).
    assert.equal(
      (await app().request("/api/v1/me", { headers: bearer(body.accessToken) })).status,
      401,
    );

    const created = await createAccount(body.accessToken, lauri);
    assert.equal(created.status, 201);
    assert.match(
      created.headers.get("set-cookie") ?? "",
      /^__Secure-judokisa=[^;]+; HttpOnly; Secure; SameSite=Strict; Path=\/api\/v1\/auth/,
    );
    const { accessToken } = (await created.json()) as { accessToken: string };
    const me = await app().request("/api/v1/me", { headers: bearer(accessToken) });
    assert.equal(me.status, 200);
    const account = (await me.json()) as {
      accountId: string;
      person: { id: string; firstName: string; lastName: string };
      roles: string[];
    };
    assert.deepEqual(
      { ...account.person, id: undefined },
      { id: undefined, firstName: "Lauri", lastName: "Peltonen" },
    );
    assert.deepEqual(account.roles, []);

    // "account.create" is forced to conflict once: the retry still made exactly one of each.
    const after = await counts();
    assert.equal(Number(after?.accounts), Number(before?.accounts) + 1);
    assert.equal(Number(after?.persons), Number(before?.persons) + 1);
    const { rows } = await db.pool().query(
      `SELECT a.status,a.created_by,a.privacy_notice_version,a.persona_shortcut,
        p.date_of_birth::text AS birth,p.gender,p.created_via
      FROM accounts a JOIN persons p ON p.id=a.person_id WHERE a.id=$1`,
      [account.accountId],
    );
    assert.deepEqual(rows, [
      {
        status: "active",
        created_by: "self",
        privacy_notice_version: "draft",
        persona_shortcut: false,
        birth: "2000-01-15",
        gender: "man",
        created_via: "self_signup",
      },
    ]);

    // The same email signs in to the same account (BR-ID-003), and it can't sign up again.
    const again = await emailSignIn("  Lauri.Peltonen@Example.com ");
    assert.equal(again.body.accountState, "active");
    assert.match(again.response.headers.get("set-cookie") ?? "", /^__Secure-judokisa=/);
    const second = await app().request("/api/v1/me", { headers: bearer(again.body.accessToken) });
    assert.equal(((await second.json()) as { accountId: string }).accountId, account.accountId);
    const repeat = await createAccount(again.body.accessToken, lauri);
    assert.equal(repeat.status, 409);
    assert.equal(((await repeat.json()) as { code: string }).code, "account_exists");
  });

  it("two simultaneous sign-ups of one identity create one account", async () => {
    const aatu = {
      firstName: "Aatu",
      lastName: "Mattila",
      dateOfBirth: "2008-12-12",
      gender: "man",
    };
    const { body } = await emailSignIn("aatu.mattila@example.com");
    const before = await counts();
    const answers = await Promise.all([
      createAccount(body.accessToken, aatu),
      createAccount(body.accessToken, aatu),
    ]);
    assert.deepEqual(answers.map((answer) => answer.status).sort(), [201, 409]);
    const after = await counts();
    assert.equal(Number(after?.accounts), Number(before?.accounts) + 1);
    assert.equal(Number(after?.persons), Number(before?.persons) + 1);
  });

  it("a persona's email signs in to the persona's account (BR-ID-003)", async () => {
    const { body } = await emailSignIn("sanna.lehtinen@example.com");
    assert.equal(body.accountState, "active");
    const me = await app().request("/api/v1/me", { headers: bearer(body.accessToken) });
    assert.equal(
      ((await me.json()) as { accountId: string }).accountId,
      "0193a5c0-0000-7000-8000-000000004100",
    );
  });

  it("refuses a malformed email and an invalid profile without storing anything", async () => {
    const bad = await emailSignIn("not-an-email");
    assert.equal(bad.response.status, 422);
    const { body } = await emailSignIn("emma.nieminen@example.com");
    const before = await counts();
    const invalid = await createAccount(body.accessToken, {
      ...lauri,
      gender: "",
      dateOfBirth: "2030-01-01",
    });
    assert.equal(invalid.status, 422);
    const problem = (await invalid.json()) as { code: string; errors: { pointer: string }[] };
    assert.equal(problem.code, "validation_failed");
    assert.deepEqual(
      problem.errors.map((issue) => issue.pointer),
      ["/dateOfBirth", "/gender"],
    );
    const unknown = await createAccount(body.accessToken, { ...lauri, clubId: "x" });
    assert.equal(((await unknown.json()) as { code: string }).code, "unknown_field");
    assert.deepEqual(await counts(), before);
    assert.equal((await createAccount("not-a-token", lauri)).status, 401);
    const visitor = await app().request("/api/v1/accounts", {
      method: "POST",
      headers: json,
      body: JSON.stringify(lauri),
    });
    assert.equal(visitor.status, 401);
  });
});
