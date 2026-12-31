// createEntries on the seeded database, through the real sign-in and authorization layer.
// "Today" is 22.11.2026. The changes to persons, limits and extra fields exist only in the test
// database (specs/sample-data.md §2.4).
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { afterEach, before, beforeEach, describe, it } from "node:test";
import {
  createTransactionRunner,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type RetryInfo,
  type TransactionRunner,
} from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import type { NotificationMessage } from "../../src/notifications/message.ts";
import { createNotifications } from "../../src/notifications/service.ts";
import { routes } from "../../src/routes/index.ts";
import { recordsByRecipient } from "../notices.ts";
import { testIntegrations } from "../services.ts";
import { insertDelegation } from "../delegation-rows.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const TODAY = new Date("2026-11-22T10:00:00+02:00");
const clock = testClock(TODAY);

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const account = {
  sanna: id(4100),
  iida: id(4102),
  mikko: id(4103),
  aino: id(4104),
  jari: id(4105),
  leena: id(4106),
  kaisa: id(4108),
  ville: id(4111),
  juha: id(4114),
};
const person = {
  sanna: id(4000),
  eetu: id(4001),
  iida: id(4002),
  mikko: id(4003),
  aino: id(4004),
  jari: id(4005),
  onni: id(4017),
  veeti: id(4018),
  elias: id(4020),
  aatu: id(4022),
  kasper: id(4023),
  lauri: id(4024),
  sofia: id(4027),
  topias: id(4029),
  saga: id(4030),
};
const club = { turku: id(1131), tampere: id(1122), jukara: id(1134) };
const TALVIJUDO = id(202);
const POHJOINEN = id(204);
const ESPOO_DRAFT = id(205);
const SM = id(206);
const category = {
  M: id(40201),
  M21: id(40202),
  P15: id(40204),
  P13: id(40205),
  P11: id(40206),
  T18: id(40209),
  T15: id(40210),
};
const CONTACT = "koti@example.com";

interface Item {
  index: number;
  outcome: "succeeded" | "failed";
  id?: string;
  status?: string;
  queuePosition?: number | null;
  warnings?: { code: string; params?: Record<string, unknown> }[];
  problem?: {
    status: number;
    code: string;
    errors?: { pointer: string; code: string; params?: Record<string, unknown> }[];
  };
}

let identity: LocalIdentity;
let transactions: TransactionRunner;
let logs: string[] = [];
let sent: NotificationMessage[][] = [];

interface Send {
  competitionId?: string;
  query?: string;
  key?: string | null;
  runner?: TransactionRunner;
}
async function post(accountId: string, body: unknown, options: Send = {}) {
  const { competitionId = TALVIJUDO, query = "", key = randomUUID(), runner } = options;
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      notifications: createNotifications({
        clock,
        delivery: {
          enqueue: (_tx, _event, messages) => {
            sent.push([...messages]);
            return Promise.resolve();
          },
        },
      }),
      clock,
      db: db.pool(),
      identity,
      transactions: runner ?? transactions,
    },
    logSink: (line) => logs.push(line),
  });
  const { accessToken } = await identity.signInAccount(accountId);
  return app.request(`/api/v1/competitions/${competitionId}/entries${query}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
      ...(key === null ? {} : { "idempotency-key": key }),
    },
    body: JSON.stringify(body),
  });
}
/** One item's results; the request itself must succeed. */
async function register(accountId: string, entries: unknown[], options: Send = {}) {
  const response = await post(accountId, { entries }, options);
  const text = await response.text();
  assert.equal(response.status, 200, text);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const { results } = JSON.parse(text) as { results: Item[] };
  assert.deepEqual(
    results.map(({ index }) => index),
    entries.map((_, index) => index),
  );
  return results;
}
async function registerOne(accountId: string, entry: unknown, options: Send = {}) {
  const [result] = await register(accountId, [entry], options);
  assert.ok(result);
  return result;
}
async function code(response: Response) {
  return [response.status, ((await response.json()) as { code: string }).code];
}
const outcome = ({ outcome: result, status, problem }: Item) =>
  result === "succeeded" ? status : `${String(problem?.status)} ${String(problem?.code)}`;

const entry = (
  personId: string,
  categoryId: string,
  weightClass: string,
  clubId: string | null,
  extra: Record<string, unknown> = {},
) => ({ personId, categoryId, weightClass, clubId, contactEmail: CONTACT, ...extra });
const eetu = (extra = {}) => entry(person.eetu, category.P11, "-30", club.jukara, extra);
const iida = (extra = {}) => entry(person.iida, category.T15, "-44", club.jukara, extra);
const kasper = (extra = {}) => entry(person.kasper, category.M21, "-73", club.tampere, extra);
const lauri = (extra = {}) => entry(person.lauri, category.M, "-81", club.tampere, extra);

async function query<Row extends Record<string, unknown>>(text: string, values: unknown[] = []) {
  return (await db.pool().query<Row>(text, values)).rows;
}
async function counts(competitionId = TALVIJUDO) {
  const [row] = await query<{ competition: number; categories: number; version: Date }>(
    `SELECT registered_count AS competition, updated_at AS version,
            (SELECT sum(registered_count)::int FROM categories WHERE competition_id = c.id) AS categories
       FROM competitions c WHERE id = $1`,
    [competitionId],
  );
  assert.ok(row);
  return row;
}
/** The entries made by the tests: the seeded ones have IDs in the sample range. */
const saved = () =>
  query<Record<string, unknown>>(
    `SELECT e.*, p.person_id, p.position, p.club_id_snapshot, p.grade_snapshot, p.license_status
       FROM entries e JOIN entry_participants p ON p.entry_id = e.id
      WHERE e.id > $1 ORDER BY e.id`,
    [id(999999)],
  );
const limit = (competitionId: string, value: number) =>
  query("UPDATE competitions SET max_entries = $2 WHERE id = $1", [competitionId, value]);

/** Both transactions take their snapshot, on separate connections, before either writes. */
function race(competitionId: string, retries: RetryInfo[]): TransactionRunner {
  const runner = createTransactionRunner(db.pool(), { onRetry: (info) => retries.push(info) });
  const ready = Promise.withResolvers<undefined>();
  let started = 0;
  return {
    write: (name, change) =>
      runner.write(name, async (tx) => {
        if (started < 2) {
          await tx.query("SELECT id FROM competitions WHERE id = $1", [competitionId]);
          if (++started === 2) ready.resolve(undefined);
          await ready.promise;
        }
        return change(tx);
      }),
  };
}

describe("createEntries", () => {
  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    // Kasper and Leevi are registered in the seed for the organizers' list (sample-data.md §2.6);
    // here Mikko registers them.
    for (const [table, first, last] of [
      ["entry_participants", 4814, 4815],
      ["entries", 4714, 4715],
    ] as const)
      await query(`DELETE FROM ${table} WHERE id IN ($1, $2)`, [id(first), id(last)]);
    identity = await localIdentity(clock, transactions);
    await query("UPDATE accounts SET persona_shortcut = true WHERE id = $1", [account.juha]);
  });
  beforeEach(() => {
    clock.set(TODAY);
    logs = [];
    sent = [];
  });
  afterEach(async () => {
    const audits = await query<{ after: string }>(
      "SELECT after FROM audit_entries WHERE entity_type = 'entry'",
    );
    const results = await query<{ request_body: string; response_body: string }>(
      "SELECT request_body, response_body FROM competition_creation_results",
    );
    // Hard rule 2: identifiers and codes only.
    const personal = /@|040 000|koti|Sanna|Lehtinen|Eetu|Iida|Aino|Mikko|Kasper|Ojala|Onni|maybe/;
    assert.ok(logs.length > 0);
    assert.doesNotMatch(logs.join("\n"), personal);
    assert.doesNotMatch(JSON.stringify(audits), personal);
    assert.doesNotMatch(JSON.stringify(results), personal);
    // The cached counts always match the entries that were added.
    for (const [competitionId, seeded] of [
      [TALVIJUDO, 231],
      [POHJOINEN, 180],
    ] as const) {
      const added = (await saved()).filter(
        (row) => row["competition_id"] === competitionId && row["status"] === "registered",
      ).length;
      const { competition, categories } = await counts(competitionId);
      assert.deepEqual([competition, categories], [seeded + added, seeded + added]);
    }

    for (const table of ["entry_participants", "entry_extra_values"])
      await query(`DELETE FROM ${table} WHERE entry_id > $1`, [id(999999)]);
    await query("DELETE FROM entries WHERE id > $1", [id(999999)]);
    await query("DELETE FROM audit_entries WHERE entity_type = 'entry'");
    await query("DELETE FROM competition_creation_results");
    await query("DELETE FROM extra_field_definitions WHERE competition_id = $1", [TALVIJUDO]);
    await query("DELETE FROM delegations WHERE id >= $1", [id(4690)]);
    await query("UPDATE competitions SET registered_count = 231, max_entries = 250 WHERE id = $1", [
      TALVIJUDO,
    ]);
    await query(
      `UPDATE categories c SET max_entries = NULL, registered_count =
              (CASE code WHEN 'M' THEN 22 WHEN 'M21' THEN 18 WHEN 'P18' THEN 26 WHEN 'P15' THEN 34
                         WHEN 'P13' THEN 32 WHEN 'P11' THEN 30 WHEN 'N' THEN 9 WHEN 'N21' THEN 8
                         WHEN 'T18' THEN 12 WHEN 'T15' THEN 18 WHEN 'T13' THEN 12 ELSE 10 END)
        WHERE competition_id = $1`,
      [TALVIJUDO],
    );
  });

  describe("who may be registered", () => {
    it("AC-REG-001: Sanna can't register Aino, who answers like a person who doesn't exist", async () => {
      const results = await register(account.sanna, [
        entry(person.aino, category.T18, "-57", null),
        entry(id(4999), category.T18, "-57", null),
      ]);
      const [hidden, missing] = results.map((result) => ({ ...result, index: undefined }));
      assert.equal(hidden?.problem?.status, 404);
      assert.equal(hidden.problem.code, "not_found");
      assert.deepEqual(hidden, missing);
      assert.deepEqual(await saved(), []);
      assert.deepEqual(sent, []);
    });

    it("AC-REG-001: a hidden person's entries and eligibility are not told either", async () => {
      // Sofia is already in T15, and Aino is a woman.
      const results = await register(account.sanna, [
        entry(person.sofia, category.T15, "-48", club.tampere),
        entry(person.aino, category.M, "-81", club.turku),
      ]);
      assert.deepEqual(results.map(outcome), ["404 not_found", "404 not_found"]);
    });

    it("AC-AUTH-005: Mikko can register neither Topias nor Saga, and the others succeed", async () => {
      const results = await register(account.mikko, [
        entry(person.topias, category.P13, "-46", club.tampere),
        lauri(),
        entry(person.saga, category.T15, "-48", club.tampere),
      ]);
      assert.deepEqual(results.map(outcome), ["404 not_found", "registered", "404 not_found"]);
      assert.deepEqual(
        (await saved()).map((row) => row["person_id"]),
        [person.lauri],
      );
    });

    it("AC-AUTH-001: Sanna registers Eetu as his guardian", async () => {
      assert.equal(outcome(await registerOne(account.sanna, eetu())), "registered");
      const [row] = await saved();
      assert.equal(row?.["registered_via"], "guardian");
      assert.equal(row["registered_by_account_id"], account.sanna);
    });

    it("AC-AUTH-004: Mikko registers Elias as a Club Representative", async () => {
      const elias = entry(person.elias, category.P15, "-50", club.tampere);
      assert.equal(outcome(await registerOne(account.mikko, elias)), "registered");
      assert.equal((await saved())[0]?.["registered_via"], "club_representative");
    });

    it("BR-AUTH-008: Ville can't register Aatu from his 18th birthday, although the link is active", async () => {
      await insertDelegation(db.pool(), id(4690), id(4011), person.aatu);
      // Pohjoisen Judokisat is open on both days.
      const aatu = entry(person.aatu, id(40402), "-73", club.tampere);
      clock.set(new Date("2026-12-12T00:00:00+02:00"));
      const options = { competitionId: POHJOINEN };
      assert.equal(outcome(await registerOne(account.ville, aatu, options)), "404 not_found");
      clock.set(new Date("2026-12-11T23:59:59+02:00"));
      assert.equal(outcome(await registerOne(account.ville, aatu, options)), "waitlisted");
    });

    for (const status of ["requested", "rejected", "revoked", "expired"] as const) {
      it(`BR-AUTH-007: a ${status} guardian link gives nothing`, async () => {
        await insertDelegation(db.pool(), id(4690), id(4011), person.aatu, { status });
        const aatu = entry(person.aatu, category.M21, "-73", null);
        assert.equal(outcome(await registerOne(account.ville, aatu)), "404 not_found");
      });
    }

    it("BR-REG-001: an Administrator may register anyone, a Competition Manager only in their own competition", async () => {
      assert.equal(outcome(await registerOne(account.kaisa, lauri())), "registered");
      assert.equal((await saved())[0]?.["registered_via"], "staff");
      assert.equal(outcome(await registerOne(account.leena, eetu())), "404 not_found");
    });

    it("answers 401 to a visitor and 404 to nobody's competition before reading the body", async () => {
      const app = createApp({
        routes,
        services: { ...testIntegrations(clock), clock, db: db.pool(), identity, transactions },
        logSink: (line) => logs.push(line),
      });
      const address = `/api/v1/competitions/${TALVIJUDO}/entries`;
      const response = await app.request(address, { method: "POST" });
      assert.equal(response.status, 401);
      for (const competitionId of [id(299), "not-an-id"])
        assert.deepEqual(await code(await post(account.kaisa, {}, { competitionId })), [
          404,
          "not_found",
        ]);
    });
  });

  it("AC-PRV-005: a registration request's log lines contain only IDs, codes and the outcome", async () => {
    const sent = { entries: [eetu({ contactPhone: "040 000 0001" })] };
    const failing: TransactionRunner = {
      write: () => Promise.reject(new TypeError(`duplicate key: Eetu Lehtinen, ${CONTACT}`)),
    };
    const statuses = [
      await post(account.sanna, sent),
      // Refused: nobody Jari may register, and not a date of birth where a category goes.
      await post(account.jari, sent),
      await post(account.sanna, { entries: [eetu({ categoryId: "14.3.2017" })] }),
      await post(account.sanna, { entries: "Eetu Lehtinen" }),
      await post(account.sanna, sent, { runner: failing }),
    ].map((response) => response.status);
    assert.deepEqual(statuses, [200, 200, 200, 422, 500]);

    const lines = logs.map((line) => JSON.parse(line) as Record<string, unknown>);
    assert.deepEqual(
      lines.filter(({ event }) => event === "api.response").map(({ status }) => status),
      statuses,
    );
    const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
    const allowed: Record<string, RegExp> = {
      time: /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/,
      level: /^(info|error)$/,
      event: /^api\.(response|unhandled_error)$/,
      requestId: uuid,
      accountId: uuid,
      status: /^\d{3}$/,
      errorType: /^TypeError$/,
      errorAt: /^[\w.-]+:\d+:\d+$/,
    };
    for (const line of lines)
      for (const [key, value] of Object.entries(line))
        assert.match(String(value), allowed[key] ?? /^(?!)/, `${key} in ${JSON.stringify(line)}`);
    // The IDs are random and could hold "2017" (#501). Each is a UUID, as checked above.
    const rest = lines.map((line) =>
      Object.entries(line).filter(([key]) => key !== "requestId" && key !== "accountId"),
    );
    assert.doesNotMatch(JSON.stringify(rest), /Eetu|Lehtinen|Jukara|2017|@|040 000/);
  });

  describe("AC-REG-002 — The registration window", () => {
    it("AC-REG-002: before registration opens the request is refused with 409", async () => {
      const response = await post(account.iida, { entries: [iida()] }, { competitionId: SM });
      assert.deepEqual(await code(response), [409, "registration_not_open"]);
    });

    it("AC-REG-002: a draft competition is 404, for its manager too", async () => {
      for (const caller of [account.sanna, account.leena, account.kaisa])
        assert.deepEqual(
          await code(await post(caller, { entries: [eetu()] }, { competitionId: ESPOO_DRAFT })),
          [404, "not_found"],
        );
    });

    it("AC-REG-002: the closing minute is open, the next is closed, also for staff and dry runs", async () => {
      clock.set(new Date("2026-12-01T23:59:59.5+02:00"));
      assert.equal(outcome(await registerOne(account.sanna, eetu())), "registered");
      clock.set(new Date("2026-12-02T00:00:00+02:00"));
      for (const caller of [account.sanna, account.kaisa])
        for (const query of ["", "?dryRun=true"])
          assert.deepEqual(await code(await post(caller, { entries: [iida()] }, { query })), [
            409,
            "registration_not_open",
          ]);
    });
  });

  describe("what is saved", () => {
    it("AC-REG-003: Sanna registers both children, with one summary to her", async () => {
      const { version } = await counts();
      const results = await register(account.sanna, [
        eetu({ contactEmail: " sanna.lehtinen@example.com ", contactPhone: "040 000 0001" }),
        iida({ contactEmail: "iida.lehtinen@example.com" }),
      ]);
      assert.deepEqual(results.map(outcome), ["registered", "registered"]);
      const rows = await saved();
      const common = {
        competition_id: TALVIJUDO,
        status: "registered",
        club_id: club.jukara,
        club_id_snapshot: club.jukara,
        waitlisted_at: null,
        over_capacity: false,
        position: 1,
        license_status: "unchecked",
        created_at: TODAY,
        updated_at: TODAY,
      };
      const expected = [
        {
          ...common,
          id: results[0]?.id,
          person_id: person.eetu,
          category_id: category.P11,
          weight_class: "-30",
          grade_snapshot: "kyu6",
          contact_email: "sanna.lehtinen@example.com",
          contact_phone: "040 000 0001",
        },
        {
          ...common,
          id: results[1]?.id,
          person_id: person.iida,
          category_id: category.T15,
          weight_class: "-44",
          grade_snapshot: "kyu3",
          contact_email: "iida.lehtinen@example.com",
          contact_phone: null,
        },
      ];
      assert.equal(rows.length, 2);
      rows.forEach((row, index) => {
        assert.partialDeepStrictEqual(row, expected[index]);
      });
      // Registering is no edit of the competition: its managers' versions stay valid.
      assert.deepEqual((await counts()).version, version);

      const [first, second] = results.map((result) => result.id ?? "");
      assert.equal(sent.length, 1);
      assert.deepEqual(
        recordsByRecipient(sent[0] ?? [], (records) => records),
        {
          [`account:${account.sanna}`]: { createdEntryId: [first, second] },
          [`account:${account.iida}`]: { createdEntryId: [second] },
        },
      );
      const audits = await query<Record<string, unknown>>(
        "SELECT * FROM audit_entries WHERE entity_type = 'entry' ORDER BY id",
      );
      assert.equal(audits.length, 2);
      const { after, ...audit } = audits[0] ?? {};
      assert.partialDeepStrictEqual(audit, {
        action: "entry_created",
        entity_id: first,
        actor_account_id: account.sanna,
        on_behalf_of_person_id: person.eetu,
        via: "guardian",
        before: null,
      });
      assert.deepEqual(JSON.parse(String(after)), {
        competitionId: TALVIJUDO,
        personId: person.eetu,
        categoryId: category.P11,
        weightClass: "-30",
        status: "registered",
        clubId: club.jukara,
      });
    });

    it("AC-REG-004: a new person described in the item is refused, whatever else it has", async () => {
      const max = { firstName: "Max", lastName: "Holmberg" };
      const results = await register(account.sanna, [
        { newPerson: max, categoryId: category.P11 },
        { ...eetu(), personId: null, ...max },
        {},
        eetu(),
      ]);
      assert.deepEqual(results.map(outcome), [
        "422 person_required",
        "422 person_required",
        "422 person_required",
        "registered",
      ]);
      assert.deepEqual(await query("SELECT 1 FROM persons WHERE last_name = 'Holmberg'"), []);
    });

    it("AC-REG-005: Topias competes for a club that he has asked to join, not for another", async () => {
      const topias = (clubId: string | null) => entry(person.topias, category.P13, "-46", clubId);
      assert.equal(
        outcome(await registerOne(account.juha, topias(club.turku))),
        "422 club_not_a_membership",
      );
      assert.equal(outcome(await registerOne(account.juha, topias(club.tampere))), "registered");
      const [row] = await saved();
      assert.equal(row?.["club_id"], club.tampere);
      assert.equal(row["club_id_snapshot"], club.tampere);
    });

    it("AC-REG-005: a Club Representative's entry is for their own club; others may name none", async () => {
      assert.equal(
        outcome(await registerOne(account.mikko, lauri({ clubId: null }))),
        "422 club_not_a_membership",
      );
      assert.equal(outcome(await registerOne(account.sanna, eetu({ clubId: null }))), "registered");
      assert.equal((await saved())[0]?.["club_id"], null);
    });

    it("AC-REG-010: Aino registers herself; without a contact email the item is refused", async () => {
      const aino = entry(person.aino, category.T18, "-57", null);
      const withoutEmail = { ...aino, contactEmail: undefined };
      const onni = { ...withoutEmail, personId: person.onni };
      for (const [caller, sentItem, issue] of [
        [account.aino, withoutEmail, "required"],
        [account.aino, { ...aino, contactEmail: "  " }, "required"],
        [account.aino, { ...aino, contactEmail: "aino" }, "invalid_email"],
        [account.mikko, onni, "required"],
      ] as const) {
        const result = await registerOne(caller, sentItem);
        assert.equal(outcome(result), "422 validation_failed");
        assert.deepEqual(result.problem?.errors, [
          { pointer: "/entries/0/contactEmail", code: issue },
        ]);
      }
      assert.equal(outcome(await registerOne(account.aino, aino)), "registered");
      assert.equal((await saved())[0]?.["registered_via"], "self");
    });
  });

  describe("eligibility", () => {
    it("AC-REG-006: Onni without a date of birth is registered and flagged, with no acceptance", async () => {
      const birth = "UPDATE persons SET date_of_birth = $2 WHERE id = $1";
      await query(birth, [person.onni, null]);
      try {
        const onni = entry(person.onni, category.P11, "-34", club.tampere);
        const result = await registerOne(account.mikko, onni);
        assert.equal(outcome(result), "registered");
        assert.deepEqual(result.warnings, [{ code: "date_of_birth_missing" }]);
      } finally {
        await query(birth, [person.onni, "2016-02-18"]);
      }
    });

    it("AC-REG-007: Kasper in M21 needs an accepted warning, which says the minimum age", async () => {
      const refused = await registerOne(account.mikko, kasper());
      assert.equal(outcome(refused), "422 eligibility_warning");
      const warnings = [{ code: "age_ineligible", params: { minAge: 18, maxAge: 21, year: 2026 } }];
      assert.deepEqual(refused.warnings, warnings);
      assert.deepEqual(await saved(), []);
      const accepted = await registerOne(account.mikko, kasper({ acceptWarnings: true }));
      assert.equal(outcome(accepted), "registered");
      assert.deepEqual(accepted.warnings, warnings);
    });

    it("AC-API-001: a dry run returns the warning and saves nothing; the real request keeps it", async () => {
      const before = await counts();
      const options = { query: "?dryRun=true", key: null };
      const dry = await registerOne(account.mikko, kasper(), options);
      assert.deepEqual(dry, {
        index: 0,
        outcome: "succeeded",
        status: "registered",
        queuePosition: null,
        warnings: [{ code: "age_ineligible", params: { minAge: 18, maxAge: 21, year: 2026 } }],
      });
      assert.deepEqual(await saved(), []);
      assert.deepEqual(await counts(), before);
      assert.deepEqual(sent, []);
      assert.deepEqual(await query("SELECT 1 FROM competition_creation_results"), []);
      assert.deepEqual(await query("SELECT 1 FROM audit_entries WHERE entity_type = 'entry'"), []);
      const real = await registerOne(account.mikko, kasper({ acceptWarnings: true }));
      assert.deepEqual(real, { ...dry, id: real.id });
      assert.equal((await saved()).length, 1);
    });
  });

  describe("AC-REG-009 — One entry per category", () => {
    it("AC-REG-009: Sofia can't enter T15 twice, but may enter T18 too", async () => {
      const sofia = (categoryId: string, weightClass: string) =>
        entry(person.sofia, categoryId, weightClass, club.tampere);
      assert.equal(
        outcome(await registerOne(account.mikko, sofia(category.T15, "-52"))),
        "409 already_entered",
      );
      const [first, second] = await register(account.mikko, [
        sofia(category.T18, "-48"),
        // Also twice in the same batch.
        sofia(category.T18, "-52"),
      ]);
      assert.ok(first && second);
      assert.equal(outcome(first), "registered");
      assert.equal(outcome(second), "409 already_entered");
      const entries = await query(
        `SELECT 1 FROM entries e JOIN entry_participants p ON p.entry_id = e.id
          WHERE p.person_id = $1 AND e.competition_id = $2`,
        [person.sofia, TALVIJUDO],
      );
      assert.equal(entries.length, 2);
    });

    it("AC-REG-009: a withdrawn entry doesn't count", async () => {
      await registerOne(account.sanna, eetu());
      await query("UPDATE entries SET status = 'withdrawn' WHERE id > $1", [id(999999)]);
      await query("UPDATE competitions SET registered_count = 231 WHERE id = $1", [TALVIJUDO]);
      await query("UPDATE categories SET registered_count = 30 WHERE id = $1", [category.P11]);
      assert.equal(outcome(await registerOne(account.sanna, eetu())), "registered");
    });

    for (const [name, competitionId, categoryId, status] of [
      ["registered", TALVIJUDO, category.M, "registered"],
      ["waitlisted", POHJOINEN, id(40401), "waitlisted"],
    ] as const) {
      it(`AC-REG-009: two simultaneous requests enter Lauri once, ${name}`, async () => {
        const retries: RetryInfo[] = [];
        const runner = race(competitionId, retries);
        const item = lauri({ categoryId });
        // By his club's representative and by an Administrator.
        const results = await Promise.all(
          [account.mikko, account.kaisa].map((caller) =>
            registerOne(caller, item, { competitionId, runner }),
          ),
        );
        assert.deepEqual(results.map(outcome).sort(), ["409 already_entered", status]);
        assert.equal((await saved()).length, 1);
        assert.equal(retries.length, 1);
      });
    }
  });

  describe("AC-REG-011 — Required extra fields", () => {
    beforeEach(async () => {
      await query(
        `INSERT INTO extra_field_definitions
           (id, competition_id, key, label_fi, label_en, type, options, required, position,
            created_at, updated_at)
         VALUES ($1, $2, 'training_camp', 'Training camp', NULL, 'select', $3, true, 1, $4, $4),
                ($5, $2, 'note', 'Note', NULL, 'text', NULL, false, 2, $4, $4)`,
        [
          id(4890),
          TALVIJUDO,
          JSON.stringify(["yes", "no"].map((fi) => ({ fi, en: null }))),
          TODAY,
          id(4891),
        ],
      );
    });
    const camp = (value: unknown) => ({ extraValues: [{ key: "training_camp", value }] });

    it('AC-REG-011: "maybe" is refused, naming the field', async () => {
      const result = await registerOne(account.sanna, eetu(camp("maybe")));
      assert.equal(outcome(result), "422 validation_failed");
      assert.deepEqual(result.problem?.errors, [
        {
          pointer: "/entries/0/extraValues/0",
          code: "invalid_value",
          params: { field: "training_camp" },
        },
      ]);
    });

    it("AC-REG-011: a missing value is refused, except from staff, who get a warning", async () => {
      const refused = await registerOne(account.sanna, eetu());
      assert.deepEqual(refused.problem?.errors, [
        {
          pointer: "/entries/0/extraValues",
          code: "required",
          params: { field: "training_camp" },
        },
      ]);
      const byStaff = await registerOne(account.kaisa, eetu());
      assert.equal(outcome(byStaff), "registered");
      assert.deepEqual(byStaff.warnings, [
        { code: "extra_missing", params: { field: "training_camp" } },
      ]);
    });

    it("AC-REG-011: an unknown key is refused without repeating it", async () => {
      const extraValues = [
        { key: "training_camp", value: "no" },
        { key: "koti", value: "yes" },
      ];
      const result = await registerOne(account.sanna, eetu({ extraValues }));
      assert.deepEqual(result.problem?.errors, [
        { pointer: "/entries/0/extraValues/1", code: "invalid_value" },
      ]);
    });

    it("AC-REG-011: the values are saved with the entry, blank text is not", async () => {
      const extraValues = [
        { key: "training_camp", value: "yes" },
        { key: "note", value: " " },
      ];
      const result = await registerOne(account.sanna, eetu({ extraValues }));
      assert.deepEqual(
        await query(
          "SELECT extra_field_definition_id, value FROM entry_extra_values WHERE entry_id = $1",
          [result.id],
        ),
        [{ extra_field_definition_id: id(4890), value: "yes" }],
      );
    });
  });

  describe("AC-REG-012 — The last place", () => {
    it("AC-REG-012: of two simultaneous requests one gets the last place", async () => {
      await limit(TALVIJUDO, 232);
      const retries: RetryInfo[] = [];
      const runner = race(TALVIJUDO, retries);
      const results = await Promise.all([
        registerOne(account.sanna, eetu(), { runner }),
        registerOne(account.mikko, lauri(), { runner }),
      ]);
      assert.deepEqual(results.map(outcome).sort(), ["registered", "waitlisted"]);
      assert.equal((await counts()).competition, 232);
      assert.deepEqual(retries, [
        { name: "entry.create", attempt: 1, code: "40001", forced: false },
      ]);
    });

    it("AC-REG-012: within a batch the first item gets the last place", async () => {
      await limit(TALVIJUDO, 232);
      const results = await register(account.sanna, [eetu(), iida()]);
      assert.deepEqual(
        results.map(({ status, queuePosition }) => [status, queuePosition]),
        [
          ["registered", null],
          ["waitlisted", 1],
        ],
      );
      const [, second] = await saved();
      assert.deepEqual(second?.["waitlisted_at"], TODAY);
    });

    it("BR-REG-013: a full category puts only its own entries on the waiting list", async () => {
      await query("UPDATE categories SET max_entries = 30 WHERE id = $1", [category.P11]);
      const results = await register(account.sanna, [eetu(), iida()]);
      assert.deepEqual(results.map(outcome), ["waitlisted", "registered"]);
    });

    it("BR-REG-016: a full competition continues its waiting list of 6", async () => {
      const options = { competitionId: POHJOINEN };
      const items = [eetu({ categoryId: id(40406) }), entry(person.sanna, id(40407), "-63", null)];
      const dry = await register(account.sanna, items, { ...options, query: "?dryRun=true" });
      const results = await register(account.sanna, items, options);
      assert.deepEqual(
        results.map(({ queuePosition }) => queuePosition),
        [7, 8],
      );
      assert.deepEqual(
        dry,
        results.map((result) => JSON.parse(JSON.stringify({ ...result, id: undefined })) as Item),
      );
      assert.equal((await counts(POHJOINEN)).competition, 180);
    });
  });

  describe("repeated requests and retries", () => {
    it("AC-API-003: the same request with the same key registers once, with identical answers", async () => {
      const key = randomUUID();
      const send = async () => {
        const body = { entries: [eetu(), entry(person.aino, category.T18, "-57", null)] };
        const response = await post(account.sanna, body, { key });
        assert.equal(response.status, 200);
        return response.text();
      };
      const first = await send();
      // The answer is kept also after registration has closed, but for 24 hours only.
      await query("UPDATE competitions SET registration_override = 'closed' WHERE id = $1", [
        TALVIJUDO,
      ]);
      try {
        clock.set(new Date(TODAY.getTime() + 23 * 60 * 60 * 1000));
        assert.equal(await send(), first);
      } finally {
        await query("UPDATE competitions SET registration_override = 'none' WHERE id = $1", [
          TALVIJUDO,
        ]);
      }
      assert.equal((await saved()).length, 1);
      assert.equal(sent.length, 1);
      const [stored] = await query<{ request_body: string }>(
        "SELECT request_body FROM competition_creation_results",
      );
      assert.match(stored?.request_body ?? "", /^[0-9a-f]{64}$/);

      clock.set(new Date(TODAY.getTime() + 24 * 60 * 60 * 1000));
      assert.match(await send(), /already_entered/);
    });

    it("AC-API-003: the order of the properties doesn't make another request, the order of the entries does", async () => {
      const key = randomUUID();
      const send = (entries: unknown[]) => post(account.sanna, { entries }, { key });
      const reversed = (item: object) => Object.fromEntries(Object.entries(item).reverse());
      const first = await (await send([eetu(), iida()])).text();
      const again = await send([reversed(eetu()), reversed(iida())]);
      assert.equal(await again.text(), first);
      assert.equal((await saved()).length, 2);
      assert.deepEqual(await code(await send([iida(), eetu()])), [409, "idempotency_key_reused"]);
    });

    it("AC-API-003: two simultaneous requests with one key register once", async () => {
      const key = randomUUID();
      const runner = race(TALVIJUDO, []);
      const [first, second] = await Promise.all(
        [1, 2].map(async () =>
          (await post(account.sanna, { entries: [eetu()] }, { key, runner })).text(),
        ),
      );
      assert.equal(first, second);
      assert.match(first ?? "", /"succeeded"/);
      assert.equal((await saved()).length, 1);
    });

    it("AC-API-003: the key with another request or competition is refused; another caller has their own keys", async () => {
      const key = randomUUID();
      await registerOne(account.sanna, eetu(), { key });
      const changed = { entries: [eetu({ contactEmail: "toinen@example.com" })] };
      assert.deepEqual(await code(await post(account.sanna, changed, { key })), [
        409,
        "idempotency_key_reused",
      ]);
      const elsewhere = { key, competitionId: POHJOINEN };
      assert.deepEqual(await code(await post(account.sanna, { entries: [eetu()] }, elsewhere)), [
        409,
        "idempotency_key_reused",
      ]);
      assert.equal(outcome(await registerOne(account.mikko, lauri(), { key })), "registered");
    });

    it("AC-DEV-005: a forced conflict is retried, and one entry is created", async () => {
      const retries: RetryInfo[] = [];
      const runner = createTransactionRunner(db.pool(), {
        forcedConflicts: ["entry.create"],
        onRetry: (info) => retries.push(info),
      });
      const jari = entry(person.jari, category.M, "-90", null);
      assert.equal(outcome(await registerOne(account.jari, jari, { runner })), "registered");
      assert.deepEqual(retries, [
        { name: "entry.create", attempt: 1, code: "40001", forced: true },
      ]);
      assert.equal((await saved()).length, 1);
      assert.equal((await counts()).competition, 232);
    });

    it("saves nothing when a later write fails", async () => {
      const failing: TransactionRunner = {
        write: (name, change) =>
          transactions.write(name, (tx) =>
            change({
              query: (text, values) => {
                if (text.includes("competition_creation_results") && text.includes("INSERT"))
                  throw new Error("Saving the result failed");
                return tx.query(text, values);
              },
            }),
          ),
      };
      const response = await post(account.sanna, { entries: [eetu()] }, { runner: failing });
      assert.equal(response.status, 500);
      assert.deepEqual(await saved(), []);
      assert.equal((await counts()).competition, 231);
      assert.deepEqual(await query("SELECT 1 FROM audit_entries WHERE entity_type = 'entry'"), []);
    });
  });

  describe("the request", () => {
    it("fails as a whole for a malformed body, an unknown field or over 100 items", async () => {
      for (const [body, expected] of [
        [{}, "validation_failed"],
        [{ entries: [] }, "validation_failed"],
        [{ entries: eetu() }, "validation_failed"],
        [{ entries: ["x"] }, "validation_failed"],
        [{ entries: Array.from({ length: 101 }, () => eetu()) }, "validation_failed"],
        [{ entries: [eetu()], overCapacity: true }, "unknown_field"],
        [{ entries: [iida(), eetu({ overCapacity: true })] }, "unknown_field"],
      ] as const)
        assert.deepEqual(await code(await post(account.sanna, body)), [422, expected]);
      assert.deepEqual(await saved(), []);
    });

    it("needs an Idempotency-Key, and a dryRun of true or false", async () => {
      const body = { entries: [eetu()] };
      for (const options of [{ key: null }, { key: "x" }, { query: "?dryRun=yes" }])
        assert.deepEqual(await code(await post(account.sanna, body, options)), [
          400,
          "malformed_request",
        ]);
    });

    it("AC-API-004: names the invalid fields by pointers into the request, without values", async () => {
      const [first, second] = await register(account.sanna, [
        {
          ...iida(),
          categoryId: 5,
          weightClass: undefined,
          contactPhone: 40,
          acceptWarnings: "yes",
          extraValues: [{ key: "koti", value: null }],
        },
        iida({ weightClass: "-45" }),
      ]);
      const at = (field: string, issue: string) => ({
        pointer: `/entries/0/${field}`,
        code: issue,
      });
      assert.deepEqual(first?.problem?.errors, [
        at("categoryId", "invalid_value"),
        at("weightClass", "required"),
        at("contactPhone", "invalid_value"),
        at("extraValues/0", "invalid_value"),
        at("acceptWarnings", "invalid_value"),
      ]);
      assert.deepEqual(second?.problem?.errors, [
        { pointer: "/entries/1/weightClass", code: "not_in_category" },
      ]);
    });

    it("refuses a category of another competition, and kata and team categories", async () => {
      await query("UPDATE categories SET entry_type = 'kata' WHERE id = $1", [category.M]);
      try {
        const results = await register(account.sanna, [
          eetu({ categoryId: id(40406) }),
          entry(person.sanna, category.M, "-81", null, { acceptWarnings: true }),
        ]);
        assert.deepEqual(
          results.map(({ problem }) => problem?.errors),
          [0, 1].map((index) => [
            { pointer: `/entries/${String(index)}/categoryId`, code: "not_in_competition" },
          ]),
        );
      } finally {
        await query("UPDATE categories SET entry_type = 'individual' WHERE id = $1", [category.M]);
      }
    });
  });
});
