import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type TransactionRunner,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { authorize } from "@judokisa/authz";
import { createApp } from "../../src/app.ts";
import { testIntegrations } from "../services.ts";
import { setAccountStatus, type AccountStatus } from "../../src/accounts/status.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { credentialResolver } from "../../src/principal.ts";
import { routes } from "../../src/routes/index.ts";

// Blacklist and deactivation (S2-5): BR-ID-009, BR-ID-028, BR-ID-029, BR-AUTH-004.
const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00Z"));
let transactions: TransactionRunner;
let identity: LocalIdentity;

const json = { "content-type": "application/json" };
const sanna = "0193a5c0-0000-7000-8000-000000004100";
const iida = "0193a5c0-0000-7000-8000-000000004102";
const mikko = "0193a5c0-0000-7000-8000-000000004103";
const aino = "0193a5c0-0000-7000-8000-000000004104";
const iidaPerson = "0193a5c0-0000-7000-8000-000000004002";

describe("blacklist and deactivation (S2-5)", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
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
  const bearer = (token: string) => ({ authorization: "Bearer " + token });
  const setStatus = (accountId: string, status: AccountStatus) =>
    transactions.write("account.status", (tx) =>
      setAccountStatus(
        tx,
        accountId,
        status === "blacklisted" ? { status, reason: "Test" } : { status },
        clock.now(),
      ),
    );
  async function emailSignIn(email: string) {
    const response = await app().request("/api/v1/auth/local/email", {
      method: "POST",
      headers: json,
      body: JSON.stringify({ email }),
    });
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    return { response, cookie };
  }
  const refresh = (cookie: string) =>
    app().request("/api/v1/auth/refresh", { method: "POST", headers: { cookie } });
  const me = (token: string) => app().request("/api/v1/me", { headers: bearer(token) });

  it("AC-ID-014: a blacklisted account is shut out on both devices and can't sign up again", async () => {
    const phone = await emailSignIn("mikko.rantanen@example.com");
    const laptop = await emailSignIn("mikko.rantanen@example.com");
    const devices = [];
    for (const { response, cookie } of [phone, laptop]) {
      assert.equal(response.status, 200);
      assert.ok(cookie);
      const { accessToken } = (await response.json()) as { accessToken: string };
      assert.equal((await me(accessToken)).status, 200);
      devices.push({ accessToken, cookie });
    }

    assert.equal(await setStatus(mikko, "blacklisted"), true);

    for (const { accessToken, cookie } of devices) {
      // The access token is still valid and unexpired; the account state refuses it.
      await identity.verify(accessToken);
      assert.equal((await me(accessToken)).status, 401);
      assert.equal((await refresh(cookie)).status, 401);
    }
    const { rows } = await db
      .pool()
      .query("SELECT 1 FROM sessions WHERE account_id=$1 AND revoked_at IS NULL", [mikko]);
    assert.equal(rows.length, 0, "blacklisting ends every session");

    // Signing up again with the same email gets the neutral refusal: no session, no new
    // identity token for a first-time profile and no reason.
    const again = await emailSignIn("mikko.rantanen@example.com");
    assert.equal(again.response.status, 401);
    assert.equal(again.cookie, undefined);
    const problem = (await again.response.json()) as Record<string, unknown>;
    assert.equal(problem["code"], "unauthenticated");
    assert.equal("accessToken" in problem, false);
    assert.equal(JSON.stringify(problem).includes("blacklist"), false);
    const accounts = await db
      .pool()
      .query(
        "SELECT 1 FROM accounts a JOIN local_identities i ON i.id=a.local_subject WHERE i.email=$1",
        ["mikko.rantanen@example.com"],
      );
    assert.equal(accounts.rows.length, 1, "no second account for the email");

    // Not offered as a persona shortcut and refused there too.
    const personas = await app().request("/api/v1/auth/local/personas");
    const { items } = (await personas.json()) as { items: { id: string }[] };
    assert.equal(
      items.some(({ id }) => id === mikko),
      false,
    );
    const shortcut = await app().request("/api/v1/auth/local", {
      method: "POST",
      headers: json,
      body: JSON.stringify({ accountId: mikko }),
    });
    assert.equal(shortcut.status, 401);
  });

  it("AC-AUTH-011: a blacklisted account gets 401 from every operation with a valid token", async (t) => {
    // Restored even when an assertion fails: the later tests share this database.
    t.after(() => setStatus(sanna, "active"));
    const { accessToken } = await identity.signIn(sanna);
    assert.equal((await me(accessToken)).status, 200);
    await setStatus(sanna, "blacklisted");
    await identity.verify(accessToken);
    const api = app();
    for (const route of routes) {
      const path = route.path.replace(/\{[^}]+\}/g, iidaPerson);
      const response = await api.request("/api/v1" + path, {
        method: route.method.toUpperCase(),
        headers: { ...bearer(accessToken), ...json },
        ...(route.method === "get" ? {} : { body: "{}" }),
      });
      assert.equal(response.status, 401, `${route.operationId} answers 401`);
    }
  });

  it("BR-ID-029: deactivation refuses like a blacklist and reactivation restores the account", async (t) => {
    t.after(() => setStatus(aino, "active"));
    const before = await emailSignIn("aino.koskinen@example.com");
    assert.equal(before.response.status, 200);
    const { accessToken } = (await before.response.json()) as { accessToken: string };
    assert.ok(before.cookie);

    await setStatus(aino, "deactivated");
    assert.equal((await me(accessToken)).status, 401);
    assert.equal((await refresh(before.cookie)).status, 401);
    assert.equal((await emailSignIn("aino.koskinen@example.com")).response.status, 401);

    await setStatus(aino, "active");
    // Ended sessions stay ended; a new sign-in works and the account is as it was.
    assert.equal((await refresh(before.cookie)).status, 401);
    const after = await emailSignIn("aino.koskinen@example.com");
    assert.equal(after.response.status, 200);
    const token = ((await after.response.json()) as { accessToken: string }).accessToken;
    const account = (await (await me(token)).json()) as { accountId: string };
    assert.equal(account.accountId, aino);
  });

  it("BR-ID-029: a guardian keeps acting for a deactivated child's Person", async (t) => {
    t.after(() => setStatus(iida, "active"));
    await setStatus(iida, "deactivated");
    const { accessToken } = await identity.signIn(sanna);
    const resolve = credentialResolver({ clock, db: db.pool(), identity });
    const principal = await resolve(
      new Request("http://localhost/api/v1/me", { headers: bearer(accessToken) }),
    );
    assert.ok(authorize(principal, "person.view", { personIds: [iidaPerson] }).allowed);
  });

  it("changing the status of an unknown account changes nothing", async () => {
    assert.equal(await setStatus("0193a5c0-0000-7000-8000-000000009999", "blacklisted"), false);
  });
});
