// Reading one entry through the real sign-in, sessions and authorization layer (slice 2):
// AC-DEV-002 (mock sign-in respects authorization) and AC-AUTH-015 (Maintainer sees no
// personal data).
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { authorize, type ResourceFacts } from "@judokisa/authz";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { testIntegrations } from "../services.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { credentialResolver } from "../../src/principal.ts";
import { defineRoute } from "../../src/route.ts";
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));

const accounts = {
  sanna: "0193a5c0-0000-7000-8000-000000004100",
  iida: "0193a5c0-0000-7000-8000-000000004102",
  mikko: "0193a5c0-0000-7000-8000-000000004103",
  jari: "0193a5c0-0000-7000-8000-000000004105",
  kaisa: "0193a5c0-0000-7000-8000-000000004108",
  ville: "0193a5c0-0000-7000-8000-000000004111",
};
const iidaPerson = "0193a5c0-0000-7000-8000-000000004002";
const jariPerson = "0193a5c0-0000-7000-8000-000000004005";
const talvijudo = "0193a5c0-0000-7000-8000-000000000202";
const marraskuunJudo = "0193a5c0-0000-7000-8000-000000000201";
const vantaanJukara = "0193a5c0-0000-7000-8000-000000001134";
/** Iida Lehtinen's entry in Lahden Marraskuun Judo 2026 (seed 0012-entries.json). */
const iidaEntry = "0193a5c0-0000-7000-8000-000000004700";
/** Personal data of the seed people involved; none of it may reach a log line. */
const personal = ["Sanna", "Iida", "Jari", "Ville", "Lehtinen", "Mäkelä", "Mattila", "@"];

let identity: LocalIdentity;

describe("entries", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(root, "packages/db/migrations"));
    await seed(runner, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, runner);
  });

  function app(extra: Parameters<typeof createApp>[0]["routes"] = [], lines: string[] = []) {
    return createApp({
      routes: [...routes, ...extra],
      services: {
        ...testIntegrations(clock),
        db: db.pool(),
        clock,
        identity,
        transactions: createTransactionRunner(db.pool()),
      },
      logSink: (line) => lines.push(line),
    });
  }
  const bearer = (token: string) => ({ headers: { authorization: "Bearer " + token } });
  async function signIn(api: ReturnType<typeof app>, accountId: string) {
    const response = await api.request("/api/v1/auth/local", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ accountId }),
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
    const { accessToken } = (await response.json()) as { accessToken: string };
    return { accessToken, cookie };
  }
  /** For Jari, who has no sign-in shortcut (sample-data.md §1.1). */
  async function signInEmail(api: ReturnType<typeof app>, email: string) {
    const response = await api.request("/api/v1/auth/local/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email }),
    });
    assert.equal(response.status, 200);
    const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? "";
    const { accessToken } = (await response.json()) as { accessToken: string };
    return { accessToken, cookie };
  }
  async function readEntry(accountId: string, entryId = iidaEntry) {
    const api = app();
    const { accessToken } = await signIn(api, accountId);
    return api.request(`/api/v1/entries/${entryId}`, bearer(accessToken));
  }

  it("AC-DEV-002: Jari gets 404 for Iida's entry; after switching persona, Sanna opens it; logs name accounts by ID only", async () => {
    const lines: string[] = [];
    const api = app([], lines);

    const jari = await signInEmail(api, "jari.makela@example.com");
    const denied = await api.request(`/api/v1/entries/${iidaEntry}`, bearer(jari.accessToken));
    assert.equal(denied.status, 404);
    const deniedBody = await denied.text();
    assert.doesNotMatch(deniedBody, /Iida|Lehtinen/);

    // Switch persona: sign out of Jari's session, then sign in as Sanna (developer-experience.md §5.4).
    const signOut = await api.request("/api/v1/auth/sign-out", {
      method: "POST",
      headers: { cookie: jari.cookie },
    });
    assert.equal(signOut.status, 204);
    const sanna = await signIn(api, accounts.sanna);
    const opened = await api.request(`/api/v1/entries/${iidaEntry}`, bearer(sanna.accessToken));
    assert.equal(opened.status, 200);
    assert.equal(opened.headers.get("cache-control"), "private, no-store");
    const entry = (await opened.json()) as {
      id: string;
      competitionId: string;
      weightClass: string;
      status: string;
      participants: { personId: string; firstName: string; lastName: string }[];
    };
    assert.equal(entry.id, iidaEntry);
    assert.equal(entry.competitionId, marraskuunJudo);
    assert.equal(entry.weightClass, "-44");
    assert.equal(entry.status, "registered");
    assert.deepEqual(
      entry.participants.map(({ personId, firstName, lastName }) => [
        personId,
        firstName,
        lastName,
      ]),
      [[iidaPerson, "Iida", "Lehtinen"]],
    );

    // Nothing carries across: Jari's signed-out session no longer reads anything.
    const after = await api.request(`/api/v1/entries/${iidaEntry}`, bearer(jari.accessToken));
    assert.equal(after.status, 401);

    const log = lines.join("\n");
    assert.ok(lines.length > 0);
    for (const accountId of [accounts.jari, accounts.sanna]) {
      assert.ok(log.includes(`"accountId":"${accountId}"`), "logs name the account by ID");
    }
    const deniedLine = lines.find((line) => line.includes('"authz.denied"'));
    assert.match(deniedLine ?? "", new RegExp(`"accountId":"${accounts.jari}"`));
    for (const value of personal) assert.ok(!log.includes(value), "no personal data in logs");
  });

  it("registration.view: Iida herself and an Administrator open the entry; others in no scope get 404", async () => {
    assert.equal((await readEntry(accounts.iida)).status, 200);
    assert.equal((await readEntry(accounts.kaisa)).status, 200);
    // Mikko represents another club, not Iida's.
    assert.equal((await readEntry(accounts.mikko)).status, 404);
    // An unknown ID and a malformed one answer like an entry the caller is not covered for.
    for (const id of ["0193a5c0-0000-7000-8000-000000004799", "not-an-id"]) {
      assert.equal((await readEntry(accounts.kaisa, id)).status, 404);
      assert.equal((await readEntry(accounts.sanna, id)).status, 404);
    }
    // Signing in is checked before any record is looked up.
    assert.equal((await app().request(`/api/v1/entries/${iidaEntry}`)).status, 401);
  });

  it("BR-AUTH-006: a Club Representative opens a member's entry until the member blocks the club", async () => {
    const sofiaEntry = "0193a5c0-0000-7000-8000-000000004710";
    assert.equal((await readEntry(accounts.mikko, sofiaEntry)).status, 200);
    await db.pool().query(
      `INSERT INTO person_club_blocks
         SELECT $1, p.person_id, m.club_id, $2, now(), now()
           FROM entry_participants p JOIN club_memberships m ON m.person_id = p.person_id
          WHERE p.entry_id = $3`,
      ["0193a5c0-0000-7000-8000-000000005091", accounts.kaisa, sofiaEntry],
    );
    assert.equal((await readEntry(accounts.mikko, sofiaEntry)).status, 404);
    assert.equal((await readEntry(accounts.kaisa, sofiaEntry)).status, 200);
  });

  describe("AC-AUTH-015: Maintainer sees no personal data", () => {
    // Person, referee invitation and audit reads have no operation yet. These routes stand in
    // for them with real scope facts and a handler that would return personal data, to prove
    // the router denies the Maintainer before any handler runs.
    const leak = () => Promise.resolve({ body: { firstName: "Iida", lastName: "Lehtinen" } });
    const standIns = [
      defineRoute({
        operationId: "testGetPerson",
        method: "get",
        path: "/test/persons/{personId}",
        permission: "person.view",
        cache: "private",
        scope: () => Promise.resolve({ personIds: [iidaPerson], clubIds: [vantaanJukara] }),
        handler: leak,
      }),
      defineRoute({
        operationId: "testGetRefereeInvitation",
        method: "get",
        path: "/test/referee-invitations/{invitationId}",
        permission: "referee_invitation.respond",
        cache: "private",
        scope: () => Promise.resolve({ personIds: [jariPerson], competitionId: talvijudo }),
        handler: leak,
      }),
      defineRoute({
        operationId: "testListRefereeInvitations",
        method: "get",
        path: "/test/competitions/{competitionId}/referee-invitations",
        permission: "referee_invitation.view_competition",
        cache: "private",
        scope: () => Promise.resolve({ competitionId: talvijudo }),
        handler: leak,
      }),
      defineRoute({
        operationId: "testGetAuditEntry",
        method: "get",
        path: "/test/audit/{auditId}",
        permission: "audit_log.view",
        cache: "private",
        deniedStatus: 403,
        handler: leak,
      }),
    ];
    const id = "0193a5c0-0000-7000-8000-000000009999";

    it("AC-AUTH-015: person, registration, referee invitation and audit reads are 404 or 403 with no personal data", async () => {
      const lines: string[] = [];
      const api = app(standIns, lines);
      const { accessToken } = await signInEmail(api, "ville.mattila@example.com");
      for (const path of [
        `/entries/${iidaEntry}`,
        `/test/persons/${iidaPerson}`,
        `/test/referee-invitations/${id}`,
        `/test/competitions/${talvijudo}/referee-invitations`,
        `/test/audit/${id}`,
      ]) {
        const response = await api.request("/api/v1" + path, bearer(accessToken));
        assert.ok([403, 404].includes(response.status), `${path}: ${String(response.status)}`);
        const body = await response.text();
        for (const value of ["Iida", "Lehtinen", "Jari", "Mäkelä", "@"]) {
          assert.ok(!body.includes(value), `${path} returns no personal data`);
        }
      }
      // Each answer came from the authorization layer, not from a missing record.
      const denials = lines.filter((line) => line.includes('"authz.denied"'));
      assert.equal(denials.length, 5);
      for (const line of denials) assert.match(line, new RegExp(`"accountId":"${accounts.ville}"`));
    });

    it("AC-AUTH-015: the layer denies the Maintainer every person, registration, referee invitation and audit action, whatever the facts", async () => {
      const resolve = credentialResolver({ clock, db: db.pool(), identity });
      const { accessToken } = await identity.signInAccount(accounts.ville);
      const ville = await resolve(new Request("http://localhost/api/v1/me", bearer(accessToken)));
      assert.ok(ville.kind === "account");
      assert.deepEqual(ville.federationRoles, ["maintainer"]);

      const facts: ResourceFacts = {
        competitionId: talvijudo,
        clubIds: [vantaanJukara],
        personIds: [iidaPerson],
        recordId: id,
      };
      const actions = [
        "person.view",
        "registration.view",
        "registration.view_all",
        "registration.analyze",
        "referee_invitation.manage",
        "referee_invitation.view_competition",
        "referee_invitation.respond",
        "referee.view_contact_details",
        "audit_log.view",
      ];
      for (const action of actions) {
        assert.equal(authorize(ville, action, facts).allowed, false, action);
      }
    });
  });
});
