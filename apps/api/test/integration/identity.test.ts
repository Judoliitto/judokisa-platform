import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { decodeJwt, exportJWK, generateKeyPair, SignJWT } from "jose";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { testIntegrations } from "../services.ts";
import { setDelegationStatus, type DelegationStatus } from "../delegation-rows.ts";
import {
  localIdentity,
  accessVerifier,
  sessionSeconds,
  type LocalIdentity,
} from "../../src/local-identity.ts";
import { credentialResolver } from "../../src/principal.ts";
import { authorize } from "@judokisa/authz";
import { routes } from "../../src/routes/index.ts";
import { defineRoute } from "../../src/route.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
let identity: LocalIdentity;
describe("local sign-in", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool(), { forcedConflicts: ["session.create"] });
    await migrate(runner, clock, join(root, "packages/db/migrations"));
    await seed(runner, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, runner);
  });

  const audit = defineRoute({
    operationId: "readAudit",
    method: "get",
    path: "/audit",
    permission: "audit_log.view",
    cache: "private",
    deniedStatus: 403,
    handler: () => Promise.resolve({ body: {} }),
  });
  function app(adapter = identity) {
    return createApp({
      routes: [...routes, audit],
      services: {
        ...testIntegrations(clock),
        db: db.pool(),
        clock,
        identity: adapter,
        transactions: createTransactionRunner(db.pool()),
      },
      logSink: () => undefined,
    });
  }
  const sanna = "0193a5c0-0000-7000-8000-000000004100";
  const bearer = (token: string) => ({ headers: { authorization: "Bearer " + token } });
  function signIn(accountId: string) {
    return app().request("/api/v1/auth/local", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accountId }),
    });
  }

  it("guardian access ends on the Finnish birthday and never grants account control", async () => {
    const iida = "0193a5c0-0000-7000-8000-000000004002";
    const time = testClock(new Date("2030-08-01T20:59:59Z"));
    const adapter = await localIdentity(time, createTransactionRunner(db.pool()));
    const resolve = credentialResolver({ clock: time, db: db.pool(), identity: adapter });
    const { accessToken } = await adapter.signIn(sanna);
    const request = new Request("http://localhost/api/v1/me", bearer(accessToken));
    const facts = { personIds: [iida] };
    const beforeBirthday = await resolve(request);
    assert.ok(authorize(beforeBirthday, "person.view", facts).allowed);
    assert.equal(authorize(beforeBirthday, "account.manage", facts).allowed, false);
    time.advance(1000);
    assert.equal(authorize(await resolve(request), "person.view", facts).allowed, false);
  });

  it("BR-AUTH-007: only an active guardian delegation gives access", async () => {
    const aino = "0193a5c0-0000-7000-8000-000000004004";
    const resolve = credentialResolver({ clock, db: db.pool(), identity });
    const { accessToken } = await identity.signInEmail("tiina.koskinen@example.com");
    const allowed = async () => {
      const principal = await resolve(
        new Request("http://localhost/api/v1/me", bearer(accessToken)),
      );
      return authorize(principal, "person.view", { personIds: [aino] }).allowed;
    };
    const setStatus = (status: DelegationStatus) => setDelegationStatus(db.pool(), aino, status);

    // As seeded: Tiina's request for Aino waits for approval (sample-data.md §1).
    assert.equal(await allowed(), false, "as seeded");
    try {
      for (const status of ["requested", "rejected", "revoked", "expired"] as const) {
        await setStatus(status);
        assert.equal(await allowed(), false, status);
      }
      // The same delegation gives access once active, so the status is what denied it.
      await setStatus("active");
      assert.equal(await allowed(), true, "active");
    } finally {
      await setStatus("requested");
    }
  });

  it("AC-ID-016: revocation covers existing access tokens and refresh cookies on both devices", async () => {
    const mikko = "0193a5c0-0000-7000-8000-000000004103";
    const phone = await identity.signIn(mikko);
    const laptop = await identity.signIn(mikko);
    const unrelated = await identity.signIn(sanna);
    const api = app();
    const refresh = (token: string) =>
      api.request("/api/v1/auth/refresh", {
        method: "POST",
        headers: { cookie: "__Secure-judokisa=" + token },
      });
    assert.equal((await refresh(phone.accessToken)).status, 401);
    const result = await api.request("/api/v1/me/sign-out-everywhere", {
      method: "POST",
      ...bearer(laptop.accessToken),
    });
    assert.equal(result.status, 204);
    for (const device of [phone, laptop]) {
      assert.equal((await refresh(device.refreshToken)).status, 401);
      assert.equal((await api.request("/api/v1/me", bearer(device.accessToken))).status, 401);
    }
    assert.equal((await refresh(unrelated.refreshToken)).status, 200);
  });

  it("BR-ID-008: sign-out with an expired or invalid cookie still clears it", async () => {
    for (const cookie of ["not-a-token", (await identity.signIn(sanna)).accessToken]) {
      const result = await app().request("/api/v1/auth/sign-out", {
        method: "POST",
        headers: { cookie: "__Secure-judokisa=" + cookie },
      });
      assert.equal(result.status, 204);
      assert.match(result.headers.get("set-cookie") ?? "", /__Secure-judokisa=;.*Max-Age=0/);
    }
  });

  it("BR-ID-008: sign-out with an expired refresh token still clears the cookie", async () => {
    const time = testClock(clock.now());
    const adapter = await localIdentity(time, createTransactionRunner(db.pool()));
    const { refreshToken } = await adapter.signIn(sanna);
    time.advance(sessionSeconds * 1000 + 1000);
    await assert.rejects(adapter.refresh(refreshToken), { status: 401 });
    const result = await app(adapter).request("/api/v1/auth/sign-out", {
      method: "POST",
      headers: { cookie: "__Secure-judokisa=" + refreshToken },
    });
    assert.equal(result.status, 204);
    assert.match(result.headers.get("set-cookie") ?? "", /__Secure-judokisa=;.*Max-Age=0/);
  });

  it("sign-out refuses invalid bearer credentials", async () => {
    const result = await app().request("/api/v1/auth/sign-out", {
      method: "POST",
      ...bearer("not-a-token"),
    });
    assert.equal(result.status, 401);
  });

  it("BR-ID-007: idle expiry, fixed outer limit and access expiry", async () => {
    const time = testClock(clock.now());
    const adapter = await localIdentity(time, createTransactionRunner(db.pool()));
    const day = 86400000;
    const idle = await adapter.signIn(sanna);
    const active = await adapter.signIn(sanna);
    time.advance(3600000);
    await assert.rejects(adapter.verify(active.accessToken), { status: 401 });
    await adapter.refresh(active.refreshToken);
    time.advance(30 * day - 3600000);
    await assert.rejects(adapter.refresh(idle.refreshToken), { status: 401 });
    await adapter.refresh(active.refreshToken);
    for (let i = 0; i < 5; i++) {
      time.advance(29 * day);
      await adapter.refresh(active.refreshToken);
    }
    time.advance(5 * day - 1000);
    const last = await adapter.refresh(active.refreshToken);
    await adapter.verify(last);
    time.advance(1000);
    await assert.rejects(adapter.verify(last), { status: 401 });
    await assert.rejects(adapter.refresh(active.refreshToken), { status: 401 });
  });

  async function lastUsed(sessionId: string) {
    const { rows } = await db
      .pool()
      .query<{ last_used_at: Date }>("SELECT last_used_at FROM sessions WHERE id=$1", [sessionId]);
    return rows[0]?.last_used_at.getTime();
  }
  const sid = (token: string) => decodeJwt(token)["sid"] as string;

  it("BR-ID-007: a bearer request checks the session with plain reads and writes nothing", async () => {
    const time = testClock(clock.now());
    const runner = createTransactionRunner(db.pool());
    const writes: string[] = [];
    const adapter = await localIdentity(time, {
      write: (name, fn) => (writes.push(name), runner.write(name, fn)),
    });
    const statements: string[] = [];
    const pool = db.pool();
    const reads = {
      query: ((text: string, values?: unknown[]) => (
        statements.push(text),
        pool.query(text, values)
      )) as typeof pool.query,
    };
    const resolve = credentialResolver({ clock: time, db: reads, identity: adapter });
    const { accessToken } = await adapter.signIn(sanna);
    const signedIn = await lastUsed(sid(accessToken));
    writes.length = 0;
    time.advance(59 * 60000);
    const request = new Request("http://localhost/api/v1/me", bearer(accessToken));
    await Promise.all([resolve(request), resolve(request), resolve(request)]);
    assert.deepEqual(writes, []);
    assert.ok(statements.length > 0);
    for (const sql of statements) assert.match(sql.trim(), /^SELECT\b/i);
    assert.equal(await lastUsed(sid(accessToken)), signedIn);
  });

  it("BR-ID-007: refresh records last use and the 30 idle days count from the last refresh", async () => {
    const time = testClock(clock.now());
    const adapter = await localIdentity(time, createTransactionRunner(db.pool()));
    const resolve = credentialResolver({ clock: time, db: db.pool(), identity: adapter });
    const day = 86400000;
    const { refreshToken } = await adapter.signIn(sanna);
    time.advance(50 * 60000);
    const access = await adapter.refresh(refreshToken);
    const refreshedAt = time.now().getTime();
    assert.equal(await lastUsed(sid(access)), refreshedAt);
    time.advance(59 * 60000);
    await resolve(new Request("http://localhost/api/v1/me", bearer(access)));
    assert.equal(await lastUsed(sid(access)), refreshedAt);
    time.advance(30 * day - 59 * 60000 - 1);
    await adapter.refresh(refreshToken);
    time.advance(30 * day);
    await assert.rejects(adapter.refresh(refreshToken), { status: 401 });
  });

  it("AC-ID-015: cookie alone cannot read /me, even if sent as a bearer token", async () => {
    const response = await signIn(sanna);
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    assert.equal((await app().request("/api/v1/me", { headers: { cookie } })).status, 401);
    assert.equal(
      (await app().request("/api/v1/me", bearer(cookie.slice(cookie.indexOf("=") + 1)))).status,
      401,
    );
    const { accessToken } = (await response.json()) as { accessToken: string };
    const me = await app().request("/api/v1/me", bearer(accessToken));
    assert.equal(me.status, 200);
    assert.equal(me.headers.get("cache-control"), "private, no-store");
    assert.equal(((await me.json()) as { accountId: string }).accountId, sanna);
  });

  it("AC-AUTH-010: a verified group claim cannot give Sanna audit access", async () => {
    const { accessToken } = await identity.signIn(sanna);
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const verify = accessVerifier(
      { keys: [{ ...(await exportJWK(publicKey)), kid: "test" }] },
      clock,
    );
    const token = await new SignJWT({
      ...decodeJwt(accessToken),
      "cognito:groups": ["administrator"],
    })
      .setProtectedHeader({ alg: "RS256", kid: "test" })
      .sign(privateKey);
    const api = app({ ...identity, verify });
    assert.equal((await api.request("/api/v1/me", bearer(token))).status, 200);
    assert.equal((await api.request("/api/v1/audit", bearer(token))).status, 403);
    assert.equal((await app().request("/api/v1/audit", bearer(token))).status, 401);
  });

  it("only the seven shortcuts can sign in by ID, and roles come from the seed", async () => {
    const response = await app().request("/api/v1/auth/local/personas");
    const { items } = (await response.json()) as {
      items: { id: string; firstName: string; description: { fi: string; en: string } | null }[];
    };
    assert.equal(items.length, 7);
    for (const { description } of items) assert.ok(description?.fi && description.en);
    assert.deepEqual(items.find(({ firstName }) => firstName === "Leena")?.description, {
      fi: "Kilpailunjohtaja, Espoon Kevätjudo 2027",
      en: "Competition Manager of Espoon Kevätjudo 2027",
    });
    const expected: Record<string, string[]> = {
      Mikko: ["club_representative", "judoshiai_operator"],
      Leena: [
        "competition_manager",
        "competition_manager",
        "competition_manager",
        "competition_manager",
      ],
      Heidi: ["competition_responsible", "competition_responsible"],
      Sanna: ["video_operator"],
      Jari: ["referee"],
      Sami: ["referee"],
      Petri: ["coordinator"],
      Antti: ["commission", "competition_manager"],
      Kaisa: ["administrator"],
      Ville: ["maintainer"],
    };
    const roles = async (accessToken: string) => {
      const me = await app().request("/api/v1/me", bearer(accessToken));
      assert.equal(me.status, 200);
      return ((await me.json()) as { roles: string[] }).roles.sort();
    };
    for (const item of items) {
      const { accessToken } = (await (await signIn(item.id)).json()) as { accessToken: string };
      assert.deepEqual(await roles(accessToken), (expected[item.firstName] ?? []).sort());
    }
    // Without a shortcut they sign in by email only (sample-data.md §1.1).
    for (const [firstName, email, suffix] of [
      ["Jari", "jari.makela@example.com", "4105"],
      ["Petri", "petri.honkanen@example.com", "4107"],
      ["Heidi", "heidi.laine@example.com", "4110"],
      ["Ville", "ville.mattila@example.com", "4111"],
      ["Sami", "sami.vuorinen@example.com", "4112"],
    ] as const) {
      assert.equal((await signIn("0193a5c0-0000-7000-8000-00000000" + suffix)).status, 401);
      const { accessToken } = await identity.signInEmail(email);
      assert.deepEqual(await roles(accessToken), (expected[firstName] ?? []).sort());
    }
    assert.equal((await signIn("0193a5c0-0000-7000-8000-000000004113")).status, 401);
  });
});
