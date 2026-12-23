// A missing date of birth (features/identity-accounts.md BR-ID-023, AC-ID-011): referee Sami
// Vuorinen was migrated without one (specs/sample-data.md).
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { authorize } from "@judokisa/authz";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type TransactionRunner,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { testIntegrations } from "../services.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { credentialResolver } from "../../src/principal.ts";
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
// 22.11.2026 at noon in Finland.
const clock = testClock(new Date("2026-11-22T10:00:00Z"));
let transactions: TransactionRunner;
let identity: LocalIdentity;

const samiPerson = "0193a5c0-0000-7000-8000-000000004012";
const sannaAccount = "0193a5c0-0000-7000-8000-000000004100";
const json = { "content-type": "application/json" };
const bearer = (token: string) => ({ authorization: "Bearer " + token });

describe("missing date of birth (S2-4)", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool(), {
      forcedConflicts: ["person.update"],
    });
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
  });

  function app() {
    return createApp({
      routes,
      services: {
        ...testIntegrations(clock),
        db: db.pool(),
        clock,
        identity,
        transactions,
      },
      logSink: () => undefined,
    });
  }
  async function signInSami() {
    const response = await app().request("/api/v1/auth/local/email", {
      method: "POST",
      headers: json,
      body: JSON.stringify({ email: "sami.vuorinen@example.com" }),
    });
    return {
      response,
      body: (await response.json()) as { accessToken: string; accountState: string },
    };
  }
  async function me(token: string) {
    const response = await app().request("/api/v1/me", { headers: bearer(token) });
    assert.equal(response.status, 200);
    return (await response.json()) as { accountState: string; personVersion: string };
  }
  function enter(token: string, body: unknown, ifMatch?: string, personId = samiPerson) {
    return app().request(`/api/v1/persons/${personId}`, {
      method: "PATCH",
      headers: { ...json, ...bearer(token), ...(ifMatch ? { "if-match": ifMatch } : {}) },
      body: JSON.stringify(body),
    });
  }
  const managed = (token: string) =>
    app().request("/api/v1/manage/competitions", { headers: bearer(token) });

  it("AC-ID-011: missing date of birth is asked first", async () => {
    // When he signs in, accountState is "needs_date_of_birth"; he is signed in all the same.
    const { response, body } = await signInSami();
    assert.equal(response.status, 200);
    assert.equal(body.accountState, "needs_date_of_birth");
    assert.match(response.headers.get("set-cookie") ?? "", /__Secure-judokisa=/);
    const token = body.accessToken;
    const account = await me(token);
    assert.equal(account.accountState, "needs_date_of_birth");

    // Other operations answer 409 until he enters it, signed-in and public reads alike.
    for (const path of ["/api/v1/manage/competitions", "/api/v1/competitions", "/api/v1/clubs"]) {
      const refused = await app().request(path, { headers: bearer(token) });
      assert.equal(refused.status, 409, path);
      assert.equal(((await refused.json()) as { code: string }).code, "date_of_birth_required");
    }

    // Until then he is treated as a minor (authorization.md §7): no age-gated self-actions.
    const principal = await credentialResolver({ clock, db: db.pool(), identity })(
      new Request("http://localhost/api/v1/me", { headers: bearer(token) }),
    );
    assert.ok(principal.kind === "account");
    assert.equal(principal.age, null);
    assert.deepEqual(authorize(principal, "club_membership.manage", { personIds: [samiPerson] }), {
      allowed: false,
      reason: "missing_capability",
    });

    // He enters it; then the other operations are open to him.
    const saved = await enter(token, { dateOfBirth: "1979-04-03" }, account.personVersion);
    assert.equal(saved.status, 200);
    assert.notEqual(saved.headers.get("etag"), account.personVersion);
    assert.equal((await me(token)).accountState, "active");
    assert.notEqual((await managed(token)).status, 409);
    assert.equal((await signInSami()).body.accountState, "active");
    const stored = await db
      .pool()
      .query<{ birth: string }>("SELECT date_of_birth::text AS birth FROM persons WHERE id=$1", [
        samiPerson,
      ]);
    assert.equal(stored.rows[0]?.birth, "1979-04-03");

    // Once set, a date that would make him a minor again needs an Administrator (BR-ID-025).
    const again = await enter(
      token,
      { dateOfBirth: "2010-01-01" },
      saved.headers.get("etag") ?? "",
    );
    assert.equal(again.status, 403);
    assert.equal(((await again.json()) as { code: string }).code, "admin_required");
  });

  it("refuses a missing If-Match, a stale version, his other identity fields and bad dates", async () => {
    await db.pool().query("UPDATE persons SET date_of_birth=NULL WHERE id=$1", [samiPerson]);
    const { accessToken } = (await signInSami()).body;
    const { personVersion } = await me(accessToken);
    assert.equal((await enter(accessToken, { dateOfBirth: "1979-04-03" })).status, 400);
    const stale = await enter(accessToken, { dateOfBirth: "1979-04-03" }, '"1"');
    assert.equal(stale.status, 412);
    assert.equal(stale.headers.get("etag"), personVersion);
    const other = await enter(
      accessToken,
      { dateOfBirth: "1979-04-03", firstName: "X" },
      personVersion,
    );
    // Without a date of birth he counts as a minor, so only the date itself is his to enter.
    assert.equal(other.status, 403);
    assert.deepEqual(((await other.json()) as { errors: unknown }).errors, [
      { pointer: "/firstName", code: "guardian_only" },
    ]);
    for (const dateOfBirth of ["2026-11-23", "1979-02-29", "3.4.1979", ""]) {
      const refused = await enter(accessToken, { dateOfBirth }, personVersion);
      assert.equal(refused.status, 422, dateOfBirth);
    }
    assert.equal((await me(accessToken)).accountState, "needs_date_of_birth");
  });

  it("another account cannot enter it, and cannot tell the person exists", async () => {
    await db.pool().query("UPDATE persons SET date_of_birth=NULL WHERE id=$1", [samiPerson]);
    const { accessToken } = await identity.signIn(sannaAccount);
    const refused = await enter(accessToken, { dateOfBirth: "1979-04-03" }, '"0"');
    assert.equal(refused.status, 404);
    const missing = await enter(
      accessToken,
      { dateOfBirth: "1979-04-03" },
      '"0"',
      "0193a5c0-0000-7000-8000-00000000ffff",
    );
    assert.equal(missing.status, 404);
  });

  it("a guardian may enter a child's missing date of birth (BR-ID-023)", async () => {
    const iida = "0193a5c0-0000-7000-8000-000000004002";
    const { rows } = await db
      .pool()
      .query<{ birth: string }>("SELECT date_of_birth::text AS birth FROM persons WHERE id=$1", [
        iida,
      ]);
    await db.pool().query("UPDATE persons SET date_of_birth=NULL WHERE id=$1", [iida]);
    const { accessToken } = await identity.signIn(sannaAccount);
    const saved = await enter(accessToken, { dateOfBirth: rows[0]?.birth }, '"0"', iida);
    assert.equal(saved.status, 200);
  });
});
