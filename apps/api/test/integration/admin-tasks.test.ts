// Administrator task counts and guardian requests, using specs/sample-data.md and the agreed ACs.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import type { components } from "../../../../packages/api-client/src/schema.ts";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { recipientId } from "../../src/notifications/message.ts";
import { routes } from "../../src/routes/index.ts";
import { insertDelegation } from "../delegation-rows.ts";
import { noticesAfter } from "../notices.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const today = new Date("2026-11-22T10:00:00+02:00");
const clock = testClock(today);
const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const people = {
  sanna: 4000,
  aino: 4004,
  leena: 4006,
  petri: 4007,
  kaisa: 4008,
  antti: 4009,
  heidi: 4010,
  ville: 4011,
  tiina: 4013,
  juha: 4014,
  veeti: 4018,
  aatu: 4022,
  emma: 4026,
  sofia: 4027,
  topias: 4029,
  joel: 4032,
} as const;
type Person = keyof typeof people;
const person = (name: Person) => id(people[name]);
const account = (name: Person) => id(people[name] + 100);
const [ainoRequest, veetiRequest, sofiaRequest] = [id(4602), id(4607), id(4608)];
const changed = ["persons", "accounts", "delegations", "federation_roles"];
const tasksPath = "/admin/tasks";
const listPath = "/admin/guardian-requests";
type Tasks = components["schemas"]["AdminTasks"];
type Page = components["schemas"]["AdminGuardianRequestList"];

let identity: LocalIdentity;
let app: ReturnType<typeof createApp>;

const query = <Row extends Record<string, unknown> = Record<string, unknown>>(
  sql: string,
  values: unknown[] = [],
) => db.pool().query<Row>(sql, values);
const setAccountStatus = (name: Person, status: "deactivated" | "active") =>
  query("UPDATE accounts SET status = $2 WHERE id = $1", [account(name), status]);
const giveLogin = (name: Person) =>
  query(
    "INSERT INTO accounts (id, person_id, local_subject, status) VALUES ($1, $2, $1, 'active')",
    [account(name), person(name)],
  );
const makeAdmin = (name: Person) =>
  query("INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'administrator')", [
    id(5000 + people[name]),
    account(name),
  ]);
const request = (delegate: Person, subject: Person, requestId: string) =>
  insertDelegation(db.pool(), requestId, person(delegate), person(subject), {
    status: "requested",
  });

async function send(
  as: Person | null,
  path: string,
  action?: { version: string; body?: { check: "phone" } },
) {
  const token = as === null ? null : (await identity.signInAccount(account(as))).accessToken;
  return app.request(`/api/v1${path}`, {
    method: action ? "POST" : "GET",
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(action ? { "if-match": action.version } : {}),
      ...(action?.body ? { "content-type": "application/json" } : {}),
    },
    ...(action?.body ? { body: JSON.stringify(action.body) } : {}),
  });
}

async function list(as: Person = "kaisa", cursor?: string, group?: "family"): Promise<Page> {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  if (group) params.set("group", group);
  const path = params.size > 0 ? `${listPath}?${params.toString()}` : listPath;
  const response = await send(as, path);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return (await response.json()) as Page;
}

async function assertCount(count: number, as: Person = "kaisa") {
  const response = await send(as, tasksPath);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.deepEqual((await response.json()) as Tasks, {
    items: count ? [{ kind: "guardian_request", count }] : [],
  });
}

const listedIds = async (as: Person = "kaisa") => (await list(as)).items.map(({ id }) => id);
async function viewed() {
  const { rows } = await query<{ id: string }>(
    "SELECT entity_id AS id FROM audit_entries WHERE action = 'person_viewed' ORDER BY entity_id",
  );
  return rows.map(({ id }) => id);
}

describe("Administrator waiting work", () => {
  before(async () => {
    const transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    app = createApp({
      routes,
      services: { ...testIntegrations(clock), clock, identity, db: db.pool(), transactions },
    });
    await snapshotTables(db.pool(), changed);
  });

  beforeEach(async () => {
    clock.set(today);
    await restoreTables(db.pool(), changed);
    await query("DELETE FROM audit_entries");
  });

  it("AC-ADM-019: each Administrator's count follows completed decisions", async () => {
    await makeAdmin("leena");
    await assertCount(2);
    await assertCount(2, "leena");
    const { items } = await list();
    const [first, second] = items;
    assert.ok(first && second);
    assert.equal((await send("kaisa", `/delegations/${first.id}/reject`, first)).status, 200);
    await assertCount(1, "leena");
    assert.equal(
      (
        await send("kaisa", `/delegations/${second.id}/approve`, {
          version: second.version,
          body: { check: "phone" },
        })
      ).status,
      200,
    );
    await assertCount(0);
    await assertCount(0, "leena");
  });

  it("AC-ADM-020: reading either API requires the Administrator role", async () => {
    for (const as of ["ville", "antti", "sanna"] as const) {
      for (const path of [tasksPath, listPath]) assert.equal((await send(as, path)).status, 403);
    }
    for (const path of [tasksPath, listPath]) assert.equal((await send(null, path)).status, 401);
    await query("DELETE FROM federation_roles WHERE account_id = $1", [account("kaisa")]);
    for (const path of [tasksPath, listPath]) assert.equal((await send("kaisa", path)).status, 403);
  });

  it("AC-ADM-021: live family approval determines what waits", async () => {
    assert.deepEqual(await listedIds(), [veetiRequest, sofiaRequest]);
    await giveLogin("sofia");
    assert.deepEqual(await listedIds(), [veetiRequest]);
    await assertCount(1);
    const mine = await send("sofia", "/me/delegation-requests");
    assert.equal(mine.status, 200);
    const { items } = (await mine.json()) as components["schemas"]["DelegationRequestsToDecide"];
    assert.deepEqual(
      items.map(({ id }) => id),
      [sofiaRequest],
    );

    await setAccountStatus("aino", "deactivated");
    assert.deepEqual(await listedIds(), [veetiRequest, ainoRequest]);
    await assertCount(2);
    clock.set(new Date("2026-11-25T09:00:00Z"));
    assert.deepEqual(await listedIds(), [ainoRequest]);
    await assertCount(1);
    const { rows } = await query("SELECT status FROM delegations WHERE id = $1", [veetiRequest]);
    assert.equal(rows[0]?.["status"], "requested");
  });

  it("AC-ADM-029: awaiting a decision respects login, guardians and exact birthdays", async () => {
    const [emmaRequest, topiasRequest, aatuRequest] = [id(4690), id(4691), id(4692)];
    await giveLogin("emma");
    await makeAdmin("emma");
    await query("UPDATE persons SET date_of_birth = NULL WHERE id = $1", [person("veeti")]);
    await request("heidi", "emma", emmaRequest);
    await request("ville", "topias", topiasRequest);
    await request("ville", "aatu", aatuRequest);
    await query("UPDATE delegations SET requested_at = $2 WHERE id = $1", [
      aatuRequest,
      "2026-11-18T09:00:00Z",
    ]);

    assert.deepEqual(await listedIds(), [veetiRequest, aatuRequest, sofiaRequest, emmaRequest]);
    await assertCount(4);
    assert.deepEqual(await listedIds("emma"), [veetiRequest, aatuRequest, sofiaRequest]);
    await assertCount(3, "emma");

    await setAccountStatus("juha", "deactivated");
    const { items } = await list();
    const topias = items.find(({ id }) => id === topiasRequest);
    const veeti = items.find(({ id }) => id === veetiRequest);
    const aatu = items.find(({ id }) => id === aatuRequest);
    assert.ok(topias && "reason" in topias);
    assert.deepEqual(topias.reason, { child: "under_13", guardian: "no_active_guardian" });
    assert.ok(veeti && "reason" in veeti);
    assert.equal(veeti.subject.birthYear, null);
    assert.equal(veeti.reason.child, "under_13");
    assert.equal(aatu?.expiresAt, "2026-12-11T22:00:00.000Z");
    await assertCount(5);
    clock.set(new Date("2026-12-11T21:59:59.999Z"));
    assert.ok((await listedIds()).includes(aatuRequest));
    clock.set(new Date("2026-12-11T22:00:00.000Z"));
    assert.ok(!(await listedIds()).includes(aatuRequest));
    await assertCount(3);
  });

  it("AC-ADM-022: the list and count exclude the Administrator's own and family requests", async () => {
    const [own, rival] = [id(4690), id(4691)];
    await makeAdmin("leena");
    await request("kaisa", "emma", own);
    assert.deepEqual(await listedIds(), [veetiRequest, sofiaRequest]);
    assert.deepEqual(await listedIds("leena"), [veetiRequest, sofiaRequest, own]);
    await assertCount(2);
    await assertCount(3, "leena");

    await request("heidi", "emma", rival);
    assert.deepEqual(await listedIds(), [veetiRequest, sofiaRequest]);
    assert.deepEqual(await listedIds("leena"), [veetiRequest, sofiaRequest, own, rival]);
    await assertCount(2);
    await assertCount(4, "leena");
  });

  it("AC-ADM-023: the list has only the required fields and writes no person-viewed audit", async () => {
    const page = await list();
    assert.equal(page.nextCursor, null);
    assert.deepEqual(page.items[0], {
      id: veetiRequest,
      version: `"${String(Date.parse("2026-10-26T09:00:00Z"))}"`,
      subject: {
        id: person("veeti"),
        firstName: "Veeti",
        lastName: "Laine",
        birthYear: 2015,
        clubName: "Tampereen Judo",
      },
      requester: { id: person("heidi"), firstName: "Heidi", lastName: "Laine" },
      requestedAt: "2026-10-26T09:00:00.000Z",
      expiresAt: "2026-11-25T09:00:00.000Z",
      reason: { child: "under_13", guardian: "no_guardian" },
    });
    await assertCount(2);
    assert.deepEqual(await viewed(), []);
    assert.equal((await send("kaisa", `/users/${person("heidi")}`)).status, 200);
    assert.deepEqual(await viewed(), [person("heidi")]);
  });

  it("AC-ADM-030: family requests keep the count and notifications separate and require verification", async () => {
    const topiasRequest = id(4691);
    await request("heidi", "topias", topiasRequest);
    const family = await list("kaisa", undefined, "family");
    assert.deepEqual(
      family.items.map(({ id }) => id),
      [ainoRequest, topiasRequest],
    );
    const [aino, topias] = family.items;
    assert.ok(aino && "familyApprovers" in aino && topias && "familyApprovers" in topias);
    assert.deepEqual(aino.familyApprovers, [{ firstName: "Aino", lastName: "Koskinen" }]);
    assert.deepEqual(topias.familyApprovers, [{ firstName: "Juha", lastName: "Räsänen" }]);
    assert.deepEqual(topias.requester, {
      id: person("heidi"),
      firstName: "Heidi",
      lastName: "Laine",
    });
    assert.equal(topias.expiresAt, "2026-12-20T10:00:00.000Z");
    assert.doesNotMatch(JSON.stringify(family), /@|contact|phone|dateOfBirth/i);
    assert.deepEqual(await viewed(), []);
    await assertCount(2);
    assert.deepEqual(await listedIds(), [veetiRequest, sofiaRequest]);
    await query("UPDATE persons SET date_of_birth = $2 WHERE id = $1", [
      person("tiina"),
      "1985-03-01",
    ]);

    for (const [requestId, expected] of [
      [ainoRequest, "aino"],
      [topiasRequest, "juha"],
    ] as const) {
      const messages = await noticesAfter(
        db.pool(),
        clock,
        { id: "guardianRequested", delegationId: requestId },
        () => Promise.resolve(),
      );
      assert.deepEqual(
        messages.map(({ recipient }) => recipientId(recipient)),
        [account(expected)],
      );
    }

    assert.equal((await send("kaisa", `/delegations/${aino.id}/approve`, aino)).status, 422);
    assert.equal((await send("tiina", `/persons/${person("aino")}/delegations`)).status, 404);
    assert.equal(
      (
        await send("kaisa", `/delegations/${aino.id}/approve`, {
          ...aino,
          body: { check: "phone" },
        })
      ).status,
      200,
    );
    assert.equal((await send("tiina", `/persons/${person("aino")}/delegations`)).status, 200);
    const {
      rows: [audit],
    } = await query<{ actor: string; occurredAt: Date; after: string }>(
      `SELECT actor_account_id AS actor, occurred_at AS "occurredAt", after
         FROM audit_entries WHERE action = 'delegation_approved' AND entity_id = $1`,
      [aino.id],
    );
    assert.ok(audit);
    assert.equal(audit.actor, account("kaisa"));
    assert.deepEqual(audit.occurredAt, today);
    assert.equal((JSON.parse(audit.after) as { check?: string }).check, "phone");
    await assertCount(2);
  });

  it("AC-ADM-030: active approvers and Administrator exclusions are evaluated on each read", async () => {
    const topiasRequest = id(4691);
    await request("heidi", "topias", topiasRequest);
    await query("UPDATE persons SET date_of_birth = $2 WHERE id = $1", [
      person("tiina"),
      "1985-03-01",
    ]);
    await makeAdmin("tiina");
    await makeAdmin("juha");
    await makeAdmin("aino");
    const familyIds = async (as: Person) =>
      (await list(as, undefined, "family")).items.map(({ id }) => id);
    assert.deepEqual(await familyIds("tiina"), [topiasRequest]);
    assert.deepEqual(await familyIds("juha"), [ainoRequest]);
    assert.deepEqual(await familyIds("aino"), [topiasRequest]);
    assert.equal((await send("heidi", `${listPath}?group=family`)).status, 403);
    assert.equal((await send("kaisa", `${listPath}?group=other`)).status, 400);

    await insertDelegation(db.pool(), id(4692), person("sanna"), person("aino"));
    let { items } = await list("kaisa", undefined, "family");
    let aino = items.find(({ id }) => id === ainoRequest);
    assert.ok(aino && "familyApprovers" in aino);
    assert.deepEqual(aino.familyApprovers, [
      { firstName: "Sanna", lastName: "Lehtinen" },
      { firstName: "Aino", lastName: "Koskinen" },
    ]);
    await setAccountStatus("sanna", "deactivated");
    await setAccountStatus("juha", "deactivated");
    ({ items } = await list("kaisa", undefined, "family"));
    aino = items.find(({ id }) => id === ainoRequest);
    assert.ok(aino && "familyApprovers" in aino);
    assert.deepEqual(aino.familyApprovers, [{ firstName: "Aino", lastName: "Koskinen" }]);
    assert.deepEqual(await familyIds("kaisa"), [ainoRequest]);
    assert.ok((await listedIds()).includes(topiasRequest));
  });

  it("AC-ADM-030: both groups page independently and reject another group or caller’s cursor", async () => {
    await makeAdmin("leena");
    const adults = [4000, 4003, 4005, 4006, 4007, 4009, 4010, 4011, 4013, 4014, 4015];
    const children = [4018, 4019, 4021, 4022, 4025, 4026, 4027, 4028];
    let requestId = 7000;
    for (const child of children) {
      for (const delegate of adults) {
        if ((child === 4018 && delegate === 4010) || (child === 4027 && delegate === 4007))
          continue;
        await insertDelegation(db.pool(), id(requestId++), id(delegate), id(child), {
          status: "requested",
        });
      }
    }

    const first = await list();
    assert.equal(first.items.length, 50);
    assert.ok(first.nextCursor);
    const second = await list("kaisa", first.nextCursor);
    assert.ok(second.items.length > 0);
    assert.equal(second.nextCursor, null);
    const all = [...first.items, ...second.items];
    assert.equal(new Set(all.map(({ id }) => id)).size, all.length);
    const keys = all.map(({ expiresAt, id }) => `${expiresAt}/${id}`);
    assert.deepEqual(keys, keys.toSorted());
    await assertCount(all.length);
    assert.equal((await send("leena", `${listPath}?cursor=${first.nextCursor}`)).status, 400);
    assert.equal((await send("kaisa", `${listPath}?cursor=invalid`)).status, 400);
    assert.equal(
      (await send("kaisa", `${listPath}?group=family&cursor=${first.nextCursor}`)).status,
      400,
    );

    for (const child of children) {
      await insertDelegation(db.pool(), id(8000 + child), person("joel"), id(child));
    }
    const family = await list("kaisa", undefined, "family");
    assert.equal(family.items.length, 50);
    assert.ok(family.nextCursor);
    const restOfFamily = await list("kaisa", family.nextCursor, "family");
    assert.equal(restOfFamily.nextCursor, null);
    const familyKeys = [...family.items, ...restOfFamily.items].map(
      ({ expiresAt, id }) => `${expiresAt}/${id}`,
    );
    assert.deepEqual(familyKeys, [...new Set(familyKeys)].sort());
    assert.equal(familyKeys.length, all.length + 1);
    assert.equal((await send("kaisa", `${listPath}?cursor=${family.nextCursor}`)).status, 400);
    await assertCount(0);
  });
});
