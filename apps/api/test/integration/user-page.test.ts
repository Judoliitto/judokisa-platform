// getUser and listUserHistory (features/admin.md §4), and what is recorded when an Administrator
// gets somebody's details or changes them (BR-ADM-004, BR-ADM-005, BR-ADM-007).
import assert from "node:assert/strict";
import { join } from "node:path";
import { afterEach, before, beforeEach, describe, it } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import type { components } from "../../../../packages/api-client/src/schema.ts";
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
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import type { NotificationMessage } from "../../src/notifications/message.ts";
import { createNotifications } from "../../src/notifications/service.ts";
import type { Services } from "../../src/route.ts";
import { routes } from "../../src/routes/index.ts";
import { readContract } from "../contract.ts";
import { insertDelegation, setDelegationStatus } from "../delegation-rows.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const start = new Date("2026-11-22T10:00:00Z");
const clock = testClock(start);

const id = (n: number) => `0193a5c0-0000-7000-8000-${String(n).padStart(12, "0")}`;
const people = {
  sanna: 4000,
  eetu: 4001,
  iida: 4002,
  mikko: 4003,
  aino: 4004,
  jari: 4005,
  leena: 4006,
  petri: 4007,
  kaisa: 4008,
  antti: 4009,
  ville: 4011,
  tiina: 4013,
  kasper: 4023,
  emma: 4025,
} as const;
type Name = keyof typeof people;
const person = (name: Name) => id(people[name]);
const account = (name: Name) => id(people[name] + 100);
const unknown = id(9999);
const link = id(4690);
/** No sample person has done anything like this; only the word is looked for in logs. */
const reason = "Keksitty esimerkkisyy";

type Page = components["schemas"]["UserPage"];
type History = components["schemas"]["UserHistory"];

const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats.default(ajv);
const contract = readContract() as { components?: unknown };
const validator = (name: string) =>
  ajv.compile({ $ref: `#/components/schemas/${name}`, components: contract.components });
const validators = { page: validator("UserPage"), history: validator("UserHistory") };

const changed = ["accounts", "federation_roles", "sessions", "persons", "delegations"];
let transactions: TransactionRunner;
let identity: LocalIdentity;
let logs: string[] = [];

const query = async (sql: string, values: unknown[] = []) =>
  (await db.pool().query<Record<string, unknown>>(sql, values)).rows;
const audits = () =>
  query(
    `SELECT actor_account_id AS actor, via, action, entity_type AS type, entity_id AS id,
            before::json AS before, after::json AS after
       FROM audit_entries ORDER BY occurred_at, id`,
  );
const viewed = (by: Name, whom: Name) => ({
  actor: account(by),
  via: "administrator",
  action: "person_viewed",
  type: "person",
  id: person(whom),
  before: null,
  after: null,
});
const makeAdministrator = (name: Name) =>
  query("INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'administrator')", [
    id(4691),
    account(name),
  ]);

const later = (minutes: number) => {
  clock.set(new Date(start.getTime() + minutes * 60_000));
};

/** Every transaction that writes an audit entry fails. */
const withoutAudit = (): TransactionRunner => ({
  write: (name, fn) =>
    transactions.write(name, (tx) =>
      fn({
        query: (text, values) =>
          text.includes("INTO audit_entries")
            ? Promise.reject(new Error("The audit log can't be written"))
            : tx.query(text, values),
      }),
    ),
});

async function send(
  caller: Name | null,
  method: string,
  path: string,
  {
    body,
    headers,
    runner = transactions,
    notifications = testIntegrations(clock).notifications,
  }: {
    body?: unknown;
    headers?: Record<string, string>;
    runner?: TransactionRunner;
    notifications?: Services["notifications"];
  } = {},
) {
  const token = caller && (await identity.signInAccount(account(caller))).accessToken;
  const app = createApp({
    routes,
    services: { notifications, db: db.pool(), clock, identity, transactions: runner },
    logSink: (line) => logs.push(line),
  });
  return app.request(`/api/v1${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function open(whom: Name, caller: Name = "kaisa"): Promise<Page> {
  const response = await send(caller, "GET", `/users/${person(whom)}`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const page = (await response.json()) as Page;
  assert.ok(validators.page(page), ajv.errorsText(validators.page.errors));
  assert.equal(response.headers.get("etag"), page.person.version);
  return page;
}

async function history(whom: Name, search = "", caller: Name = "kaisa"): Promise<History> {
  const response = await send(caller, "GET", `/users/${person(whom)}/history${search}`);
  assert.equal(response.status, 200);
  const page = (await response.json()) as History;
  assert.ok(validators.history(page), ajv.errorsText(validators.history.errors));
  return page;
}

async function change(whom: Name, caller: Name, body: unknown, runner?: TransactionRunner) {
  const rows = await query("SELECT updated_at AS at FROM persons WHERE id = $1", [person(whom)]);
  const at = rows[0]?.["at"] as Date | null;
  return send(caller, "PATCH", `/persons/${person(whom)}`, {
    body,
    headers: { "if-match": `"${String(at?.getTime() ?? 0)}"` },
    ...(runner ? { runner } : {}),
  });
}

const name = ({ firstName, lastName }: { firstName: string; lastName: string }) =>
  `${firstName} ${lastName}`;

describe("a person's page and history for Administrators", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool(), {
      forcedConflicts: ["person.view", "person.update"],
    });
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    await snapshotTables(db.pool(), changed);
  });
  beforeEach(() => {
    clock.set(start);
    logs = [];
  });
  afterEach(async () => {
    await restoreTables(db.pool(), changed);
    await query("DELETE FROM audit_entries");
  });

  describe("who may", () => {
    it("AC-ADM-003: only Administrators, the same for an existing and an unknown ID", async () => {
      for (const caller of ["petri", "antti", "ville", "sanna"] as const)
        for (const path of ["", "/history"]) {
          const answers = [];
          for (const target of [person("eetu"), unknown, "not-an-id"]) {
            const response = await send(caller, "GET", `/users/${target}${path}`);
            const { traceId, ...body } = (await response.json()) as Record<string, unknown>;
            assert.equal(typeof traceId, "string");
            answers.push({ status: response.status, body });
          }
          assert.equal(answers[0]?.status, 403, caller);
          assert.deepEqual(answers[1], answers[0]);
          assert.deepEqual(answers[2], answers[0]);
        }
      assert.deepEqual(await audits(), []);
    });

    it("401 without signing in, and 404 for an Administrator when there is no such person", async () => {
      for (const path of ["", "/history"]) {
        assert.equal((await send(null, "GET", `/users/${person("eetu")}${path}`)).status, 401);
        for (const target of [unknown, "not-an-id"])
          assert.equal((await send("kaisa", "GET", `/users/${target}${path}`)).status, 404);
      }
      assert.deepEqual(await audits(), []);
    });
  });

  describe("getUser", () => {
    it("a child without a login: details, guardians and no roles", async () => {
      const page = await open("eetu");
      assert.equal(page.person.firstName, "Eetu");
      assert.equal(page.person.dateOfBirth, "2017-03-14");
      assert.equal(page.person.defaultWeightClass, "-30");
      assert.ok(page.person.fieldRights.every(({ canEdit }) => canEdit));
      assert.equal(page.account, null);
      assert.deepEqual(page.federationRoles, []);
      assert.deepEqual(page.delegates, [
        {
          id: id(4600),
          type: "guardian",
          status: "active",
          person: { id: person("sanna"), firstName: "Sanna", lastName: "Lehtinen" },
          requestedAt: "2026-09-01T09:00:00.000Z",
          endsOn: "2035-03-14",
          version: '"1788253200000"',
          canRemove: true,
          leavesChildWithoutSupport: true,
        },
      ]);
      assert.deepEqual(page.actsFor, []);
      assert.deepEqual([page.isMe, page.erasedAt], [false, null]);
    });

    it("an adult: account, roles, and the children they act for", async () => {
      const page = await open("sanna");
      assert.equal(page.person.email, "sanna.lehtinen@example.com");
      assert.equal(page.person.phone, "040 000 0001");
      assert.equal(page.account?.id, account("sanna"));
      assert.equal(page.account.status, "active");
      assert.deepEqual(
        page.actsFor.map((row) => [name(row.person), row.type, row.status, row.endsOn]),
        [
          ["Eetu Lehtinen", "guardian", "active", "2035-03-14"],
          ["Iida Lehtinen", "guardian", "active", "2030-08-02"],
        ],
      );
      assert.deepEqual(
        page.competitionRoles.map(({ role, competition }) => [role, competition.name]),
        [["video_operator", "Lahden Marraskuun Judo 2026"]],
      );
    });

    it("competition roles held now, the latest competition first, drafts included", async () => {
      const { competitionRoles } = await open("leena");
      const dates = competitionRoles.map(({ competition }) => competition.startsOn);
      assert.deepEqual(dates, dates.toSorted().reverse());
      assert.ok(competitionRoles.some(({ competition }) => competition.status === "draft"));
      const [first] = competitionRoles;
      const removed = (at: Date | null) =>
        query(
          "UPDATE competition_staff SET removed_at = $3 WHERE account_id = $1 AND competition_id = $2",
          [account("leena"), first?.competition.id, at],
        );
      await removed(start);
      try {
        const left = (await open("leena")).competitionRoles;
        assert.ok(left.every(({ competition }) => competition.id !== first?.competition.id));
      } finally {
        await removed(null);
      }
    });

    it("clubs: whom the person represents, and who represents the person", async () => {
      const mikko = await open("mikko");
      assert.deepEqual(
        mikko.representedClubs.map((club) => club.name),
        ["Tampereen Judo"],
      );
      // Not themselves.
      assert.deepEqual(mikko.clubRepresentatives, []);
      assert.deepEqual(
        (await open("kasper")).clubRepresentatives.map((row) => [name(row.person), row.club.name]),
        [["Mikko Rantanen", "Tampereen Judo"]],
      );
    });

    it("an open guardian request is shown as requested on both pages, until it runs out", async () => {
      const asked = (await open("aino")).delegates;
      assert.deepEqual(
        asked.map((row) => [name(row.person), row.status, row.endsOn]),
        [["Tiina Koskinen", "requested", null]],
      );
      assert.deepEqual(
        (await open("tiina")).actsFor.map((row) => [name(row.person), row.status]),
        [["Aino Koskinen", "requested"]],
      );
      const approval = async () =>
        (await open("aino")).delegates.find(({ status }) => status === "requested")?.pendingRequest;
      assert.deepEqual(await approval(), {
        approver: "child",
        expiresAt: "2026-12-18T09:00:00.000Z",
      });
      await insertDelegation(db.pool(), link, person("sanna"), person("aino"));
      assert.equal((await approval())?.approver, "child_or_guardian");
      await query("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [account("aino")]);
      assert.equal((await approval())?.approver, "guardian");
      await query("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [account("sanna")]);
      assert.equal((await approval())?.approver, "administrator");
      await query("DELETE FROM delegations WHERE id = $1", [link]);
      clock.set(new Date("2026-12-19T10:00:00Z"));
      assert.deepEqual((await open("aino")).delegates, []);
    });

    it("hard rule 4: a guardian link isn't shown from the child's 18th birthday", async () => {
      await query("UPDATE persons SET date_of_birth = '2008-11-22' WHERE id = $1", [
        person("iida"),
      ]);
      assert.deepEqual((await open("iida")).delegates, []);
      assert.deepEqual(
        (await open("sanna")).actsFor.map((row) => name(row.person)),
        ["Eetu Lehtinen"],
      );
    });

    it("AC-ADM-013: a blacklisted account has its reason and time, and who gave a role shows", async () => {
      const post = (path: string, body?: unknown) => send("kaisa", "POST", path, { body });
      const jari = `/accounts/${account("jari")}`;
      assert.equal((await post(`${jari}/federation-roles`, { role: "commission" })).status, 200);
      assert.equal((await post(`${jari}/blacklist`, { reason })).status, 200);
      const page = await open("jari");
      assert.deepEqual(page.account, {
        id: account("jari"),
        status: "blacklisted",
        lastSignInAt: null,
        deactivatedAt: null,
        blacklistedAt: start.toISOString(),
        blacklistReason: reason,
      });
      assert.deepEqual(page.federationRoles, [
        {
          role: "commission",
          grantedAt: start.toISOString(),
          grantedBy: { id: person("kaisa"), firstName: "Kaisa", lastName: "Nieminen" },
        },
      ]);
      // A seeded role has neither.
      assert.deepEqual((await open("petri")).federationRoles, [
        { role: "coordinator", grantedAt: null, grantedBy: null },
      ]);
      await post(`${jari}/deactivate`);
      const { account: deactivated } = await open("jari");
      assert.equal(deactivated?.deactivatedAt, start.toISOString());
      assert.equal(deactivated.blacklistReason, null);
    });

    it("hard rule 2: logs hold no personal data", async () => {
      await send("kaisa", "POST", `/accounts/${account("jari")}/blacklist`, { body: { reason } });
      await open("jari");
      await history("jari");
      await change("sanna", "kaisa", { phone: "040 000 0009" });
      const lines = logs.join("\n");
      assert.match(lines, /api\.response/);
      assert.doesNotMatch(lines, /Keksitty|Jari|Lehtinen|040 000|example\.com/);
    });
  });

  describe("guardian removal", () => {
    it("AC-ADM-026: warns before losing the only available guardian and accepts removal", async () => {
      const [guardian] = (await open("eetu")).delegates;
      assert.ok(guardian?.version);
      assert.equal(guardian.canRemove, true);
      assert.equal(guardian.leavesChildWithoutSupport, true);

      const [iidaGuardian] = (await open("iida")).delegates;
      assert.ok(iidaGuardian?.version);
      assert.equal(iidaGuardian.leavesChildWithoutSupport, false);

      await query(
        "INSERT INTO accounts (id, person_id, local_subject, status) VALUES ($1, $2, $1, 'active')",
        [account("eetu"), person("eetu")],
      );
      assert.equal((await open("eetu")).delegates[0]?.leavesChildWithoutSupport, true);
      await query("UPDATE persons SET date_of_birth = NULL WHERE id = $1", [person("eetu")]);
      assert.equal((await open("eetu")).delegates[0]?.leavesChildWithoutSupport, true);
      await query("UPDATE persons SET date_of_birth = '2013-11-22' WHERE id = $1", [
        person("eetu"),
      ]);
      assert.equal((await open("eetu")).delegates[0]?.leavesChildWithoutSupport, false);
      await query("UPDATE persons SET date_of_birth = '2017-03-14' WHERE id = $1", [
        person("eetu"),
      ]);

      const revoke = (id: string, version: string, notifications?: Services["notifications"]) =>
        send("kaisa", "POST", `/delegations/${id}/revoke`, {
          headers: { "if-match": version },
          ...(notifications ? { notifications } : {}),
        });
      const registrationsFor = (whom: Name) =>
        query(
          "SELECT e.* FROM entries e JOIN entry_participants p ON p.entry_id = e.id WHERE p.person_id = $1 ORDER BY e.id",
          [person(whom)],
        );

      const entry = id(4692);
      try {
        await query(
          `INSERT INTO entries (id, competition_id, category_id, weight_class, status,
             registered_by_account_id, registered_via, created_at, updated_at)
           VALUES ($1, $2, $3, '-30', 'registered', $4, 'guardian', $5, $5)`,
          [entry, id(202), id(40206), account("sanna"), start],
        );
        await query(
          `INSERT INTO entry_participants (id, entry_id, person_id, position, created_at, updated_at)
           VALUES ($1, $1, $2, 1, $3, $3)`,
          [entry, person("eetu"), start],
        );
        const registrations = await registrationsFor("eetu");
        assert.ok(registrations.some((row) => row["id"] === entry));

        const told: NotificationMessage[] = [];
        const notifications = createNotifications({
          clock,
          delivery: {
            enqueue: (_tx, _event, messages) => {
              told.push(...messages);
              return Promise.resolve();
            },
          },
        });
        assert.equal((await revoke(guardian.id, guardian.version, notifications)).status, 200);
        assert.equal((await send("sanna", "GET", `/persons/${person("eetu")}`)).status, 404);
        assert.deepEqual(await registrationsFor("eetu"), registrations);
        assert.ok(
          told.some(
            ({ notificationId, recipient, records }) =>
              notificationId === "guardianLinkChanged" &&
              recipient.kind === "account" &&
              recipient.accountId === account("sanna") &&
              records["delegateDelegationId"]?.includes(guardian.id),
          ),
        );
        assert.ok(
          (await history("eetu")).items.some(({ action }) => action === "delegation_revoked"),
        );
      } finally {
        await query("DELETE FROM entry_participants WHERE entry_id = $1", [entry]);
        await query("DELETE FROM entries WHERE id = $1", [entry]);
      }

      const iidaRegistrations = await registrationsFor("iida");
      assert.ok(iidaRegistrations.length > 0);
      assert.equal((await revoke(iidaGuardian.id, iidaGuardian.version)).status, 200);
      assert.deepEqual(await registrationsFor("iida"), iidaRegistrations);
    });

    it("BR-ADM-025 and BR-ADM-026: uses the same removal rights and only other effective guardians with logins", async () => {
      const eetuGuardian = async () => {
        const [guardian] = (await open("eetu")).delegates;
        assert.ok(guardian);
        return guardian;
      };
      await makeAdministrator("sanna");
      await insertDelegation(db.pool(), link, person("ville"), person("eetu"), {
        status: "requested",
      });
      assert.equal((await eetuGuardian()).leavesChildWithoutSupport, true);
      assert.equal((await open("eetu")).delegates.find(({ id }) => id === link)?.canRemove, false);
      await query("DELETE FROM delegations WHERE id = $1", [link]);
      await insertDelegation(db.pool(), link, person("ville"), person("eetu"));
      assert.equal((await eetuGuardian()).leavesChildWithoutSupport, false);
      assert.ok(
        (await open("eetu", "sanna")).delegates.every(({ canRemove }) => canRemove === false),
      );
      const forEetu = (await open("ville", "sanna")).actsFor.find(({ id }) => id === link);
      assert.equal(forEetu?.canRemove, false);

      await query("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [account("ville")]);
      assert.equal((await eetuGuardian()).leavesChildWithoutSupport, true);
    });
  });

  describe("BR-ADM-016: children for whom nobody could sign in", () => {
    const alone = async (whom: Name) => (await open(whom)).childrenLeftAlone.map(name);

    it("a child without a login, and not one with their own", async () => {
      assert.deepEqual(await alone("sanna"), ["Eetu Lehtinen"]);
      // Not a guardian of anyone, and no account to shut out.
      assert.deepEqual(await alone("jari"), []);
      assert.deepEqual(await alone("eetu"), []);
    });

    it("another guardian counts only with an active link and an active account", async () => {
      await insertDelegation(db.pool(), link, person("ville"), person("eetu"), {
        status: "requested",
      });
      assert.deepEqual(await alone("sanna"), ["Eetu Lehtinen"]);
      await query("DELETE FROM delegations WHERE id = $1", [link]);
      await insertDelegation(db.pool(), link, person("ville"), person("eetu"));
      assert.deepEqual(await alone("sanna"), []);
      await query("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [account("ville")]);
      assert.deepEqual(await alone("sanna"), ["Eetu Lehtinen"]);
    });

    it("a child whose own account is shut out", async () => {
      await query("UPDATE accounts SET status = 'deactivated' WHERE id = $1", [account("iida")]);
      assert.deepEqual(await alone("sanna"), ["Eetu Lehtinen", "Iida Lehtinen"]);
    });
  });

  describe("recording who opened whose details", () => {
    it("AC-ADM-004: opening a person's details is recorded, and getPerson after it adds nothing", async () => {
      await open("eetu");
      assert.deepEqual(await audits(), [viewed("kaisa", "eetu")]);
      const [entry] = await query("SELECT occurred_at AS at FROM audit_entries");
      assert.deepEqual(entry?.["at"], start);
      assert.equal((await send("kaisa", "GET", `/persons/${person("eetu")}`)).status, 200);
      assert.deepEqual(await audits(), [viewed("kaisa", "eetu")]);
    });

    it("AC-ADM-004: saving a date of birth and reading again give one opening and the change", async () => {
      await open("eetu");
      later(50);
      assert.equal((await change("eetu", "kaisa", { dateOfBirth: "2017-03-15" })).status, 200);
      await open("eetu");
      await history("eetu");
      assert.deepEqual(
        (await audits()).map(({ action }) => action),
        ["person_viewed", "person_changed"],
      );
      // Each change is recorded, whatever the limit.
      assert.equal((await change("eetu", "kaisa", { dateOfBirth: "2017-03-14" })).status, 200);
      assert.equal((await audits()).length, 3);
    });

    it("AC-ADM-004: the hour counts from the recorded opening, and repeats don't extend it", async () => {
      await open("eetu");
      later(59);
      await open("eetu");
      assert.equal((await audits()).length, 1);
      later(60);
      await open("eetu");
      assert.deepEqual(await audits(), [viewed("kaisa", "eetu"), viewed("kaisa", "eetu")]);
      later(119);
      await open("eetu");
      assert.equal((await audits()).length, 2);
    });

    it("AC-ADM-004: another Administrator and another person each give a new opening", async () => {
      await makeAdministrator("leena");
      await open("eetu");
      later(1);
      await open("eetu", "leena");
      later(2);
      await open("iida");
      later(3);
      await open("eetu");
      assert.deepEqual(await audits(), [
        viewed("kaisa", "eetu"),
        viewed("leena", "eetu"),
        viewed("kaisa", "iida"),
      ]);
    });

    it("AC-ADM-004: when no new entry is needed, the details are returned without writing one", async () => {
      await open("eetu");
      const again = await send("kaisa", "GET", `/users/${person("eetu")}`, {
        runner: withoutAudit(),
      });
      assert.equal(again.status, 200);
    });

    /** Every operation that returns one person's details to somebody only as an Administrator. */
    const reads = (whom: Name) => [
      `/users/${person(whom)}`,
      `/users/${person(whom)}/history`,
      `/persons/${person(whom)}`,
      `/persons/${person(whom)}/delegations`,
      `/persons/${person(whom)}/record`,
    ];
    const options = async (whom: Name) => {
      const [competition] = await query(
        "SELECT id FROM competitions WHERE name = 'Tampereen Talvijudo 2026'",
      );
      return `/competitions/${String(competition?.["id"])}/registration-options?personId=${person(whom)}`;
    };

    it("AC-ADM-004: without the entry the answer is an error without the details", async () => {
      for (const path of [...reads("eetu"), await options("eetu")]) {
        const response = await send("kaisa", "GET", path, { runner: withoutAudit() });
        assert.equal(response.status, 500, path);
        assert.doesNotMatch(await response.text(), /Eetu|Lehtinen|2017/);
      }
      const saved = await change("eetu", "kaisa", { firstName: "Eetu" }, withoutAudit());
      assert.equal(saved.status, 500);
      assert.doesNotMatch(await saved.text(), /Eetu|Lehtinen|2017/);
      assert.deepEqual(await audits(), []);
    });

    it("BR-ADM-004: every other operation about one person records it once", async () => {
      for (const path of [...reads("eetu"), await options("eetu")]) {
        assert.equal((await send("kaisa", "GET", path)).status, 200, path);
        assert.deepEqual(await audits(), [viewed("kaisa", "eetu")], path);
        await query("DELETE FROM audit_entries");
      }
    });

    it("BR-ADM-004: all those operations within an hour make one entry", async () => {
      for (const path of [...reads("eetu"), await options("eetu")])
        assert.equal((await send("kaisa", "GET", path)).status, 200, path);
      assert.equal((await change("eetu", "kaisa", { firstName: "Eetu" })).status, 200);
      assert.deepEqual(await audits(), [viewed("kaisa", "eetu")]);
    });

    it("BR-ADM-004: a save that changes nothing returns the details, so it is recorded", async () => {
      assert.equal((await change("eetu", "kaisa", { firstName: "Eetu" })).status, 200);
      assert.deepEqual(await audits(), [viewed("kaisa", "eetu")]);
      assert.equal((await change("eetu", "sanna", { firstName: "Eetu" })).status, 200);
      assert.equal((await audits()).length, 1);
    });

    it("AC-ADM-005: an Administrator who is also a guardian", async () => {
      await makeAdministrator("sanna");
      // In Omat.
      for (const path of [...reads("eetu").slice(2), await options("eetu")])
        assert.equal((await send("sanna", "GET", path)).status, 200, path);
      assert.deepEqual(await audits(), []);
      await open("eetu", "sanna");
      assert.deepEqual(await audits(), [viewed("sanna", "eetu")]);
      await query("DELETE FROM audit_entries");
      // Her own page, and her own profile.
      assert.equal((await open("sanna", "sanna")).isMe, true);
      for (const path of [...reads("sanna"), await options("sanna")])
        assert.equal((await send("sanna", "GET", path)).status, 200, path);
      assert.deepEqual(await audits(), []);
    });

    it("AC-ADM-005: once the guardian link has ended, the profile is opened as an Administrator", async () => {
      await makeAdministrator("sanna");
      await setDelegationStatus(db.pool(), person("eetu"), "revoked");
      assert.equal((await send("sanna", "GET", `/persons/${person("eetu")}`)).status, 200);
      assert.deepEqual(await audits(), [viewed("sanna", "eetu")]);
    });

    it("Q196: a Club Representative who is an Administrator is recorded for the contact details", async () => {
      const kasper = `/persons/${person("kasper")}`;
      assert.equal((await send("mikko", "GET", kasper)).status, 200);
      assert.deepEqual(await audits(), []);
      await makeAdministrator("mikko");
      // The record is the same for a representative.
      assert.equal((await send("mikko", "GET", `${kasper}/record`)).status, 200);
      assert.deepEqual(await audits(), []);
      assert.equal((await send("mikko", "GET", kasper)).status, 200);
      assert.deepEqual(await audits(), [viewed("mikko", "kasper")]);
    });
  });

  describe("changing contact details", () => {
    it("AC-ADM-006: an Administrator corrects them, and the entry has the field without values", async () => {
      const saved = await change("jari", "kaisa", { phone: "040 000 0009" });
      assert.equal(saved.status, 200);
      const profile = await send("jari", "GET", `/persons/${person("jari")}`);
      assert.equal(((await profile.json()) as Page["person"]).phone, "040 000 0009");
      const entry = {
        actor: account("kaisa"),
        via: "administrator",
        action: "person_changed",
        type: "person",
        id: person("jari"),
        before: null,
        after: { contactFields: ["phone"] },
      };
      assert.deepEqual(await audits(), [entry]);
      const { items } = await history("jari");
      assert.equal(items[0]?.action, "person_changed");
      assert.deepEqual(items[0].fieldsWithoutValues, ["phone"]);
      assert.deepEqual([items[0].before, items[0].after], [null, null]);

      const refused = await change("jari", "kaisa", { email: "jari@example.com" });
      assert.equal(refused.status, 403);
      const { code, errors } = (await refused.json()) as { code: string; errors: unknown };
      assert.equal(code, "forbidden");
      assert.deepEqual(errors, [{ pointer: "/email", code: "account_email" }]);
    });

    it("BR-ADM-005, BR-ADM-007: identity fields keep their values, contact fields only their names", async () => {
      const body = {
        firstName: "Eetu Oskari",
        phone: "040 000 0009",
        email: "eetu.lehtinen@example.com",
        defaultCategoryCode: "P11",
        defaultWeightClass: "-34",
        publicPageVisible: false,
      };
      assert.equal((await change("eetu", "kaisa", body)).status, 200);
      const [entry, ...others] = await audits();
      assert.deepEqual(others, []);
      assert.deepEqual(entry?.["before"], { firstName: "Eetu", publicPageVisible: true });
      assert.deepEqual(entry["after"], {
        firstName: "Eetu Oskari",
        publicPageVisible: false,
        contactFields: ["phone", "email", "defaultCategoryCode", "defaultWeightClass"],
      });
      const [item] = (await history("eetu")).items;
      assert.deepEqual(item?.after, { firstName: "Eetu Oskari", publicPageVisible: false });
    });

    it("BR-ADM-007: one's own contact details, and a child's by a guardian, aren't audited", async () => {
      assert.equal((await change("kaisa", "kaisa", { phone: "040 000 0009" })).status, 200);
      assert.equal((await change("eetu", "sanna", { phone: "040 000 0009" })).status, 200);
      assert.deepEqual(await audits(), []);
      // An Administrator's own child is another person.
      await makeAdministrator("sanna");
      assert.equal((await change("eetu", "sanna", { phone: "040 000 0008" })).status, 200);
      assert.deepEqual(
        (await audits()).map(({ via, after }) => ({ via, after })),
        [{ via: "guardian", after: { contactFields: ["phone"] } }],
      );
    });

    it("BR-ADM-007: nothing is saved when the entry can't be written", async () => {
      const response = await change("jari", "kaisa", { phone: "040 000 0009" }, withoutAudit());
      assert.equal(response.status, 500);
      const [row] = await query("SELECT phone FROM persons WHERE id = $1", [person("jari")]);
      assert.equal(row?.["phone"], null);
    });
  });

  describe("listUserHistory", () => {
    it("AC-ADM-014: the changes and openings, newest first, and nothing done to others", async () => {
      assert.equal((await change("iida", "sanna", { firstName: "Iida Maria" })).status, 200);
      later(1);
      // What Iida does to somebody else's record.
      await makeAdministrator("iida");
      assert.equal((await change("jari", "iida", { firstName: "Jari Olavi" })).status, 200);
      later(2);
      await open("iida");
      later(3);
      const { items, nextCursor } = await history("iida");
      assert.equal(nextCursor, null);
      assert.deepEqual(
        items.map((item) => ({ ...item, id: undefined })),
        [
          {
            id: undefined,
            occurredAt: "2026-11-22T10:02:00.000Z",
            action: "person_viewed",
            actor: { id: person("kaisa"), firstName: "Kaisa", lastName: "Nieminen" },
            via: "administrator",
            before: null,
            after: null,
            fieldsWithoutValues: [],
            delegation: null,
          },
          {
            id: undefined,
            occurredAt: "2026-11-22T10:00:00.000Z",
            action: "person_changed",
            actor: { id: person("sanna"), firstName: "Sanna", lastName: "Lehtinen" },
            via: "guardian",
            before: { firstName: "Iida" },
            after: { firstName: "Iida Maria" },
            fieldsWithoutValues: [],
            delegation: null,
          },
        ],
      );
    });

    it("BR-ADM-014: the account, its roles, and only delegations about the person", async () => {
      const post = (path: string, body?: unknown, headers?: Record<string, string>) =>
        send("kaisa", "POST", path, { body, ...(headers ? { headers } : {}) });
      const iida = `/accounts/${account("iida")}`;
      await post(`${iida}/federation-roles`, { role: "commission" });
      later(1);
      await post(`${iida}/blacklist`, { reason });
      later(2);
      const [row] = await query("SELECT updated_at AS at FROM delegations WHERE id = $1", [
        id(4601),
      ]);
      const version = `"${String((row?.["at"] as Date).getTime())}"`;
      const revoked = await post(`/delegations/${id(4601)}/revoke`, undefined, {
        "if-match": version,
      });
      assert.equal(revoked.status, 200);
      const { items } = await history("iida");
      assert.deepEqual(
        items.map(({ action, before: from, after: to }) => [action, from, to]),
        [
          ["delegation_revoked", { status: "active" }, { status: "revoked", endReason: "revoked" }],
          [
            "account_blacklisted",
            { status: "active" },
            { status: "blacklisted", blacklistReason: reason },
          ],
          ["federation_role_granted", null, { role: "commission" }],
        ],
      );
      assert.deepEqual(items[0]?.delegation, {
        type: "guardian",
        delegate: { id: person("sanna"), firstName: "Sanna", lastName: "Lehtinen" },
      });
      // Sanna is the delegate, not the subject.
      assert.deepEqual((await history("sanna")).items, []);
    });

    it("an entry without an actor, as from a job or a command", async () => {
      await query(
        `INSERT INTO audit_entries (id, occurred_at, via, action, entity_type, entity_id, after,
                                    created_at, updated_at)
         VALUES ($1, $2, 'command:first-administrator', 'federation_role_granted', 'account', $3,
                 '{"role":"administrator"}', $2, $2)`,
        [id(4700), start, account("kaisa")],
      );
      const [item] = (await history("kaisa")).items;
      assert.equal(item?.actor, null);
      assert.equal(item.via, "command:first-administrator");
    });

    it("pages by the entry's time and ID, also when the times are the same", async () => {
      // Opened first, so that reading the history below adds no entry between the pages.
      await open("eetu");
      for (const minor of ["1", "2", "3", "4", "5"])
        assert.equal((await change("eetu", "sanna", { firstName: `Eetu ${minor}` })).status, 200);
      const seen = [];
      let cursor: string | null = null;
      do {
        const search: string = cursor === null ? "?limit=2" : `?limit=2&cursor=${cursor}`;
        const page: History = await history("eetu", search);
        seen.push(...page.items.map((item) => item.id));
        cursor = page.nextCursor;
      } while (cursor !== null);
      const all = await query("SELECT id FROM audit_entries ORDER BY id DESC");
      assert.deepEqual(
        seen,
        all.map((row) => row["id"]),
      );
    });

    it("a cursor works only for the person it was made for", async () => {
      await open("eetu");
      later(60);
      await open("eetu");
      const { nextCursor } = await history("eetu", "?limit=1");
      const path = `/users/${person("iida")}/history?cursor=${String(nextCursor)}`;
      assert.equal((await send("kaisa", "GET", path)).status, 400);
      assert.equal(
        (await send("kaisa", "GET", `/users/${person("eetu")}/history?limit=0`)).status,
        400,
      );
    });

    it("BR-ADM-004: reading it is part of an opening within the last hour, otherwise an opening", async () => {
      await open("eetu");
      later(59);
      await history("eetu");
      assert.equal((await audits()).length, 1);
      // Another Administrator's opening doesn't count.
      await makeAdministrator("leena");
      await history("eetu", "", "leena");
      assert.deepEqual((await audits()).at(-1), viewed("leena", "eetu"));
      later(61);
      await history("eetu");
      assert.deepEqual((await audits()).at(-1), viewed("kaisa", "eetu"));
      assert.equal((await audits()).length, 3);
    });
  });
});
