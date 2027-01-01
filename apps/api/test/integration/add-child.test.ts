// addChild (features/delegations.md BR-ID-031 to BR-ID-036, BR-ID-049 to BR-ID-051), with the
// people of specs/sample-data.md.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type TransactionRunner,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import type { components } from "../../../../packages/api-client/src/schema.ts";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { recipientId } from "../../src/notifications/message.ts";
import { createNotifications } from "../../src/notifications/service.ts";
import { routes } from "../../src/routes/index.ts";
import { insertDelegation } from "../delegation-rows.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const TODAY = "2026-11-22T10:00:00+02:00";
const clock = testClock(new Date(TODAY));

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const people = {
  sanna: 4000,
  eetu: 4001,
  iida: 4002,
  mikko: 4003,
  aino: 4004,
  kaisa: 4008,
  ville: 4011,
  tiina: 4013,
  ella: 4028,
  joel: 4032,
} as const;
type Name = keyof typeof people;
const person = (name: Name) => id(people[name]);
const account = (name: Name) => id(people[name] + 100);
const nameOf = new Map((Object.keys(people) as Name[]).map((name) => [account(name), name]));

const [tampere, jukara, nokia] = [id(1122), id(1134), id(1084)];
const ainoRequest = id(4602);
const otherElla = id(4691);
const changed = [
  "persons",
  "clubs",
  "club_memberships",
  "delegations",
  "federation_roles",
  "competition_creation_results",
  "person_match_locks",
];
/** What "nothing is created" is checked from. */
const records = ["persons", "club_memberships", "delegations", "competition_creation_results"];

// No Person matches her: she is in no table of the sample data under this date of birth.
const newChild = {
  firstName: "Eetu",
  lastName: "Lehtinen",
  dateOfBirth: "2018-03-14",
  gender: "man",
};
const eetu = { ...newChild, dateOfBirth: "2017-03-14" };
const iida = {
  firstName: "Iida",
  lastName: "Lehtinen",
  dateOfBirth: "2012-08-02",
  gender: "woman",
};
const aino = {
  firstName: "Aino",
  lastName: "Koskinen",
  dateOfBirth: "2011-05-21",
  gender: "woman",
};
const ella = {
  firstName: "Ella",
  lastName: "Koivisto",
  dateOfBirth: "2009-07-03",
  gender: "woman",
};

type Schemas = components["schemas"];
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
const contents = async () => {
  const tables = [];
  for (const table of records) tables.push(await query(`SELECT * FROM ${table} ORDER BY id`));
  return tables;
};
const audits = () =>
  query(
    `SELECT actor_account_id AS actor, on_behalf_of_person_id AS person, via, action,
            entity_type AS type, entity_id AS id, before::json AS before, after::json AS after,
            verification_method AS method
       FROM audit_entries ORDER BY occurred_at, entity_id`,
  );
const guardianRows = (child: string) =>
  query(
    `SELECT *, valid_until::text AS valid_until FROM delegations
      WHERE subject_person_id = $1 AND type = 'guardian' ORDER BY requested_at, id`,
    [child],
  );

interface Options {
  key?: string | null;
  runner?: TransactionRunner;
}

async function send(
  caller: Name | null,
  method: string,
  path: string,
  body?: unknown,
  { key = null, runner = transactions }: Options = {},
) {
  // Signing in moves nothing, but the clock moves between tests, further than a session lasts.
  const now = clock.now();
  const session = caller && (await identity.signInAccount(account(caller)));
  clock.set(now);
  const app = createApp({
    routes,
    services: { clock, db: db.pool(), identity, transactions: runner, notifications },
    logSink: (line) => logs.push(line),
  });
  return app.request(`/api/v1${path}`, {
    method,
    headers: {
      ...(session ? { authorization: `Bearer ${session.accessToken}` } : {}),
      ...(key === null ? {} : { "idempotency-key": key }),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
const add = (caller: Name | null, body: unknown, options: Options = {}) =>
  send(caller, "POST", "/me/people", body, { key: randomUUID(), ...options });

async function created(response: Response) {
  assert.equal(response.status, 201);
  const result = (await response.json()) as Schemas["ChildCreated"];
  assert.equal(result.outcome, "created");
  return result.person;
}
async function requested(response: Response) {
  assert.equal(response.status, 201);
  const result = (await response.json()) as Schemas["GuardianRequested"];
  assert.equal(result.outcome, "requested");
  return result.request;
}
async function codeOf(response: Response) {
  const { code } = (await response.json()) as { code: string };
  return `${String(response.status)} ${code}`;
}
/** Refused, and nothing is changed, audited or told. Returns the problem. */
async function refused(expected: string, caller: Name | null, body: unknown, options?: Options) {
  const earlier = [await contents(), await audits(), [...told]];
  const response = await add(caller, body, options);
  const problem = (await response.json()) as Schemas["Problem"];
  assert.equal(`${String(response.status)} ${problem.code}`, expected);
  assert.deepEqual([await contents(), await audits(), told], earlier);
  return problem;
}
const myPeople = async (name: Name) =>
  (await (await send(name, "GET", "/me/people")).json()) as Schemas["MyPeople"];

/** A second "Ella Koivisto, 3.7.2009", a member of Nokian Judo (AC-ID-031). */
async function secondElla() {
  await query(
    `INSERT INTO persons (id, first_name, last_name, date_of_birth, gender)
     VALUES ($1, 'Ella', 'Koivisto', '2009-07-03', 'woman')`,
    [otherElla],
  );
  await query(
    `INSERT INTO club_memberships (id, person_id, club_id, representative, status)
     VALUES ($1, $2, $3, false, 'confirmed')`,
    [id(4692), otherElla, nokia],
  );
}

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

describe("adding a child (S5-A4)", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    // Tiina has no date of birth in the seed, and can't use the service before entering one.
    await query("UPDATE persons SET date_of_birth = '1985-03-01' WHERE id = $1", [person("tiina")]);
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
    assert.ok(logs.length);
    // Without each line's own time, which is a date too: on 14 March it would match.
    const logged = logs.join("\n").replace(/"time":"[^"]*",/g, "");
    assert.doesNotMatch(logged, /@|Lehtinen|Koskinen|Koivisto|Eetu|Aino|\d{4}-03-14/i);
  });

  it("AC-ID-017: a guardian adds a new child", async () => {
    const response = await add("sanna", {
      ...newChild,
      firstName: "  Eetu ",
      lastName: "Lehtinen",
    });
    assert.equal(response.headers.get("location"), null);
    assert.equal(response.headers.get("etag"), null);
    const added = await created(response);
    assert.deepEqual(
      [added.person.firstName, added.person.lastName, added.person.dateOfBirth],
      ["Eetu", "Lehtinen", "2018-03-14"],
    );
    assert.deepEqual(added.person.clubs, []);
    assert.deepEqual(added.actions, ["step_down", "invite_to_own_login"]);
    // The same card as in My people, on the next request.
    const list = (await myPeople("sanna")).people;
    assert.deepEqual(
      list.find((row) => row.person.id === added.person.id),
      added,
    );

    const [row, ...more] = await guardianRows(added.person.id);
    assert.deepEqual(more, []);
    assert.equal(row?.["status"], "active");
    assert.equal(row["delegate_person_id"], person("sanna"));
    assert.equal(row["requested_by_account_id"], account("sanna"));
    assert.equal(row["verification_method"], "created_person");
    assert.deepEqual(row["approved_at"], new Date(TODAY));
    assert.equal(row["valid_until"], "2036-03-14");
    assert.deepEqual([row["requested_first_name"], row["requested_last_name"]], [null, null]);
    const [child] = await query("SELECT gender, created_via FROM persons WHERE id = $1", [
      added.person.id,
    ]);
    assert.deepEqual(child, { gender: "man", created_via: "guardian" });
    assert.deepEqual(await audits(), [
      {
        actor: account("sanna"),
        person: added.person.id,
        via: "guardian",
        action: "delegation_created",
        type: "delegation",
        id: added.delegationId,
        before: null,
        after: { status: "active" },
        method: "created_person",
      },
    ]);
    assert.deepEqual(told, ["guardianLinkChanged: sanna"]);
  });

  it("AC-ID-018: adding an existing child creates a request that gives nothing", async () => {
    await query("DELETE FROM delegations WHERE id = $1", [ainoRequest]);
    const typed = { ...aino, firstName: "AINO", lastName: " koskinen", gender: "unspecified" };
    const request = await requested(await add("tiina", typed));
    const own = await myPeople("tiina");
    assert.deepEqual(own.people, []);
    assert.deepEqual(own.requests, [request]);
    assert.deepEqual(request, {
      id: request.id,
      version: request.version,
      firstName: "AINO",
      lastName: "koskinen",
      state: "pending",
      requestedAt: "2026-11-22T08:00:00.000Z",
      expiresAt: "2026-12-22T08:00:00.000Z",
      endedAt: null,
      canCancel: true,
    });

    const rows = await guardianRows(person("aino"));
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.["id"], request.id);
    assert.equal(rows[0]["status"], "requested");
    assert.deepEqual([rows[0]["approved_at"], rows[0]["verification_method"]], [null, null]);
    assert.deepEqual(
      (await audits()).map(({ action, via, person: on, id: entity, after: state }) => [
        action,
        via,
        on,
        entity,
        state,
      ]),
      [["delegation_created", "self", null, request.id, { status: "requested" }]],
    );
    assert.deepEqual(told, ["guardianRequested: aino"]);

    // Aino's profile, who acts for her, and an entry of hers.
    const paths = [`/persons/${person("aino")}`, `/persons/${person("aino")}/delegations`];
    const entries = await query(
      "SELECT entry_id AS id FROM entry_participants WHERE person_id = $1 LIMIT 1",
      [person("aino")],
    );
    paths.push(...entries.map((entry) => `/entries/${String(entry["id"])}`));
    for (const path of paths)
      assert.equal(await codeOf(await send("tiina", "GET", path)), "404 not_found", path);
    const mine = (await (await send("tiina", "GET", "/me/entries")).json()) as { items: unknown[] };
    assert.deepEqual(mine.items, []);
  });

  it("BR-ID-031: the request looks the same whatever the matched person has", async () => {
    /** Status, headers and body, without what belongs to the request itself and what was typed. */
    const answer = async (response: Response) => {
      const text = await response.text();
      const { request } = JSON.parse(text) as Schemas["GuardianRequested"];
      const headers = [...response.headers].filter(([name]) => name !== "x-request-id");
      return {
        status: response.status,
        headers,
        body: text
          .replace(request.id, "ID")
          .replace(JSON.stringify(request.version), "VERSION")
          .replace(request.firstName, "FIRST")
          .replace(request.lastName, "LAST"),
      };
    };
    const reset = () => restoreTables(db.pool(), changed);

    const guarded = await answer(await add("ville", eetu));
    // The same key and body, and then another key.
    const key = randomUUID();
    await reset();
    const first = await add("ville", eetu, { key });
    assert.deepEqual(await answer(first), guarded);
    assert.deepEqual(await answer(await add("ville", eetu, { key })), guarded);
    assert.deepEqual(await answer(await add("ville", eetu)), guarded);

    await reset();
    assert.deepEqual(
      await answer(await add("ville", { ...eetu, clubId: jukara })),
      guarded,
      "club",
    );
    await reset();
    assert.deepEqual(await answer(await add("ville", iida)), guarded, "own account and guardian");
    await reset();
    await query("DELETE FROM delegations");
    assert.deepEqual(await answer(await add("ville", eetu)), guarded, "no guardian");
    await reset();
    await query("DELETE FROM delegations");
    await query("DELETE FROM club_memberships");
    await query("DELETE FROM federation_roles");
    assert.deepEqual(await answer(await add("ville", eetu)), guarded, "nobody to approve");
  });

  it("BR-ID-031: a second request by the same person returns the first, as first typed", async () => {
    const first = await requested(await add("ville", eetu));
    const before = [await audits(), [...told]];
    clock.set(new Date("2026-11-23T10:00:00+02:00"));
    const second = await requested(await add("ville", { ...eetu, firstName: "EETU" }));
    assert.deepEqual(second, first);
    assert.equal((await guardianRows(person("eetu"))).length, 2);
    assert.deepEqual([await audits(), told], before);
  });

  it("BR-ID-035: an overdue request that no job has ended gives way to a new one", async () => {
    const first = await requested(await add("ville", eetu));
    clock.set(new Date("2026-12-22T09:59:59+02:00"));
    assert.equal((await requested(await add("ville", eetu))).id, first.id);
    [told] = [[]];
    clock.set(new Date("2026-12-22T10:00:00+02:00"));
    const second = await requested(await add("ville", eetu));
    assert.notEqual(second.id, first.id);
    assert.equal(second.requestedAt, "2026-12-22T08:00:00.000Z");
    const rows = (await guardianRows(person("eetu"))).filter(
      (row) => row["delegate_person_id"] === person("ville"),
    );
    assert.deepEqual(
      rows.map((row) => [row["id"], row["status"], row["end_reason"]]),
      [
        [first.id, "rejected", "request_expired"],
        [second.id, "requested", null],
      ],
    );
    assert.deepEqual(told, ["guardianRequestDecided: ville", "guardianRequested: sanna"]);
  });

  it("a rejected or cancelled request doesn't stop a new one", async () => {
    const first = await requested(await add("ville", eetu));
    const response = await createApp({
      routes,
      services: { clock, db: db.pool(), identity, transactions, notifications },
      logSink: (line) => logs.push(line),
    }).request(`/api/v1/delegations/${first.id}/revoke`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${(await identity.signInAccount(account("ville"))).accessToken}`,
        "if-match": first.version,
      },
    });
    assert.equal(response.status, 200);
    assert.notEqual((await requested(await add("ville", eetu))).id, first.id);
  });

  it("already_guardian: only to somebody who already has that link", async () => {
    const problem = await refused("409 already_guardian", "sanna", eetu);
    assert.deepEqual(Object.keys(problem).sort(), ["code", "status", "title", "traceId", "type"]);
    // An ended link and another type of link are not that link.
    await query(
      `UPDATE delegations SET status = 'revoked', ended_at = $1, end_reason = 'stepped_down'
        WHERE subject_person_id = $2`,
      [new Date(TODAY), person("eetu")],
    );
    await insertDelegation(db.pool(), id(4693), person("mikko"), person("eetu"), { type: "coach" });
    await requested(await add("sanna", eetu));
    await requested(await add("mikko", eetu));
  });

  it("AC-ID-031: several matching children", async () => {
    await secondElla();
    const problem = await refused("409 match_unclear", "sanna", ella);
    assert.deepEqual(Object.keys(problem).sort(), ["code", "status", "title", "traceId", "type"]);
    // A club that fits none never means "no match".
    await refused("409 match_unclear", "sanna", { ...ella, clubId: jukara });

    await requested(await add("sanna", { ...ella, clubId: tampere }));
    assert.equal((await guardianRows(person("ella"))).length, 1);
    assert.deepEqual(await guardianRows(otherElla), []);

    // Both in the club, or the membership in it has ended.
    await query("UPDATE club_memberships SET club_id = $1 WHERE person_id = $2", [
      tampere,
      otherElla,
    ]);
    await refused("409 match_unclear", "ville", { ...ella, clubId: tampere });
    await query("UPDATE club_memberships SET status = 'ended' WHERE person_id = $1", [
      person("ella"),
    ]);
    await requested(await add("ville", { ...ella, clubId: tampere }));
    assert.equal((await guardianRows(otherElla)).length, 1);
  });

  it("AC-ID-032: only an adult adds, and only a minor", async () => {
    // Checked before any matching: a match and no match get the same answer.
    const born = (dateOfBirth: string) => ({ ...newChild, dateOfBirth });
    await refused("422 child_not_minor", "sanna", born("2008-11-22"));
    await query("UPDATE persons SET date_of_birth = '2008-11-22' WHERE id = $1", [person("ella")]);
    const adult = { ...ella, dateOfBirth: "2008-11-22" };
    await refused("422 child_not_minor", "sanna", adult);
    // Two adults who match: not match_unclear, which would tell that they are in Judokisa.
    await secondElla();
    await query("UPDATE persons SET date_of_birth = '2008-11-22' WHERE id = $1", [otherElla]);
    await refused("422 child_not_minor", "sanna", adult);
    for (const body of [newChild, iida, eetu, { nonsense: true }])
      await refused("422 delegate_too_young", "iida", body);
    await created(await add("sanna", born("2008-11-23")));

    // The day changes at midnight in Finland.
    clock.set(new Date("2026-11-22T21:59:59Z"));
    await created(await add("sanna", { ...born("2008-11-23"), firstName: "Oona" }));
    clock.set(new Date("2026-11-22T22:00:00Z"));
    await refused("422 child_not_minor", "sanna", { ...born("2008-11-23"), firstName: "Aatu" });
  });

  it("BR-ID-036: the caller is 18 from their birthday, also inside the transaction", async () => {
    const born = (date: string) =>
      query("UPDATE persons SET date_of_birth = $1 WHERE id = $2", [date, person("ville")]);
    await born("2008-11-23");
    await refused("422 delegate_too_young", "ville", newChild);
    await born("2008-11-22");
    const runner: TransactionRunner = {
      write: async (name, change) => {
        await born("2008-11-23");
        return transactions.write(name, change);
      },
    };
    assert.equal(await codeOf(await add("ville", newChild, { runner })), "422 delegate_too_young");
    await born("2008-11-22");
    await created(await add("ville", newChild));
  });

  it("AC-ID-033: the club when adding a child", async () => {
    const added = await created(await add("sanna", { ...newChild, clubId: jukara }));
    assert.deepEqual(added.person.clubs, [
      { id: jukara, name: "Vantaan Jukara", status: "requested" },
    ]);
    const memberships = (child: string) =>
      query(
        `SELECT club_id AS club, representative, status, requested_by_account_id AS "by",
                started_by_side AS side, created_at AS at
           FROM club_memberships WHERE person_id = $1`,
        [child],
      );
    assert.deepEqual(await memberships(added.person.id), [
      {
        club: jukara,
        representative: false,
        status: "requested",
        by: account("sanna"),
        side: "person",
        at: new Date(TODAY),
      },
    ]);

    const before = await memberships(person("aino"));
    await requested(await add("sanna", { ...aino, clubId: jukara }));
    assert.deepEqual(await memberships(person("aino")), before);
  });

  it("BR-ID-051: only an approved club, checked before the child's age", async () => {
    const issues = [{ pointer: "/clubId", code: "club_not_approved" }];
    const unknown = await refused("422 validation_failed", "sanna", {
      ...newChild,
      clubId: randomUUID(),
    });
    assert.deepEqual(unknown.errors, issues);
    await query("UPDATE clubs SET status = 'pending' WHERE id = $1", [jukara]);
    const adult = { ...newChild, dateOfBirth: "1990-01-01", clubId: jukara };
    // A match doesn't change the answer.
    for (const body of [adult, { ...eetu, clubId: jukara }])
      assert.deepEqual((await refused("422 validation_failed", "sanna", body)).errors, issues);
  });

  it("refuses a body that is not valid, by field and code only", async () => {
    const cases: [unknown, string, [string, string][]][] = [
      [
        {},
        "validation_failed",
        [
          ["/firstName", "required"],
          ["/lastName", "required"],
          ["/dateOfBirth", "required"],
          ["/gender", "required"],
        ],
      ],
      [[], "validation_failed", [["", "required"]]],
      [{ ...newChild, email: "koti@example.com" }, "unknown_field", [["/email", "unknown_field"]]],
      [{ ...newChild, firstName: " " }, "validation_failed", [["/firstName", "required"]]],
      [
        { ...newChild, lastName: "a".repeat(101) },
        "validation_failed",
        [["/lastName", "too_long"]],
      ],
      [{ ...newChild, lastName: "a\0" }, "validation_failed", [["/lastName", "invalid_value"]]],
      [
        { ...newChild, dateOfBirth: "2018-02-30" },
        "validation_failed",
        [["/dateOfBirth", "invalid_date"]],
      ],
      [
        { ...newChild, dateOfBirth: "2026-11-23" },
        "validation_failed",
        [["/dateOfBirth", "out_of_range"]],
      ],
      [{ ...newChild, gender: "boy" }, "validation_failed", [["/gender", "invalid_value"]]],
      [{ ...newChild, clubId: "jukara" }, "validation_failed", [["/clubId", "invalid_value"]]],
    ];
    for (const [body, code, issues] of cases) {
      const problem = await refused(`422 ${code}`, "sanna", body);
      assert.deepEqual(
        problem.errors?.map((issue) => [issue.pointer, issue.code]),
        issues,
      );
    }
    await refused("400 malformed_request", "sanna", newChild, { key: null });
    await refused("400 malformed_request", "sanna", newChild, { key: "1" });
    await refused("401 unauthenticated", null, newChild);
  });

  describe("BR-API-005: Idempotency-Key", () => {
    it("a retry gives the same answer and changes nothing", async () => {
      for (const body of [{ ...newChild, clubId: jukara }, aino]) {
        const key = randomUUID();
        const first = await (await add("sanna", body, { key })).json();
        const before = [await contents(), await audits(), [...told]];
        const reordered = Object.fromEntries(Object.entries(body).reverse());
        const again = await add("sanna", reordered, { key });
        assert.equal(again.status, 201);
        assert.deepEqual(await again.json(), first);
        assert.deepEqual([await contents(), await audits(), told], before);
      }
    });

    it("stores a hash and IDs, and nothing of the child", async () => {
      await created(await add("sanna", newChild));
      await requested(await add("sanna", aino));
      const rows = await query(
        "SELECT request_body, response_body FROM competition_creation_results",
      );
      assert.equal(rows.length, 2);
      for (const row of rows) {
        assert.match(String(row["request_body"]), /^[0-9a-f]{64}$/);
        const saved = JSON.parse(String(row["response_body"])) as object;
        assert.deepEqual(Object.keys(saved).sort(), ["delegationId", "outcome"]);
      }
    });

    it("the same key with another body is refused, and another caller's key is their own", async () => {
      const key = randomUUID();
      await created(await add("sanna", newChild, { key }));
      await refused("409 idempotency_key_reused", "sanna", aino, { key });
      await requested(await add("ville", newChild, { key }));
    });

    it("a failed request is not remembered", async () => {
      const key = randomUUID();
      await refused("409 already_guardian", "sanna", eetu, { key });
      await created(await add("sanna", newChild, { key }));
    });

    it("after 24 hours the key is free: the child is matched, not created again", async () => {
      const key = randomUUID();
      await created(await add("sanna", newChild, { key }));
      clock.set(new Date("2026-11-23T10:00:00+02:00"));
      await refused("409 already_guardian", "sanna", newChild, { key });
    });

    it("a repeat after the link or the request has ended, or been approved", async () => {
      const end = (delegationId: string) =>
        query(
          `UPDATE delegations SET status = 'revoked', ended_at = $1, end_reason = 'stepped_down',
                  requested_first_name = NULL, requested_last_name = NULL WHERE id = $2`,
          [new Date(TODAY), delegationId],
        );
      const [childKey, requestKey] = [randomUUID(), randomUUID()];
      const added = await created(await add("sanna", newChild, { key: childKey }));
      const request = await requested(await add("sanna", aino, { key: requestKey }));
      await query(
        `UPDATE delegations SET status = 'active', verification_method = 'athlete_approval',
                approved_at = $1, requested_first_name = NULL, requested_last_name = NULL
          WHERE id = $2`,
        [new Date(TODAY), request.id],
      );
      await refused("409 already_guardian", "sanna", aino, { key: requestKey });
      await end(added.delegationId);
      await end(request.id);
      await refused("409 delegation_ended", "sanna", newChild, { key: childKey });
      await refused("409 delegation_ended", "sanna", aino, { key: requestKey });
    });

    it("BR-DEV-008: a conflict runs the change again, and saves it once", async () => {
      const runner = createTransactionRunner(db.pool(), {
        forcedConflicts: ["delegation.request"],
      });
      const added = await created(await add("sanna", newChild, { runner }));
      assert.equal((await guardianRows(added.person.id)).length, 1);
      assert.equal((await audits()).length, 1);
    });
  });

  describe("at the same moment, on separate connections", () => {
    const children = () =>
      query("SELECT id FROM persons WHERE date_of_birth = $1", [newChild.dateOfBirth]);

    it("two requests with the same key make one child", async () => {
      const [key, runner] = [randomUUID(), race()];
      const both = await Promise.all([1, 2].map(() => add("sanna", newChild, { key, runner })));
      const [first, second] = await Promise.all(both.map(created));
      assert.deepEqual(first, second);
      assert.equal((await children()).length, 1);
      assert.equal((await audits()).length, 1);
    });

    it("the same key with two different children: one is saved", async () => {
      const [key, runner] = [randomUUID(), race()];
      const both = await Promise.all(
        [newChild, { ...newChild, dateOfBirth: "2018-03-15" }].map((body) =>
          add("sanna", body, { key, runner }),
        ),
      );
      assert.deepEqual(both.map(({ status }) => status).sort(), [201, 409]);
      assert.equal((await audits()).length, 1);
    });

    it("two guardians adding the same new child: one creates, the other asks", async () => {
      const runner = race();
      const both = await Promise.all(
        (["sanna", "ville"] as const).map((name) => add(name, newChild, { runner })),
      );
      const outcomes = await Promise.all(
        both.map(async (response) => ((await response.json()) as { outcome: string }).outcome),
      );
      assert.deepEqual(outcomes.sort(), ["created", "requested"]);
      const [child, ...more] = await children();
      assert.deepEqual(more, []);
      assert.equal((await guardianRows(String(child?.["id"]))).length, 2);
    });

    it("two requests of one person with different keys make one guardian request", async () => {
      const runner = race();
      const both = await Promise.all([1, 2].map(() => add("ville", eetu, { runner })));
      const [first, second] = await Promise.all(both.map(requested));
      assert.deepEqual(first, second);
      assert.equal((await audits()).length, 1);
    });
  });
});
