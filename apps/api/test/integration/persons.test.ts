// getPerson and updatePerson (features/identity-accounts.md BR-ID-022 to BR-ID-025,
// authorization.md §6 to §8 and §10), with the people of specs/sample-data.md.
import assert from "node:assert/strict";
import { join } from "node:path";
import { afterEach, before, beforeEach, describe, it } from "node:test";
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
import { routes } from "../../src/routes/index.ts";
import { insertDelegation, setDelegationStatus } from "../delegation-rows.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const TODAY = "2026-11-22T10:00:00+02:00";
const clock = testClock(new Date(TODAY));

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const [eetu, iida, aino, leevi, aatu, kasper, saga] = [
  id(4001),
  id(4002),
  id(4004),
  id(4019),
  id(4022),
  id(4023),
  id(4030),
];
const ville = id(4011);
const accounts = {
  sanna: id(4100),
  iida: id(4102),
  mikko: id(4103),
  leena: id(4106),
  kaisa: id(4108),
  ville: id(4111),
  eetu: id(4190),
  tiina: id(4113),
  marjut: id(4117),
  nina: id(4116),
};
type Caller = keyof typeof accounts;
const link = id(4690);

const unknownPerson = id(99_999);

const IDENTITY = ["firstName", "lastName", "dateOfBirth", "gender", "nationality", "judoGrade"];
const CONTACT = ["phone", "email", "defaultCategoryCode", "defaultWeightClass"];
const PUBLIC_PROFILE = ["avatar", "publicPageVisible"];
const ALL_FIELDS = [...IDENTITY, ...CONTACT, ...PUBLIC_PROFILE];
const BASIC_KEYS = [
  "id",
  "version",
  ...IDENTITY,
  ...PUBLIC_PROFILE,
  "avatarBelt",
  "clubs",
  "fieldRights",
].sort();

interface PersonBody extends Record<string, unknown> {
  version: string;
  fieldRights: { field: string; canEdit: boolean; reason: string | null }[];
}
interface ProblemAnswer {
  code: string;
  errors?: { pointer: string; code: string }[];
}

let transactions: TransactionRunner;
let identity: LocalIdentity;
let logs: string[] = [];

async function call(
  caller: Caller,
  method: "GET" | "PATCH",
  personId: string,
  { body, ifMatch, runner }: { body?: unknown; ifMatch?: string; runner?: TransactionRunner } = {},
) {
  const { accessToken } = await identity.signInAccount(accounts[caller]);
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      db: db.pool(),
      identity,
      transactions: runner ?? transactions,
    },
    logSink: (line) => logs.push(line),
  });
  return app.request(`/api/v1/persons/${personId}`, {
    method,
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
      ...(ifMatch === undefined ? {} : { "if-match": ifMatch }),
    },
    ...(method === "PATCH" ? { body: JSON.stringify(body) } : {}),
  });
}
async function get(caller: Caller, personId: string): Promise<PersonBody> {
  const response = await call(caller, "GET", personId);
  assert.equal(response.status, 200);
  const person = (await response.json()) as PersonBody;
  assert.equal(response.headers.get("etag"), person.version);
  return person;
}
/** The version comes from the database, so that a caller who can't see the person has it too. */
async function patch(
  caller: Caller,
  personId: string,
  body: unknown,
  options: { ifMatch?: string; runner?: TransactionRunner } = {},
) {
  const updatedAt = (await stored(personId))["updated_at"] as Date | null;
  return call(caller, "PATCH", personId, {
    body,
    ifMatch: `"${String(updatedAt?.getTime() ?? 0)}"`,
    ...options,
  });
}
async function stored(personId: string): Promise<Record<string, unknown>> {
  const { rows } = await db
    .pool()
    .query<Record<string, unknown>>(
      "SELECT *, date_of_birth::text AS date_of_birth FROM persons WHERE id = $1",
      [personId],
    );
  return rows[0] ?? {};
}
const audits = async () =>
  (
    await db.pool().query<Record<string, unknown>>(
      `SELECT actor_account_id AS actor, on_behalf_of_person_id AS person, via, action,
                entity_type AS type, entity_id AS id, before::json AS before, after::json AS after
           FROM audit_entries ORDER BY occurred_at, entity_id`,
    )
  ).rows;
const setBirth = (personId: string, birth: string | null) =>
  db.pool().query("UPDATE persons SET date_of_birth = $2 WHERE id = $1", [personId, birth]);

/** Runs with the Administrator role given to the account, and takes it away again. */
async function asAdministrator(caller: Caller, run: () => Promise<void>) {
  const role = id(4691);
  await db
    .pool()
    .query("INSERT INTO federation_roles (id, account_id, role) VALUES ($1, $2, 'administrator')", [
      role,
      accounts[caller],
    ]);
  try {
    await run();
  } finally {
    await db.pool().query("DELETE FROM federation_roles WHERE id = $1", [role]);
  }
}

async function assertProblem(response: Response, status: number, code: string, errors?: string[]) {
  assert.equal(response.status, status);
  const problem = (await response.json()) as ProblemAnswer;
  assert.equal(problem.code, code);
  assert.deepEqual(
    problem.errors?.map((issue) => `${issue.pointer} ${issue.code}`),
    errors,
  );
}
/** The request is refused and leaves the person and the audit log as they were. */
async function assertRefused(
  personId: string,
  request: () => Promise<Response>,
  status: number,
  code: string,
  errors?: string[],
) {
  const earlier = [await stored(personId), await audits()];
  await assertProblem(await request(), status, code, errors);
  assert.deepEqual([await stored(personId), await audits()], earlier);
}
async function assertLooksUnknown(caller: Caller, personId: string) {
  for (const method of ["GET", "PATCH"] as const) {
    const answers = [];
    for (const target of [personId, unknownPerson]) {
      const response = await call(caller, method, target, {
        body: { phone: "040 000 0002" },
        ifMatch: '"0"',
      });
      const { traceId, ...body } = (await response.json()) as Record<string, unknown>;
      assert.equal(typeof traceId, "string");
      const headers = Object.fromEntries(response.headers);
      delete headers["x-request-id"];
      answers.push({ status: response.status, headers, body });
    }
    assert.equal(answers[0]?.status, 404);
    assert.deepEqual(answers[0], answers[1], `${caller} ${method}`);
  }
}

describe("getPerson and updatePerson (S5-A2)", () => {
  let original: Record<string, unknown>[] = [];
  before(async () => {
    transactions = createTransactionRunner(db.pool(), { forcedConflicts: ["person.update"] });
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    ({ rows: original } = await db
      .pool()
      .query<Record<string, unknown>>(
        "SELECT *, date_of_birth::text AS date_of_birth FROM persons",
      ));
  });
  beforeEach(() => {
    clock.set(new Date(TODAY));
    logs = [];
  });
  afterEach(async () => {
    const pool = db.pool();
    await pool.query("DELETE FROM delegations WHERE id = $1", [link]);
    await pool.query("DELETE FROM audit_entries");
    for (const person of original) {
      const entries = Object.entries(person).filter(([column]) => column !== "id");
      const sets = entries.map(([column], index) => `${column} = $${String(index + 2)}`);
      await pool.query(`UPDATE persons SET ${sets.join(", ")} WHERE id = $1`, [
        person["id"],
        ...entries.map(([, value]) => value),
      ]);
    }
  });

  describe("what each caller sees (authorization.md §8)", () => {
    it("a guardian sees and may change every field of a child without an account", async () => {
      const person = await get("sanna", eetu);
      const { clubs, fieldRights, version, ...fields } = person;
      assert.equal(version, '"0"');
      assert.deepEqual(fields, {
        id: eetu,
        firstName: "Eetu",
        lastName: "Lehtinen",
        dateOfBirth: "2017-03-14",
        gender: "man",
        nationality: "FIN",
        judoGrade: "kyu6",
        phone: null,
        email: null,
        defaultCategoryCode: null,
        defaultWeightClass: "-30",
        avatar: null,
        avatarBelt: "white",
        publicPageVisible: true,
      });
      assert.deepEqual(
        (clubs as { status: string }[]).map(({ status }) => status),
        ["confirmed"],
      );
      assert.deepEqual(
        fieldRights,
        ALL_FIELDS.map((field) => ({ field, canEdit: true, reason: null })),
      );
    });

    it("a teenager may change her contact details but not her identity or her account's email", async () => {
      const { email, fieldRights } = await get("iida", iida);
      assert.equal(typeof email, "string");
      const reason = (field: string) =>
        IDENTITY.includes(field) ? "guardian_only" : field === "email" ? "account_email" : null;
      assert.deepEqual(
        fieldRights,
        ALL_FIELDS.map((field) => ({
          field,
          canEdit: reason(field) === null,
          reason: reason(field),
        })),
      );
    });

    it("a Club Representative sees the basic fields only, and no key of the others", async () => {
      await db.pool().query("UPDATE persons SET phone = '040 000 0002' WHERE id = $1", [kasper]);
      const person = await get("mikko", kasper);
      assert.deepEqual(Object.keys(person).sort(), BASIC_KEYS);
      assert.deepEqual(
        person.fieldRights,
        [...IDENTITY, ...PUBLIC_PROFILE].map((field) => ({
          field,
          canEdit: false,
          reason: "not_allowed",
        })),
      );
    });

    it("a Competition Manager sees the basic fields of a person entered in the competition", async () => {
      const { rows } = await db.pool().query<{ person: string; entry: string }>(
        `SELECT p.person_id AS person, e.id AS entry
           FROM entries e JOIN entry_participants p ON p.entry_id = e.id
          WHERE e.competition_id = $1 AND e.status = 'registered'
            AND NOT EXISTS (SELECT 1 FROM entries o JOIN entry_participants q ON q.entry_id = o.id
                             WHERE q.person_id = p.person_id AND o.id <> e.id)
          ORDER BY e.id LIMIT 1`,
        [id(201)],
      );
      const [entered] = rows;
      assert.ok(entered);
      assert.deepEqual(Object.keys(await get("leena", entered.person)).sort(), BASIC_KEYS);
      await assertLooksUnknown("leena", eetu);
      await db
        .pool()
        .query("UPDATE entries SET status = 'withdrawn' WHERE id = $1", [entered.entry]);
      await assertLooksUnknown("leena", entered.person);
      await db
        .pool()
        .query("UPDATE entries SET status = 'registered' WHERE id = $1", [entered.entry]);
    });

    it("an Administrator sees and may change everything but an account's email", async () => {
      const { fieldRights } = await get("kaisa", iida);
      assert.deepEqual(
        fieldRights.filter(({ canEdit }) => !canEdit),
        [{ field: "email", canEdit: false, reason: "account_email" }],
      );
    });

    it("BR-AUTH-015: a person outside the caller's scope looks like an unknown one", async () => {
      await assertLooksUnknown("ville", eetu);
      await assertLooksUnknown("mikko", eetu);
      // Her guardian has blocked the club's representatives (BR-AUTH-006).
      await assertLooksUnknown("mikko", saga);
      assert.equal((await call("sanna", "GET", "not-an-id")).status, 404);
    });

    it("AC-AUTH-002: pending guardian request gives nothing", async () => {
      await insertDelegation(db.pool(), link, ville, aino, { status: "requested" });
      await assertLooksUnknown("ville", aino);
      // Tiina's own request in the seed: she has no date of birth, but may call updatePerson.
      const refused = await call("tiina", "PATCH", aino, {
        body: { phone: "040 000 0002" },
        ifMatch: '"0"',
      });
      await assertProblem(refused, 404, "not_found");
      for (const status of ["rejected", "revoked", "expired"] as const) {
        await db.pool().query("DELETE FROM delegations WHERE id = $1", [link]);
        await insertDelegation(db.pool(), link, ville, aino, { status });
        await assertLooksUnknown("ville", aino);
      }
    });
  });

  describe("changing fields", () => {
    it("AC-ID-010: teen cannot change her identity fields", async () => {
      await assertRefused(
        iida,
        () => patch("iida", iida, { phone: "040 000 0002", dateOfBirth: "2012-08-03" }),
        403,
        "forbidden",
        ["/dateOfBirth guardian_only"],
      );
      const saved = await patch("iida", iida, { phone: "040 000 0002" });
      assert.equal(saved.status, 200);
      const person = (await saved.json()) as PersonBody;
      assert.equal(person["phone"], "040 000 0002");
      assert.equal(saved.headers.get("etag"), person.version);
      assert.deepEqual(await get("iida", iida), person);
      // Only identity changes are audited.
      assert.deepEqual(await audits(), []);
    });

    it("a guardian changes several fields at once; the audit has only the changed identity fields", async () => {
      const changes = {
        firstName: "Eetu Oskari",
        lastName: "Lehtinen",
        judoGrade: "kyu5",
        nationality: "SWE",
        phone: "040 000 0002",
        email: "eetu.lehtinen@example.com",
        defaultCategoryCode: "P11",
        defaultWeightClass: "-34",
      };
      const saved = await patch("sanna", eetu, changes);
      assert.equal(saved.status, 200);
      const person = (await saved.json()) as PersonBody;
      for (const [field, value] of Object.entries(changes)) assert.equal(person[field], value);
      assert.deepEqual(await audits(), [
        {
          actor: accounts.sanna,
          person: eetu,
          via: "guardian",
          action: "person_changed",
          type: "person",
          id: eetu,
          before: { firstName: "Eetu", nationality: "FIN", judoGrade: "kyu6" },
          after: { firstName: "Eetu Oskari", nationality: "SWE", judoGrade: "kyu5" },
        },
      ]);
    });

    it("BR-ID-024: nobody changes an account's email here", async () => {
      for (const caller of ["iida", "sanna", "kaisa"] as const)
        await assertRefused(
          iida,
          () => patch(caller, iida, { email: "iida@example.com", phone: "040 000 0002" }),
          403,
          "forbidden",
          ["/email account_email"],
        );
    });

    it("a caller who only sees the person gets 403", async () => {
      await assertRefused(
        kasper,
        () => patch("mikko", kasper, { phone: "040 000 0002" }),
        403,
        "forbidden",
      );
    });

    it("needs the current version, and tells it", async () => {
      const body = { phone: "040 000 0002" };
      const missing = await call("sanna", "PATCH", eetu, { body });
      await assertProblem(missing, 400, "if_match_required");
      const saved = await patch("sanna", eetu, body);
      // The clock stands still, and the version still changes.
      const second = await patch("sanna", eetu, { phone: "040 000 0003" });
      assert.notEqual(second.headers.get("etag"), saved.headers.get("etag"));
      const stale = await patch("sanna", eetu, body, {
        ifMatch: saved.headers.get("etag") ?? "",
      });
      assert.equal(stale.headers.get("etag"), second.headers.get("etag"));
      await assertProblem(stale, 412, "version_mismatch");
      assert.equal((await stored(eetu))["phone"], "040 000 0003");
    });

    it("of two changes made from the same version, one is saved", async () => {
      const plain = createTransactionRunner(db.pool());
      const answers = await Promise.all(
        ["040 000 0002", "040 000 0003"].map((phone) =>
          patch("sanna", eetu, { phone }, { ifMatch: '"0"', runner: plain }),
        ),
      );
      assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 412]);
    });

    it("a change that changes nothing keeps the version", async () => {
      const saved = await patch("sanna", eetu, { firstName: "Eetu", judoGrade: "kyu6" });
      assert.equal(saved.status, 200);
      assert.equal(saved.headers.get("etag"), '"0"');
      assert.deepEqual(await audits(), []);
    });

    it("hard rule 2: logs hold only IDs and codes", async () => {
      await patch("sanna", eetu, { firstName: "Oskari", phone: "040 000 0002" });
      await patch("iida", iida, { dateOfBirth: "2012-08-03" });
      await get("sanna", eetu);
      const lines = logs.join("\n");
      assert.match(lines, /person\.updated/);
      assert.doesNotMatch(lines, /Oskari|Lehtinen|040 000|2012-08|example\.com/);
    });
  });

  describe("changing a date of birth that is set (BR-ID-025)", () => {
    it("AC-ID-012: date of birth change across 18 needs an Administrator", async () => {
      const body = { dateOfBirth: "2008-11-22" };
      await assertRefused(kasper, () => patch("marjut", kasper, body), 403, "admin_required");
      assert.equal((await patch("kaisa", kasper, body)).status, 200);
      assert.deepEqual(await audits(), [
        {
          actor: accounts.kaisa,
          person: kasper,
          via: "administrator",
          action: "person_changed",
          type: "person",
          id: kasper,
          before: { dateOfBirth: "2009-03-09" },
          after: { dateOfBirth: "2008-11-22" },
        },
      ]);
      // The guardian's rights ended with the change, before any job has run.
      await assertLooksUnknown("marjut", kasper);
      // And they come back when the Administrator corrects it.
      assert.equal((await patch("kaisa", kasper, { dateOfBirth: "2009-03-09" })).status, 200);
      assert.equal((await call("marjut", "GET", kasper)).status, 200);
    });

    it("a guardian corrects it when it crosses neither limit", async () => {
      const saved = await patch("marjut", kasper, { dateOfBirth: "2008-11-23" });
      assert.equal(saved.status, 200);
      assert.equal((await stored(kasper))["date_of_birth"], "2008-11-23");
    });

    it("across 13 in both directions", async () => {
      await insertDelegation(db.pool(), link, ville, leevi);
      await assertRefused(
        leevi,
        () => patch("ville", leevi, { dateOfBirth: "2013-11-22" }),
        403,
        "admin_required",
      );
      await setBirth(leevi, "2013-11-22");
      await assertRefused(
        leevi,
        () => patch("ville", leevi, { dateOfBirth: "2013-11-23", phone: "040 000 0002" }),
        403,
        "admin_required",
      );
      assert.equal((await patch("kaisa", leevi, { dateOfBirth: "2013-11-23" })).status, 200);
    });

    it("an adult can't make themselves a minor", async () => {
      await assertRefused(
        ville,
        () => patch("ville", ville, { dateOfBirth: "2008-11-23" }),
        403,
        "admin_required",
      );
      const saved = await patch("ville", ville, { dateOfBirth: "1990-10-18" });
      assert.equal(saved.status, 200);
      assert.equal((await audits())[0]?.["via"], "self");
      assert.equal((await audits())[0]?.["person"], null);
    });

    it("BR-ADM-009: an Administrator can't move themselves across 18, another one can", async () => {
      await asAdministrator("ville", async () => {
        const body = { dateOfBirth: "2008-11-23" };
        await assertRefused(ville, () => patch("ville", ville, body), 403, "admin_required");
        assert.equal((await patch("ville", ville, { dateOfBirth: "1990-10-18" })).status, 200);
        assert.equal((await patch("ville", kasper, { dateOfBirth: "2008-11-22" })).status, 200);
        assert.equal((await patch("kaisa", ville, body)).status, 200);
      });
    });

    it("AC-ADM-009: a 14-year-old Administrator can't change her own date of birth", async () => {
      await asAdministrator("iida", async () => {
        // Neither across a limit nor within the same age group.
        for (const dateOfBirth of ["2000-08-02", "2012-08-03"])
          await assertRefused(iida, () => patch("iida", iida, { dateOfBirth }), 403, "forbidden", [
            "/dateOfBirth guardian_only",
          ]);
        const { fieldRights } = await get("iida", iida);
        assert.deepEqual(
          fieldRights
            .filter(({ canEdit }) => !canEdit)
            .map(({ field }) => field)
            .sort(),
          [...IDENTITY, "email"].sort(),
        );
        // Another person's record, as any Administrator.
        assert.equal((await patch("iida", kasper, { dateOfBirth: "2008-11-22" })).status, 200);
        assert.equal((await audits())[0]?.["via"], "administrator");
      });
    });

    it("born on 29 February: 18 from 28 February in a common year (Q42)", async () => {
      await insertDelegation(db.pool(), link, ville, aatu);
      await setBirth(aatu, "2008-03-01");
      clock.set(new Date("2026-02-27T12:00:00+02:00"));
      assert.equal((await patch("ville", aatu, { dateOfBirth: "2008-02-29" })).status, 200);
      await setBirth(aatu, "2008-03-01");
      clock.set(new Date("2026-02-28T12:00:00+02:00"));
      await assertRefused(
        aatu,
        () => patch("ville", aatu, { dateOfBirth: "2008-02-29" }),
        403,
        "admin_required",
      );
    });
  });

  describe("AC-AUTH-003: guardian rights end at 18", () => {
    it("at 00:00 Finnish time, before the expiry job has run (AC-ID-025)", async () => {
      clock.set(new Date("2030-08-01T23:59:00+03:00"));
      assert.equal((await patch("sanna", iida, { phone: "040 000 0002" })).status, 200);
      clock.set(new Date("2030-08-02T00:01:00+03:00"));
      await assertRefused(
        iida,
        () => patch("sanna", iida, { phone: "040 000 0003" }),
        404,
        "not_found",
      );
      await assertLooksUnknown("sanna", iida);
      const { rows } = await db
        .pool()
        .query("SELECT status FROM delegations WHERE subject_person_id = $1", [iida]);
      assert.deepEqual(rows, [{ status: "active" }]);
      // She now has full control of her own data.
      assert.equal((await patch("iida", iida, { firstName: "Iida Maria" })).status, 200);
    });

    it("a guardian can't bring their rights back with an earlier or later date", async () => {
      clock.set(new Date("2030-08-02T00:01:00+03:00"));
      await assertRefused(
        iida,
        () => patch("sanna", iida, { dateOfBirth: "2012-08-03" }),
        404,
        "not_found",
      );
    });

    /** Runs `change` after the router's check, before the transaction reads anything. */
    const interrupted = (change: () => Promise<unknown>): TransactionRunner => ({
      write: async (name, fn) => {
        await change();
        return transactions.write(name, fn);
      },
    });

    it("the birthday passes between the check and the change", async () => {
      clock.set(new Date("2030-08-01T23:59:59+03:00"));
      const runner = interrupted(() => {
        clock.set(new Date("2030-08-02T00:00:00+03:00"));
        return Promise.resolve();
      });
      await assertRefused(
        iida,
        () => patch("sanna", iida, { dateOfBirth: "2012-08-03" }, { runner }),
        404,
        "not_found",
      );
    });

    it("the link is revoked between the check and the change", async () => {
      await insertDelegation(db.pool(), link, ville, aino);
      const runner = interrupted(() => setDelegationStatus(db.pool(), aino, "revoked"));
      await db.pool().query("DELETE FROM delegations WHERE status = 'requested'");
      await assertRefused(
        aino,
        () => patch("ville", aino, { phone: "040 000 0002" }, { runner }),
        404,
        "not_found",
      );
    });

    it("an Administrator who loses the role between the check and the change", async () => {
      const role = () =>
        db
          .pool()
          .query("UPDATE federation_roles SET role = 'commission' WHERE account_id = $1", [
            accounts.kaisa,
          ]);
      await assertRefused(
        kasper,
        () => patch("kaisa", kasper, { dateOfBirth: "2008-11-22" }, { runner: interrupted(role) }),
        404,
        "not_found",
      );
      await db
        .pool()
        .query("UPDATE federation_roles SET role = 'administrator' WHERE account_id = $1", [
          accounts.kaisa,
        ]);
    });
  });

  describe("entering a missing date of birth (BR-ID-023)", () => {
    it("a guardian who enters an adult's date gets 204 and no longer sees the person", async () => {
      await setBirth(eetu, null);
      const saved = await patch("sanna", eetu, { dateOfBirth: "2000-03-14" });
      assert.equal(saved.status, 204);
      assert.equal(saved.headers.get("etag"), null);
      assert.equal(await saved.text(), "");
      assert.equal((await stored(eetu))["date_of_birth"], "2000-03-14");
      assert.deepEqual((await audits())[0]?.["before"], { dateOfBirth: null });
      await assertLooksUnknown("sanna", eetu);
    });

    it("the person enters it, and is then the age it gives", async () => {
      await setBirth(iida, null);
      const saved = await patch("iida", iida, { dateOfBirth: "2000-08-02" });
      assert.equal(saved.status, 200);
      const { fieldRights } = (await saved.json()) as PersonBody;
      assert.deepEqual(
        fieldRights.filter(({ canEdit }) => !canEdit).map(({ field }) => field),
        ["email"],
      );
    });
  });

  describe("avatar and public page visibility (BR-REC-007, BR-REC-010, BR-REC-022)", () => {
    const rightsOf = ({ fieldRights }: PersonBody) =>
      Object.fromEntries(
        fieldRights
          .filter(({ field }) => PUBLIC_PROFILE.includes(field))
          .map(({ field, reason }) => [field, reason]),
      );
    const both = { avatar: "fox", publicPageVisible: false };
    const refusedAsChild = ["/avatar guardian_only", "/publicPageVisible guardian_only"];

    /** Eetu's own login; removed again with its sessions. */
    async function withEetusLogin(run: () => Promise<void>) {
      const pool = db.pool();
      await pool.query(
        "INSERT INTO local_identities (id, email) VALUES ($1, 'eetu.lehtinen@example.com')",
        [accounts.eetu],
      );
      await pool.query(
        "INSERT INTO accounts (id, person_id, local_subject, status) VALUES ($1, $2, $1, 'active')",
        [accounts.eetu, eetu],
      );
      try {
        await run();
      } finally {
        await pool.query("DELETE FROM audit_entries");
        await pool.query("DELETE FROM sessions WHERE account_id = $1", [accounts.eetu]);
        await pool.query("DELETE FROM accounts WHERE id = $1", [accounts.eetu]);
        await pool.query("DELETE FROM local_identities WHERE id = $1", [accounts.eetu]);
      }
    }

    it("AC-REC-007: the chosen avatar has the belt of the grade, now and after it changes", async () => {
      const before = await get("iida", iida);
      assert.deepEqual([before["avatar"], before["avatarBelt"]], [null, "green"]);

      const saved = await patch("iida", iida, { avatar: "fox" });
      assert.equal(saved.status, 200);
      const chosen = (await saved.json()) as PersonBody;
      assert.deepEqual([chosen["avatar"], chosen["avatarBelt"]], ["fox", "green"]);
      assert.equal((await stored(iida))["profile_picture_key"], "avatar:fox");
      assert.equal(chosen["judoGrade"], "kyu3");

      for (const [judoGrade, belt] of [
        ["kyu2", "blue"],
        [null, "white"],
      ] as const) {
        assert.equal((await patch("sanna", iida, { judoGrade })).status, 200);
        const person = await get("iida", iida);
        assert.deepEqual([person["avatar"], person["avatarBelt"]], ["fox", belt]);
      }

      assert.equal((await patch("iida", iida, { avatar: null })).status, 200);
      assert.equal((await get("iida", iida))["avatar"], null);
      assert.equal((await stored(iida))["profile_picture_key"], null);
    });

    it("AC-REC-007: every avatar can be chosen; an unknown one or a belt is refused with 422", async () => {
      for (const avatar of ["gi", "short-hair", "ponytail", "fox", "bear"]) {
        assert.equal((await patch("iida", iida, { avatar })).status, 200, avatar);
        assert.equal((await get("iida", iida))["avatar"], avatar);
      }
      for (const avatar of ["cat", "fox-green", "fox:green", "avatar:fox", "green", "", 1])
        await assertRefused(iida, () => patch("iida", iida, { avatar }), 422, "validation_failed", [
          "/avatar invalid_value",
        ]);
      await assertRefused(
        iida,
        () => patch("iida", iida, { avatar: "fox", avatarBelt: "black" }),
        422,
        "unknown_field",
        ["/avatarBelt unknown_field"],
      );
    });

    it("AC-REC-008: a child under 13 with a login can't change them, a guardian can", async () => {
      await withEetusLogin(async () => {
        assert.deepEqual(rightsOf(await get("eetu", eetu)), {
          avatar: "guardian_only",
          publicPageVisible: "guardian_only",
        });
        for (const [field, value] of Object.entries(both))
          await assertRefused(
            eetu,
            // With a field he may change: nothing is saved.
            () => patch("eetu", eetu, { [field]: value, phone: "040 000 0002" }),
            403,
            "forbidden",
            [`/${field} guardian_only`],
          );

        const saved = await patch("sanna", eetu, both);
        assert.equal(saved.status, 200);
        const person = await get("eetu", eetu);
        assert.deepEqual([person["avatar"], person["publicPageVisible"]], ["fox", false]);
        // Not even back to the start.
        await assertRefused(
          eetu,
          () => patch("eetu", eetu, { avatar: null, publicPageVisible: true }),
          403,
          "forbidden",
          refusedAsChild,
        );
      });
    });

    it("BR-ADM-009: nor can a child under 13 who is an Administrator, on his own record", async () => {
      await withEetusLogin(() =>
        asAdministrator("eetu", async () => {
          await assertRefused(
            eetu,
            () => patch("eetu", eetu, both),
            403,
            "forbidden",
            refusedAsChild,
          );
          assert.equal((await patch("eetu", iida, both)).status, 200);
        }),
      );
    });

    it("AC-REC-008: a Club Representative can change neither", async () => {
      // Saga's guardian has blocked the club's representatives: she looks unknown.
      await assertRefused(saga, () => patch("mikko", saga, both), 404, "not_found");
      const { rows } = await db
        .pool()
        .query<Record<string, unknown>>("DELETE FROM person_club_blocks RETURNING *");
      try {
        assert.deepEqual(rightsOf(await get("mikko", saga)), {
          avatar: "not_allowed",
          publicPageVisible: "not_allowed",
        });
        for (const [field, value] of Object.entries(both))
          await assertRefused(
            saga,
            () => patch("mikko", saga, { [field]: value }),
            403,
            "forbidden",
          );
      } finally {
        for (const row of rows) {
          const columns = Object.keys(row);
          await db.pool().query(
            `INSERT INTO person_club_blocks (${columns.join(", ")})
             VALUES (${columns.map((_, index) => `$${String(index + 1)}`).join(", ")})`,
            Object.values(row),
          );
        }
      }
      assert.equal((await patch("nina", saga, both)).status, 200);
    });

    const birthdays: [string, string, string, string][] = [
      ["an ordinary day", "2013-11-22", "2026-11-21T23:59:59+02:00", "2026-11-22T00:00:00+02:00"],
      // Q42: 28 February in a common year.
      ["29 February", "2016-02-29", "2029-02-27T23:59:59+02:00", "2029-02-28T00:00:00+02:00"],
    ];
    for (const [title, birth, dayBefore, birthday] of birthdays)
      it(`AC-REC-008: the 13th birthday decides, at 00:00 Finnish time: ${title}`, async () => {
        await setBirth(iida, birth);
        clock.set(new Date(dayBefore));
        assert.deepEqual(rightsOf(await get("iida", iida)), {
          avatar: "guardian_only",
          publicPageVisible: "guardian_only",
        });
        await assertRefused(
          iida,
          () => patch("iida", iida, both),
          403,
          "forbidden",
          refusedAsChild,
        );
        assert.equal((await patch("sanna", iida, { avatar: "bear" })).status, 200);

        clock.set(new Date(birthday));
        assert.deepEqual(rightsOf(await get("iida", iida)), {
          avatar: null,
          publicPageVisible: null,
        });
        assert.equal((await patch("iida", iida, both)).status, 200);
        // From 13 to 17 the guardian still may, and the latest change applies.
        assert.equal((await patch("sanna", iida, { publicPageVisible: true })).status, 200);
        assert.equal((await get("iida", iida))["publicPageVisible"], true);
      });

    it("AC-REC-008: without a date of birth the person counts as under 13", async () => {
      await setBirth(iida, null);
      await assertRefused(iida, () => patch("iida", iida, both), 403, "forbidden", refusedAsChild);
      // Entering the date in the same request doesn't help: the rights are those before it.
      await assertRefused(
        iida,
        () => patch("iida", iida, { ...both, dateOfBirth: "2000-08-02" }),
        403,
        "forbidden",
        refusedAsChild,
      );
      assert.equal((await patch("sanna", iida, both)).status, 200);
      assert.equal((await patch("kaisa", iida, { avatar: null })).status, 200);
    });

    it("hard rule 4: only an active guardian link gives the right", async () => {
      const pool = db.pool();
      for (const status of ["requested", "rejected", "revoked", "expired"] as const) {
        await insertDelegation(pool, link, ville, eetu, { status });
        await assertRefused(eetu, () => patch("ville", eetu, both), 404, "not_found");
        await pool.query("DELETE FROM delegations WHERE id = $1", [link]);
      }
      // A coach's and a trusted helper's link gives nothing until they are built (Q135).
      for (const type of ["coach", "trusted_helper"] as const) {
        await insertDelegation(pool, link, ville, eetu, { type });
        await assertRefused(eetu, () => patch("ville", eetu, both), 404, "not_found");
        await pool.query("DELETE FROM delegations WHERE id = $1", [link]);
      }
      await insertDelegation(pool, link, ville, eetu);
      assert.equal((await patch("ville", eetu, both)).status, 200);
    });

    it("audits what changed as person_changed, and logs no values", async () => {
      assert.equal((await patch("kaisa", eetu, both)).status, 200);
      assert.equal((await patch("sanna", eetu, { avatar: "fox", phone: null })).status, 200);
      assert.deepEqual(await audits(), [
        {
          actor: accounts.kaisa,
          person: eetu,
          via: "administrator",
          action: "person_changed",
          type: "person",
          id: eetu,
          before: { avatar: null, publicPageVisible: true },
          after: { avatar: "fox", publicPageVisible: false },
        },
      ]);
      assert.doesNotMatch(logs.join("\n"), /fox|Lehtinen/);
    });

    it("needs the current version, as every change does", async () => {
      const missing = await call("sanna", "PATCH", eetu, { body: both });
      await assertProblem(missing, 400, "if_match_required");
      await assertRefused(
        eetu,
        () => patch("sanna", eetu, both, { ifMatch: '"1"' }),
        412,
        "version_mismatch",
      );
    });
  });
});
