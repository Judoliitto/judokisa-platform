// `listMyPeople`, `listPersonDelegations` and `listDelegationRequestsToDecide`
// (features/delegations.md): who sees what, and nothing more. The people are those of
// specs/sample-data.md; the coach link and the Vantaan Jukara representative exist only here.
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import type { components } from "../../../../packages/api-client/src/schema.ts";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { routes } from "../../src/routes/index.ts";
import { insertDelegation } from "../delegation-rows.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const TODAY = "2026-11-22T10:00:00+02:00";
const clock = testClock(new Date(TODAY));

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const [sanna, eetu, iida, mikko, aino, kaisa, ville] = [
  id(4000),
  id(4001),
  id(4002),
  id(4003),
  id(4004),
  id(4008),
  id(4011),
];
const [tiina, nina, saga] = [id(4013), id(4016), id(4030)];
const account = (person: string) => person.replace(/40(\d\d)$/, "41$1");
const request = id(4602);
const [vantaanJukara, tampereenJudo] = [id(1134), id(1122)];
const changed = [
  "persons",
  "delegations",
  "club_memberships",
  "claim_invitations",
  "action_tokens",
];

let identity: LocalIdentity;

async function get(person: string, path: string) {
  const pool = db.pool();
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      db: pool,
      identity,
      transactions: createTransactionRunner(pool),
    },
    logSink: () => undefined,
  });
  // The clock moves between tests, further than a session lasts.
  const now = clock.now();
  const { accessToken } = await identity.signInAccount(account(person));
  clock.set(now);
  const response = await app.request(`/api/v1${path}`, {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  const text = await response.text();
  return { status: response.status, text, body: JSON.parse(text) as unknown };
}
function must<T>(value: T | null | undefined): T {
  assert.ok(value !== null && value !== undefined);
  return value;
}
type Schemas = components["schemas"];
async function people(person: string) {
  const { body, ...response } = await get(person, "/me/people");
  return { ...response, ...(body as Schemas["MyPeople"]) };
}
const toDecide = async (person: string) =>
  ((await get(person, "/me/delegation-requests")).body as Schemas["DelegationRequestsToDecide"])
    .items;
async function delegations(caller: string, subject: string) {
  const response = await get(caller, `/persons/${subject}/delegations`);
  return { ...response, body: response.body as Schemas["PersonDelegations"] };
}

const query = (sql: string, values: unknown[] = []) => db.pool().query(sql, values);
const born = (person: string, date: string | null) =>
  query("UPDATE persons SET date_of_birth = $2 WHERE id = $1", [person, date]);

async function invite(person: string, inviter: string, expiresAt: string) {
  await query(
    `INSERT INTO action_tokens (id, purpose, subject_id, expires_at, created_at, updated_at)
     VALUES ($1, 'claim_invitation', $1, $2, $3, $3)`,
    [id(4801), expiresAt, clock.now()],
  );
  await query(
    `INSERT INTO claim_invitations (id, person_id, kind, email, invited_by_account_id, token_id,
       status, created_at, updated_at)
     VALUES ($1, $2, 'guardian_invite', 'koti@example.com', $3, $1, 'pending', $4, $4)`,
    [id(4801), person, account(inviter), clock.now()],
  );
}

async function endRequest(status: string, reason: string, at: string) {
  await query("UPDATE delegations SET status = $2, end_reason = $3, ended_at = $4 WHERE id = $1", [
    request,
    status,
    reason,
    at,
  ]);
}

describe("family lists", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(root, "packages/db/migrations"));
    await seed(runner, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, runner);
    // Tiina has no date of birth in the seed, and can't use the service before entering one.
    await born(tiina, "1985-03-01");
    await snapshotTables(db.pool(), changed);
  });
  beforeEach(async () => {
    clock.set(new Date(TODAY));
    await restoreTables(db.pool(), changed);
  });
  after(async () => {
    await restoreTables(db.pool(), changed);
  });

  it("AC-ID-030: who can act for me is complete and shows names only", async () => {
    await insertDelegation(db.pool(), id(4690), mikko, iida, { type: "coach" });
    await query(
      `INSERT INTO club_memberships (id, person_id, club_id, representative, status)
       VALUES ($1, $2, $3, true, 'confirmed')`,
      [id(4790), ville, vantaanJukara],
    );
    const { status, body, text } = await delegations(iida, iida);
    assert.equal(status, 200);
    const [guardian, coach] = body.delegates.map(must);
    assert.ok(guardian && coach);
    assert.deepEqual(body, {
      person: { id: iida, firstName: "Iida", lastName: "Lehtinen" },
      isMe: true,
      managedByGuardian: false,
      delegates: [
        {
          id: guardian.id,
          version: guardian.version,
          type: "guardian",
          name: { firstName: "Sanna", lastName: "Lehtinen" },
          isMe: false,
          actions: [],
          noActionReason: "administrator_only",
        },
        {
          id: id(4690),
          version: coach.version,
          type: "coach",
          name: { firstName: "Mikko", lastName: "Rantanen" },
          isMe: false,
          actions: [],
          noActionReason: null,
        },
      ],
      clubs: [
        {
          club: { id: vantaanJukara, name: "Vantaan Jukara" },
          representatives: [{ firstName: "Ville", lastName: "Mattila" }],
        },
      ],
      blockedClubs: [],
      requests: [],
      claimInvitation: null,
    });
    assert.doesNotMatch(text, /@|040 |1985|1979/);
    // The coach link gives the coach nothing (Q135).
    assert.equal((await delegations(mikko, iida)).status, 404);
    assert.deepEqual((await people(mikko)).people, []);
  });

  it("BR-ID-047: for the person, their guardians and Administrators only", async () => {
    assert.equal((await delegations(sanna, iida)).status, 200);
    assert.equal((await delegations(ville, iida)).status, 404);
    assert.equal((await delegations(sanna, id(9999))).status, 404);
    assert.equal((await delegations(kaisa, id(9999))).status, 404);
    const own = must((await delegations(sanna, iida)).body.delegates[0]);
    assert.deepEqual([own.isMe, own.actions, own.noActionReason], [true, ["step_down"], null]);
    const other = must((await delegations(kaisa, iida)).body.delegates[0]);
    assert.deepEqual([other.actions, other.noActionReason], [["revoke"], null]);
  });

  it("BR-ID-046: a blocked club is listed as blocked, without its representatives", async () => {
    const seen = (await delegations(nina, saga)).body;
    assert.deepEqual(seen.clubs, []);
    assert.deepEqual(seen.blockedClubs, [{ id: tampereenJudo, name: "Tampereen Judo" }]);
  });

  it("BR-AUTH-010: a child under 13 with a login sees the list without actions", async () => {
    await born(iida, "2015-08-02");
    await insertDelegation(db.pool(), id(4691), ville, iida, { status: "requested" });
    const { body } = await delegations(iida, iida);
    assert.equal(body.managedByGuardian, true);
    assert.equal(body.requests.length, 1);
    for (const row of [...body.delegates, ...body.requests]) assert.deepEqual(row.actions, []);
    assert.deepEqual(await toDecide(iida), []);
  });

  it("a guardian's people, with the account email and what they may do", async () => {
    await invite(eetu, sanna, "2026-12-01T10:00:00Z");
    const body = await people(sanna);
    assert.equal(body.canAddChild, true);
    assert.deepEqual(body.requests, []);
    assert.equal(body.me.firstName, "Sanna");
    const [eetuCard, iidaCard] = body.people;
    assert.ok(eetuCard && iidaCard);
    assert.deepEqual(eetuCard.person, {
      id: eetu,
      firstName: "Eetu",
      lastName: "Lehtinen",
      dateOfBirth: "2017-03-14",
      judoGrade: "kyu6",
      clubs: [{ id: vantaanJukara, name: "Vantaan Jukara", status: "confirmed" }],
    });
    assert.deepEqual(
      [eetuCard.hasAccount, eetuCard.accountEmail, eetuCard.actions],
      [false, null, ["step_down", "invite_to_own_login", "revoke_invitation"]],
    );
    assert.equal(must(eetuCard.claimInvitation).email, "koti@example.com");
    assert.equal(must(eetuCard.claimInvitation).expiresAt, "2026-12-01T10:00:00.000Z");
    assert.deepEqual(
      [iidaCard.hasAccount, iidaCard.accountEmail, iidaCard.claimInvitation, iidaCard.actions],
      [true, "iida.lehtinen@example.com", null, ["step_down"]],
    );
    // The other list has the invitation without its address.
    const listed = await delegations(sanna, eetu);
    assert.deepEqual(listed.body.claimInvitation, {
      id: id(4801),
      expiresAt: "2026-12-01T10:00:00.000Z",
      actions: ["revoke"],
    });
    assert.doesNotMatch(listed.text, /@/);

    clock.set(new Date("2026-12-01T10:00:00Z"));
    assert.equal(must((await people(sanna)).people[0]).claimInvitation, null, "expired");
    assert.equal((await delegations(sanna, eetu)).body.claimInvitation, null);
  });

  it("Q138: an invitation by someone who is no longer a guardian is not pending", async () => {
    await invite(eetu, ville, "2026-12-01T10:00:00Z");
    assert.equal(must((await people(sanna)).people[0]).claimInvitation, null);
    assert.equal((await delegations(sanna, eetu)).body.claimInvitation, null);
  });

  it("a child acts for nobody and can't add a child", async () => {
    const body = await people(iida);
    assert.deepEqual([body.people, body.requests, body.canAddChild], [[], [], false]);
  });

  it("BR-ID-031: a request shows only what the requester typed", async () => {
    await query("UPDATE delegations SET requested_first_name = 'aino' WHERE id = $1", [request]);
    const body = await people(tiina);
    const { text } = body;
    assert.deepEqual(body.people, []);
    assert.deepEqual(body.requests, [
      {
        id: request,
        version: must(body.requests[0]).version,
        firstName: "aino",
        lastName: "Koskinen",
        state: "pending",
        requestedAt: "2026-11-18T09:00:00.000Z",
        expiresAt: "2026-12-18T09:00:00.000Z",
        endedAt: null,
        canCancel: true,
      },
    ]);
    assert.doesNotMatch(text, new RegExp(`${aino}|2011|kyu|Seinäjoen`));
  });

  const state = async () => {
    const [row] = (await people(tiina)).requests;
    return row ? [row.state, row.endedAt, row.canCancel] : null;
  };

  it("BR-ID-035: a request expires in 30 days without a job, and is shown 30 days more", async () => {
    clock.set(new Date("2026-12-18T08:59:59.999Z"));
    assert.deepEqual(await state(), ["pending", null, true]);
    assert.equal((await toDecide(aino)).length, 1);
    clock.set(new Date("2026-12-18T09:00:00Z"));
    assert.deepEqual(await state(), ["expired", "2026-12-18T09:00:00.000Z", false]);
    assert.deepEqual(await toDecide(aino), []);
    assert.deepEqual((await delegations(aino, aino)).body.requests, []);
    // The same answer once a job has ended it, a little later.
    await endRequest("rejected", "request_expired", "2026-12-19T01:00:00Z");
    assert.deepEqual(await state(), ["expired", "2026-12-18T09:00:00.000Z", false]);
    clock.set(new Date("2027-01-17T09:00:00Z"));
    assert.equal(await state(), null);
  });

  it("a request on a child who turns 18 expires that day", async () => {
    await born(aino, "2008-11-25");
    clock.set(new Date("2026-11-24T23:59:59+02:00"));
    assert.equal((await state())?.[0], "pending");
    clock.set(new Date("2026-11-25T00:00:00+02:00"));
    assert.deepEqual(await state(), ["expired", "2026-11-24T22:00:00.000Z", false]);
    assert.deepEqual(await toDecide(aino), []);
    assert.deepEqual((await delegations(aino, aino)).body.requests, []);
  });

  it("shows a rejected request, but not a cancelled one or one that was replaced", async () => {
    await endRequest("rejected", "rejected", "2026-11-20T10:00:00Z");
    assert.deepEqual(await state(), ["rejected", "2026-11-20T10:00:00.000Z", false]);
    await insertDelegation(db.pool(), id(4692), tiina, aino);
    assert.equal(await state(), null, "an active link");
    await query(
      `UPDATE delegations SET status = 'revoked', end_reason = 'revoked', ended_at = $2,
              requested_at = $2 WHERE id = $1`,
      [id(4692), "2026-11-21T10:00:00Z"],
    );
    assert.equal(await state(), null, "a newer request");
    await query("DELETE FROM delegations WHERE id = $1", [id(4692)]);
    await query(
      `UPDATE delegations SET status = 'revoked', end_reason = 'stepped_down',
              requested_first_name = NULL, requested_last_name = NULL WHERE id = $1`,
      [request],
    );
    assert.equal(await state(), null, "cancelled");
  });

  it("BR-ID-033: the athlete and a guardian are asked to decide, nobody else", async () => {
    const item = must((await toDecide(aino))[0]);
    assert.deepEqual(item, {
      id: request,
      version: item.version,
      subject: { id: aino, firstName: "Aino", lastName: "Koskinen" },
      isAboutMe: true,
      requester: { firstName: "Tiina", lastName: "Koskinen" },
      requestedAt: "2026-11-18T09:00:00.000Z",
      expiresAt: "2026-12-18T09:00:00.000Z",
    });
    // Tiina made it, Kaisa only has a role, and the others have nothing to do with Aino.
    for (const other of [tiina, kaisa, sanna, iida]) assert.deepEqual(await toDecide(other), []);
    await insertDelegation(db.pool(), id(4693), ville, aino);
    const asGuardian = must((await toDecide(ville))[0]);
    assert.equal(asGuardian.isAboutMe, false);

    const offered = async (caller: string) =>
      must((await delegations(caller, aino)).body.requests[0]).actions;
    for (const who of [aino, ville, kaisa])
      assert.deepEqual(await offered(who), ["approve", "reject"]);
  });
});
