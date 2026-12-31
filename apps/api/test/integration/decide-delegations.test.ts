// approveDelegationRequest, rejectDelegationRequest and revokeDelegation
// (features/delegations.md BR-ID-033 to BR-ID-040), with the people of specs/sample-data.md.
import assert from "node:assert/strict";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type TransactionRunner,
  type Tx,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import type { components } from "../../../../packages/api-client/src/schema.ts";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { recipientId } from "../../src/notifications/message.ts";
import { createNotifications, type Notifications } from "../../src/notifications/service.ts";
import { routes } from "../../src/routes/index.ts";
import { insertDelegation } from "../delegation-rows.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const TODAY = "2026-11-22T10:00:00+02:00";
const clock = testClock(new Date(TODAY));

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
/** Sanna is the guardian of Eetu and Iida (14). Kaisa is an Administrator. */
const people = {
  sanna: 4000,
  eetu: 4001,
  iida: 4002,
  mikko: 4003,
  aino: 4004,
  leena: 4006,
  kaisa: 4008,
  heidi: 4010,
  ville: 4011,
  tiina: 4013,
  katja: 4015,
  veeti: 4018,
  emma: 4026,
} as const;
type Name = keyof typeof people;
const person = (name: Name) => id(people[name]);
const account = (name: Name) => id(people[name] + 100);
const nameOf = new Map((Object.keys(people) as Name[]).map((name) => [account(name), name]));

const [eetuLink, iidaLink] = [id(4600), id(4601)];
/** Tiina asked on 18.11.2026 to be the guardian of Aino (15, own account). */
const ainoRequest = id(4602);
const veetiRequest = id(4607);
const other = id(4690);
const changed = ["persons", "delegations", "federation_roles"];

type Operation = "approve" | "reject" | "revoke";
type State = components["schemas"]["DelegationState"];

let transactions: TransactionRunner;
let identity: LocalIdentity;
let logs: string[] = [];
/** "event: name, name" of what was raised, by who is told. */
let told: string[] = [];

const notifications = createNotifications({
  clock,
  delivery: {
    enqueue: (_tx, event, messages) => {
      const names = messages.map(({ recipient }) => nameOf.get(recipientId(recipient)) ?? "?");
      told.push(`${event.id}: ${names.sort().join(", ")}`);
      return Promise.resolve();
    },
  },
});

const query = async (sql: string, values: unknown[] = []) =>
  (await db.pool().query<Record<string, unknown>>(sql, values)).rows;
const stored = async (delegationId: string) =>
  (
    await query("SELECT *, valid_until::text AS valid_until FROM delegations WHERE id = $1", [
      delegationId,
    ])
  )[0] ?? {};
const audits = () =>
  query(
    `SELECT actor_account_id AS actor, on_behalf_of_person_id AS person, via, action,
            entity_type AS type, entity_id AS id, before::json AS before, after::json AS after,
            verification_method AS method
       FROM audit_entries ORDER BY occurred_at, entity_id`,
  );
const born = (name: Name, date: string | null) =>
  query("UPDATE persons SET date_of_birth = $2 WHERE id = $1", [person(name), date]);
const makeAdministrator = (name: Name) =>
  query(
    `INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'administrator')
     ON CONFLICT (account_id, role) DO NOTHING`,
    [id(4700 + people[name] - 4000), account(name)],
  );
const guardian = (name: Name, child: Name, delegationId = other) =>
  insertDelegation(db.pool(), delegationId, person(name), person(child));
const guardianRequest = (name: Name, child: Name, delegationId = other) =>
  insertDelegation(db.pool(), delegationId, person(name), person(child), { status: "requested" });

interface Options {
  /** Default: the version in the database, so that a caller who can't see it has it too. */
  ifMatch?: string | null;
  runner?: TransactionRunner;
  notify?: Notifications;
  body?: unknown;
}

async function send(caller: Name | null, method: string, path: string, options: Options = {}) {
  // The clock moves between tests, further than a session lasts.
  const now = clock.now();
  const session = caller && (await identity.signInAccount(account(caller)));
  clock.set(now);
  const app = createApp({
    routes,
    services: {
      clock,
      db: db.pool(),
      identity,
      transactions: options.runner ?? transactions,
      notifications: options.notify ?? notifications,
    },
    logSink: (line) => logs.push(line),
  });
  return app.request(`/api/v1${path}`, {
    method,
    headers: {
      ...(session ? { authorization: `Bearer ${session.accessToken}` } : {}),
      ...(options.ifMatch ? { "if-match": options.ifMatch } : {}),
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
}

async function call(
  caller: Name | null,
  operation: Operation,
  delegationId: string,
  options: Options = {},
) {
  const updatedAt = (await stored(delegationId))["updated_at"] as Date | undefined;
  const { ifMatch = `"${String(updatedAt?.getTime() ?? 0)}"` } = options;
  const path = `/delegations/${delegationId}/${operation}`;
  return send(caller, "POST", path, { ...options, ifMatch });
}

async function saved(response: Response): Promise<State> {
  assert.equal(response.status, 200);
  const state = (await response.json()) as State;
  assert.equal(response.headers.get("etag"), state.version);
  assert.deepEqual(Object.keys(state).sort(), ["endReason", "id", "status", "type", "version"]);
  return state;
}
async function codeOf(response: Response) {
  const { code } = (await response.json()) as { code: string };
  return `${String(response.status)} ${code}`;
}
/** Refused, and nothing is changed, audited or told. */
async function assertRefused(
  expected: string,
  caller: Name | null,
  operation: Operation,
  delegationId: string,
  options: Options = {},
) {
  const earlier = [await stored(delegationId), await audits()];
  const noticesBefore = [...told];
  const label = `${caller ?? "nobody"} ${operation}`;
  assert.equal(await codeOf(await call(caller, operation, delegationId, options)), expected, label);
  assert.deepEqual([await stored(delegationId), await audits()], earlier, label);
  assert.deepEqual(told, noticesBefore, label);
}
const myPeople = async (name: Name) => {
  const response = await send(name, "GET", "/me/people");
  const { people: list } = (await response.json()) as components["schemas"]["MyPeople"];
  return list.map((row) => row.person.id);
};

/** Both transactions take their snapshot, on separate connections, before either writes. */
function race(): TransactionRunner {
  const ready = Promise.withResolvers<undefined>();
  let started = 0;
  return {
    write: (name, change) =>
      transactions.write(name, async (tx) => {
        if (started < 2) {
          await tx.query("SELECT 1 FROM delegations LIMIT 1");
          if (++started === 2) ready.resolve(undefined);
          await ready.promise;
        }
        return change(tx);
      }),
  };
}
/** Something else is saved after the transaction's first query, on another connection. */
function meanwhile(change: () => Promise<unknown>): TransactionRunner {
  let done = false;
  return {
    write: (name, decide) =>
      transactions.write(name, async (tx: Tx) => {
        await tx.query("SELECT 1 FROM delegations LIMIT 1");
        if (!done) {
          done = true;
          await change();
        }
        return decide(tx);
      }),
  };
}

describe("deciding and ending guardian links (S5-A5)", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    // Tiina has no date of birth in the seed, and can't use the service before entering one.
    await born("tiina", "1985-03-01");
    await snapshotTables(db.pool(), changed);
  });
  beforeEach(async () => {
    clock.set(new Date(TODAY));
    await restoreTables(db.pool(), changed);
    await query("DELETE FROM audit_entries");
    [logs, told] = [[], []];
  });
  after(() => {
    // Hard rule 2: identifiers and codes only.
    assert.doesNotMatch(logs.join("\n"), /@|Lehtinen|Koskinen|Tiina|Aino/i);
  });

  it("AC-ID-019: the teen approves her guardian", async () => {
    assert.deepEqual(await myPeople("tiina"), []);
    const state = await saved(await call("aino", "approve", ainoRequest));
    assert.deepEqual([state.status, state.endReason], ["active", null]);

    const row = await stored(ainoRequest);
    assert.equal(row["verification_method"], "athlete_approval");
    assert.equal(row["approved_by_account_id"], account("aino"));
    assert.deepEqual(row["approved_at"], new Date(TODAY));
    assert.equal(row["valid_until"], "2029-05-21");
    assert.deepEqual([row["requested_first_name"], row["requested_last_name"]], [null, null]);
    assert.deepEqual(await audits(), [
      {
        actor: account("aino"),
        person: null,
        via: "self",
        action: "delegation_approved",
        type: "delegation",
        id: ainoRequest,
        before: { status: "requested" },
        after: { status: "active" },
        method: "athlete_approval",
      },
    ]);
    assert.deepEqual(told, ["guardianRequestDecided: tiina", "guardianLinkChanged: aino, tiina"]);
    // On the next request, with no new sign-in needed.
    assert.deepEqual(await myPeople("tiina"), [person("aino")]);
  });

  it("BR-ID-033: an existing guardian or an Administrator approves, with their own method", async () => {
    await guardian("ville", "aino");
    await saved(await call("ville", "approve", ainoRequest));
    assert.equal((await stored(ainoRequest))["verification_method"], "existing_guardian_invite");
    assert.deepEqual(told, [
      "guardianRequestDecided: tiina",
      "guardianLinkChanged: aino, tiina, ville",
    ]);

    await restoreTables(db.pool(), changed);
    await saved(await call("kaisa", "approve", ainoRequest, { body: { check: "club" } }));
    const row = await stored(ainoRequest);
    assert.equal(row["verification_method"], "administrator");
    assert.deepEqual(row["approved_at"], new Date(TODAY));
    assert.deepEqual(
      (await audits()).map(({ via, person: on, method }) => [via, on, method]),
      [
        ["guardian", person("aino"), "existing_guardian_invite"],
        ["administrator", person("aino"), "administrator"],
      ],
    );
  });

  it("AC-ADM-024: an Administrator records how they checked the request", async () => {
    const approval = (body?: unknown) =>
      assertRefused("422 validation_failed", "kaisa", "approve", veetiRequest, { body });
    await approval();
    await approval({ check: "other", checkNote: " " });
    await approval({ check: "unknown" });
    await approval({ check: "phone", checkNote: "ä".repeat(1001) });
    assert.ok(!(await myPeople("heidi")).includes(person("veeti")));

    await saved(await call("kaisa", "approve", veetiRequest, { body: { check: "phone" } }));
    assert.ok((await myPeople("heidi")).includes(person("veeti")));
    const [audit] = await audits();
    assert.deepEqual(
      [audit?.["actor"], audit?.["via"], audit?.["after"]],
      [account("kaisa"), "administrator", { status: "active", check: "phone" }],
    );
    assert.deepEqual(
      (await query("SELECT occurred_at FROM audit_entries"))[0]?.["occurred_at"],
      new Date(TODAY),
    );
    const historyPath = `/users/${person("veeti")}/history`;
    const response = await send("kaisa", "GET", historyPath);
    assert.equal(response.status, 200);
    const { items } = (await response.json()) as components["schemas"]["UserHistory"];
    assert.deepEqual(items.find(({ action }) => action === "delegation_approved")?.after, {
      status: "active",
      check: "phone",
    });
    assert.equal((await send("heidi", "GET", historyPath)).status, 403);

    await assertRefused("422 validation_failed", "aino", "approve", ainoRequest, {
      body: { checkNote: "An unsolicited note" },
    });
    await saved(await call("aino", "approve", ainoRequest));
  });

  it("BR-ADM-023: an Administrator's optional note is available only in the audit and history", async () => {
    const note = "Checked the guardian relationship in the club";
    await saved(
      await call("kaisa", "approve", ainoRequest, {
        body: { check: "other", checkNote: ` ${note} ` },
      }),
    );
    const expected = { status: "active", check: "other", checkNote: note };
    assert.deepEqual((await audits())[0]?.["after"], expected);
    const response = await send("kaisa", "GET", `/users/${person("aino")}/history`);
    const { items } = (await response.json()) as components["schemas"]["UserHistory"];
    assert.deepEqual(items.find(({ action }) => action === "delegation_approved")?.after, expected);
    assert.ok(!logs.join("\n").includes(note));
  });

  it("BR-ADM-025: a current guardian decides as a guardian even when also an Administrator", async () => {
    await makeAdministrator("sanna");
    await guardianRequest("heidi", "eetu");
    await assertRefused("422 validation_failed", "sanna", "approve", other, {
      body: { check: "phone" },
    });
    await assertRefused("409 request_pending", "sanna", "revoke", other);
    await saved(await call("sanna", "approve", other));
    assert.equal((await stored(other))["verification_method"], "existing_guardian_invite");
    assert.equal((await audits())[0]?.["via"], "guardian");
  });

  it("BR-ID-034: a rejected request gives nothing and keeps what the requester typed", async () => {
    const before = await stored(ainoRequest);
    const state = await saved(await call("aino", "reject", ainoRequest));
    assert.deepEqual([state.status, state.endReason], ["rejected", "rejected"]);
    const row = await stored(ainoRequest);
    assert.equal(row["ended_by_account_id"], account("aino"));
    assert.deepEqual(row["ended_at"], new Date(TODAY));
    assert.equal(row["requested_first_name"], before["requested_first_name"]);
    assert.deepEqual([row["approved_at"], row["verification_method"]], [null, null]);
    assert.deepEqual(told, ["guardianRequestDecided: tiina"]);
    assert.equal((await audits())[0]?.["action"], "delegation_rejected");
    assert.deepEqual(await myPeople("tiina"), []);
  });

  it("BR-AUTH-012: the requester never decides, also as an Administrator or a guardian", async () => {
    await assertRefused("403 forbidden", "tiina", "approve", ainoRequest);
    await assertRefused("403 forbidden", "tiina", "reject", ainoRequest);
    await makeAdministrator("tiina");
    await assertRefused("403 forbidden", "tiina", "approve", ainoRequest);
    await assertRefused("403 forbidden", "tiina", "reject", ainoRequest);
  });

  it("AC-ADM-022: only the uninvolved Administrator can decide the two requests", async () => {
    await makeAdministrator("leena");
    const secondRequest = id(4692);
    await guardianRequest("kaisa", "emma");
    await guardianRequest("heidi", "emma", secondRequest);

    await assertRefused("403 forbidden", "kaisa", "approve", other);
    await assertRefused("403 forbidden", "kaisa", "approve", secondRequest);
    await assertRefused("403 forbidden", "kaisa", "reject", secondRequest);
    await assertRefused("403 forbidden", "kaisa", "revoke", secondRequest);

    assert.equal(
      (await saved(await call("leena", "approve", other, { body: { check: "phone" } }))).status,
      "active",
    );
    assert.equal((await saved(await call("leena", "reject", secondRequest))).status, "rejected");
  });

  it("BR-ID-033: an athlete decides from 13, by the exact date of birth", async () => {
    await born("aino", "2013-11-23");
    await assertRefused("403 forbidden", "aino", "approve", ainoRequest);
    await assertRefused("403 forbidden", "aino", "reject", ainoRequest);
    // Without a date of birth nobody gets as far as deciding (BR-ID-023).
    await born("aino", null);
    await assertRefused("409 date_of_birth_required", "aino", "approve", ainoRequest);
    await born("aino", "2013-11-22");
    await saved(await call("aino", "approve", ainoRequest));
  });

  it("BR-ID-040: the requester cancels, and nobody else can", async () => {
    await assertRefused("403 forbidden", "aino", "revoke", ainoRequest);
    await assertRefused("409 request_pending", "kaisa", "revoke", ainoRequest);
    const state = await saved(await call("tiina", "revoke", ainoRequest));
    assert.deepEqual([state.status, state.endReason], ["revoked", "stepped_down"]);
    const row = await stored(ainoRequest);
    assert.deepEqual([row["requested_first_name"], row["requested_last_name"]], [null, null]);
    assert.deepEqual(told, []);
    const [audit] = await audits();
    assert.deepEqual([audit?.["action"], audit?.["via"]], ["delegation_revoked", "self"]);
  });

  it("AC-ID-022: a guardian cannot remove another guardian", async () => {
    await guardian("ville", "eetu");
    await assertRefused("403 forbidden", "sanna", "revoke", other);

    const state = await saved(await call("kaisa", "revoke", other));
    assert.deepEqual([state.status, state.endReason], ["revoked", "revoked"]);
    assert.deepEqual(await audits(), [
      {
        actor: account("kaisa"),
        person: person("eetu"),
        via: "administrator",
        action: "delegation_revoked",
        type: "delegation",
        id: other,
        before: { status: "active" },
        after: { status: "revoked", endReason: "revoked" },
        method: null,
      },
    ]);
    assert.equal((await stored(other))["ended_by_account_id"], account("kaisa"));
    assert.deepEqual(told, ["guardianLinkChanged: sanna, ville"]);
  });

  it("BR-ID-039: the athlete under 18 can't remove a guardian; a guardian steps down", async () => {
    await assertRefused("403 forbidden", "iida", "revoke", iidaLink);
    const before = await send("sanna", "GET", `/persons/${person("iida")}`);
    assert.equal(before.status, 200);
    const state = await saved(await call("sanna", "revoke", iidaLink));
    assert.deepEqual([state.status, state.endReason], ["revoked", "stepped_down"]);
    assert.deepEqual(told, ["guardianLinkChanged: iida, sanna"]);
    assert.equal((await audits())[0]?.["via"], "self");
    // The next request is decided without the link.
    const next = await send("sanna", "GET", `/persons/${person("iida")}`);
    assert.equal(next.status, 404);
    assert.deepEqual(await myPeople("sanna"), [person("eetu")]);
  });

  it("AC-ADM-009: a 14-year-old Administrator can't remove her guardian, only others'", async () => {
    await makeAdministrator("iida");
    await assertRefused("403 forbidden", "iida", "revoke", iidaLink);
    assert.equal((await saved(await call("iida", "revoke", eetuLink))).endReason, "revoked");
  });

  it("BR-ADM-009: an Administrator decides on their own guardians only as their age allows", async () => {
    await makeAdministrator("aino");
    await born("aino", "2013-11-23");
    for (const operation of ["approve", "reject", "revoke"] as const)
      await assertRefused("403 forbidden", "aino", operation, ainoRequest);
    // From 13 as the athlete, not as an Administrator.
    await born("aino", "2013-11-22");
    await assertRefused("403 forbidden", "aino", "revoke", ainoRequest);
    await saved(await call("aino", "approve", ainoRequest));
    assert.equal((await stored(ainoRequest))["verification_method"], "athlete_approval");
    assert.equal((await audits())[0]?.["via"], "self");
  });

  it("BR-ID-039: an Administrator who is the guardian steps down", async () => {
    await makeAdministrator("sanna");
    assert.equal((await saved(await call("sanna", "revoke", eetuLink))).endReason, "stepped_down");
  });

  it("AC-ADM-027: a current guardian, former guardian and pending requester cannot remove another guardian", async () => {
    await makeAdministrator("sanna");
    await makeAdministrator("leena");
    await guardian("katja", "eetu");
    await guardianRequest("leena", "eetu", id(4692));

    await assertRefused("403 forbidden", "sanna", "revoke", other);
    await assertRefused("403 forbidden", "leena", "revoke", other);
    assert.equal((await saved(await call("sanna", "revoke", eetuLink))).endReason, "stepped_down");
    told = [];
    await assertRefused("403 forbidden", "sanna", "revoke", other);

    assert.equal((await saved(await call("kaisa", "revoke", other))).endReason, "revoked");
  });

  it("BR-ADM-025: an expired request does not put its requester in the family", async () => {
    await makeAdministrator("leena");
    await guardianRequest("leena", "eetu");
    await assertRefused("403 forbidden", "leena", "revoke", eetuLink);

    clock.set(new Date("2026-12-20T10:00:00Z"));
    // Exactly 30 days have passed, although no job has changed the request's stored status.
    assert.equal((await stored(other))["status"], "requested");
    assert.equal((await saved(await call("leena", "revoke", eetuLink))).endReason, "revoked");
  });

  it("authorization.md §10: a stranger can't tell a link from an unknown ID", async () => {
    await guardian("ville", "eetu", id(4692));
    await guardianRequest("tiina", "eetu");
    const answer = async (caller: Name, operation: Operation, target: string) => {
      const path = `/delegations/${target}/${operation}`;
      const response = await send(caller, "POST", path, { ifMatch: '"1"' });
      const { traceId, ...body } = (await response.json()) as Record<string, unknown>;
      assert.equal(typeof traceId, "string");
      const headers = Object.fromEntries(response.headers);
      delete headers["x-request-id"];
      return { status: response.status, headers, body };
    };
    for (const operation of ["approve", "reject", "revoke"] as const) {
      const unknown = await answer("mikko", operation, id(99_999));
      assert.equal(unknown.status, 404);
      for (const target of [ainoRequest, eetuLink, other, "not-an-id"])
        assert.deepEqual(await answer("mikko", operation, target), unknown, operation);
      // A requester reaches only their own request, and not the links of its child.
      assert.deepEqual(await answer("tiina", operation, eetuLink), unknown);
      assert.equal((await answer("kaisa", operation, id(99_999))).status, 404);
      await assertRefused("401 unauthenticated", null, operation, ainoRequest);
    }
  });

  it("BR-ID-035: an overdue request can't be decided, and ends as expired", async () => {
    clock.set(new Date("2026-12-18T09:59:59.999Z"));
    const requestedAt = (await stored(ainoRequest))["requested_at"] as Date;
    const expiry = new Date(requestedAt.getTime() + 30 * 24 * 3_600_000);
    const attempts: [Name, Operation, string][] = [
      ["aino", "approve", "409 request_expired"],
      ["aino", "reject", "409 request_expired"],
      ["kaisa", "approve", "409 request_expired"],
      ["tiina", "approve", "409 request_expired"],
      ["tiina", "revoke", "409 delegation_ended"],
    ];
    for (const [caller, operation, expected] of attempts) {
      await restoreTables(db.pool(), changed);
      await query("DELETE FROM audit_entries");
      told = [];
      clock.set(expiry);
      await assertRefused("412 version_mismatch", caller, operation, ainoRequest, {
        ifMatch: '"1"',
      });
      const label = `${caller} ${operation}`;
      assert.equal(await codeOf(await call(caller, operation, ainoRequest)), expected, label);
      const row = await stored(ainoRequest);
      assert.deepEqual([row["status"], row["end_reason"]], ["rejected", "request_expired"], label);
      assert.deepEqual([row["ended_by_account_id"], row["approved_at"]], [null, null]);
      assert.notEqual(row["requested_first_name"], null);
      assert.deepEqual(told, ["guardianRequestDecided: tiina"]);
      assert.deepEqual(
        (await audits()).map((audit) => [audit["action"], audit["actor"], audit["after"]]),
        [
          [
            "delegation_request_expired",
            null,
            { status: "rejected", endReason: "request_expired" },
          ],
        ],
      );
      // Asked again after it ended: the same answer, and nothing more is saved or told.
      told = [];
      await assertRefused(expected, caller, operation, ainoRequest);
    }
    await restoreTables(db.pool(), changed);
    clock.set(new Date(expiry.getTime() - 1));
    await saved(await call("aino", "approve", ainoRequest));
  });

  it("delegations.md §10: a request ends when its child turns 18", async () => {
    await guardian("ville", "aino");
    await born("aino", "2008-11-22");
    clock.set(new Date("2026-11-21T23:59:59+02:00"));
    await assertRefused("403 forbidden", "tiina", "approve", ainoRequest);

    clock.set(new Date("2026-11-22T00:00:00+02:00"));
    // The former guardian has nothing to do with an adult any more.
    await assertRefused("404 not_found", "ville", "approve", ainoRequest);
    assert.equal(await codeOf(await call("aino", "approve", ainoRequest)), "409 request_expired");
    const row = await stored(ainoRequest);
    assert.deepEqual([row["status"], row["end_reason"]], ["rejected", "turned_18"]);
    // The nightly job ends the link, with the notices of the birthday.
    told = [];
    await assertRefused("409 delegation_ended", "ville", "revoke", other);
    await assertRefused("409 delegation_ended", "kaisa", "revoke", other);
    await assertRefused("409 request_not_pending", "kaisa", "approve", other);
  });

  it("answers the state of what has been decided or has ended", async () => {
    await saved(await call("aino", "reject", ainoRequest));
    told = [];
    await assertRefused("409 request_not_pending", "aino", "approve", ainoRequest);
    await assertRefused("409 delegation_ended", "tiina", "revoke", ainoRequest);
    await assertRefused("409 request_not_pending", "sanna", "approve", eetuLink);
    await saved(await call("sanna", "revoke", eetuLink));
    told = [];
    await assertRefused("409 delegation_ended", "sanna", "revoke", eetuLink);
  });

  it("Q135: a coach link can't be ended yet", async () => {
    await insertDelegation(db.pool(), other, person("mikko"), person("iida"), { type: "coach" });
    for (const caller of ["mikko", "sanna", "iida", "kaisa"] as const)
      await assertRefused("403 forbidden", caller, "revoke", other);
  });

  it("BR-API-004: needs the current version", async () => {
    await assertRefused("400 if_match_required", "aino", "approve", ainoRequest, { ifMatch: null });
    const response = await call("aino", "approve", ainoRequest, { ifMatch: '"1"' });
    const updatedAt = (await stored(ainoRequest))["updated_at"] as Date;
    assert.equal(response.headers.get("etag"), `"${String(updatedAt.getTime())}"`);
    assert.equal(await codeOf(response), "412 version_mismatch");
  });

  it("saves nothing when the notice can't be raised, and once when the attempt is repeated", async () => {
    const notify: Notifications = { notify: () => Promise.reject(new Error("no")) };
    await assertRefused("500 internal_error", "aino", "approve", ainoRequest, { notify });
    const runner = createTransactionRunner(db.pool(), { forcedConflicts: ["delegation.approve"] });
    await saved(await call("aino", "approve", ainoRequest, { runner }));
    assert.equal((await audits()).length, 1);
  });

  describe("at the same moment, on separate connections", () => {
    const pairs: [string, [Name, Operation], [Name, Operation]][] = [
      ["approve and reject", ["aino", "approve"], ["kaisa", "reject"]],
      ["two approvals", ["aino", "approve"], ["kaisa", "approve"]],
      ["approve and cancel", ["aino", "approve"], ["tiina", "revoke"]],
    ];
    for (const [name, first, second] of pairs)
      it(`${name}: one is saved`, async () => {
        const runner = race();
        const responses = await Promise.all(
          [first, second].map(([caller, operation]) =>
            call(caller, operation, ainoRequest, {
              runner,
              ...(caller === "kaisa" && operation === "approve"
                ? { body: { check: "phone" } }
                : {}),
            }),
          ),
        );
        assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 412]);
        const winner = responses.find(({ status }) => status === 200);
        assert.ok(winner);
        const state = await saved(winner);
        const row = await stored(ainoRequest);
        assert.deepEqual([row["status"], row["end_reason"]], [state.status, state.endReason]);
        assert.equal((await audits()).length, 1);
      });

    for (const operation of ["approve", "reject"] as const)
      it(`hard rule 4: the approver's own link ends first: no ${operation}`, async () => {
        await guardianRequest("tiina", "eetu");
        const runner = meanwhile(async () => {
          await saved(await call("kaisa", "revoke", eetuLink));
        });
        const response = await call("sanna", operation, other, { runner });
        assert.equal(await codeOf(response), "404 not_found");
        assert.equal((await stored(other))["status"], "requested");
        assert.deepEqual(
          (await audits()).map(({ id: entity }) => entity),
          [eetuLink],
        );
      });

    it("the approver's link and the decision: both saved, or only the end of the link", async () => {
      await guardianRequest("tiina", "eetu");
      const runner = race();
      const [approval, end] = await Promise.all([
        call("sanna", "approve", other, { runner }),
        call("kaisa", "revoke", eetuLink, { runner }),
      ]);
      assert.equal(end.status, 200);
      assert.equal((await stored(eetuLink))["status"], "revoked");
      const approved = (await stored(other))["status"] === "active";
      assert.equal(approval.status, approved ? 200 : 404);
      const order = (await audits()).map(({ id: entity }) => entity);
      assert.equal(order.length, approved ? 2 : 1);
    });

    it("hard rule 4: what changed after the router's check counts", async () => {
      const after = (change: () => Promise<unknown>): TransactionRunner => ({
        write: async (name, decide) => {
          await change();
          return transactions.write(name, decide);
        },
      });
      const lostRole = after(() => query("DELETE FROM federation_roles"));
      const refused = await call("kaisa", "approve", ainoRequest, { runner: lostRole });
      assert.equal(await codeOf(refused), "404 not_found");
      const younger = after(() => born("aino", "2014-05-21"));
      const response = await call("aino", "approve", ainoRequest, { runner: younger });
      assert.equal(await codeOf(response), "403 forbidden");
      assert.deepEqual(await audits(), []);
    });
  });
});
