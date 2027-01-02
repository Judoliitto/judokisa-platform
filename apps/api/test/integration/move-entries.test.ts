// moveEntries on the seeded database, through the real sign-in, authorization layer and email
// outbox. "Today" is 11.12.2026, the day before Tampereen Talvijudo 2026, unless a test says
// otherwise: registration and changes have closed.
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
import { createLogger } from "@judokisa/log";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import type { Email } from "../../src/notifications/email.ts";
import { outboxDelivery } from "../../src/notifications/outbox.ts";
import { createSender } from "../../src/notifications/sender.ts";
import { createNotifications } from "../../src/notifications/service.ts";
import { routes } from "../../src/routes/index.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const TODAY = new Date("2026-12-11T18:00:00+02:00");
const clock = testClock(TODAY);
const siteUrl = "http://localhost:5442";

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const account = {
  sanna: id(4100),
  mikko: id(4103),
  leena: id(4106),
  kaisa: id(4108),
  heidi: id(4110),
};
const person = {
  eetu: id(4001),
  onni: id(4017),
  veeti: id(4018),
  leevi: id(4019),
  elias: id(4020),
  niilo: id(4021),
  aatu: id(4022),
  topias: id(4029),
};
const TALVIJUDO = id(202);
const category = { M21: id(40202), P18: id(40203), P15: id(40204), P13: id(40205), P11: id(40206) };
/** Entries that the tests add, in the order they are made. */
const [first, second, third, fourth] = [id(4901), id(4902), id(4903), id(4904)];
/** Seeded, in P13 -46 of Tampereen Talvijudo. */
const leeviEntry = id(4715);
/** Seeded, in another competition. */
const elsewhere = id(4711);

const RESTORED = [
  "competitions",
  "categories",
  "category_weight_classes",
  "entries",
  "entry_participants",
  "competition_staff",
  "persons",
];

let identity: LocalIdentity;
let transactions: TransactionRunner;
let logs: string[] = [];

async function query<Row extends Record<string, unknown>>(text: string, values: unknown[] = []) {
  return (await db.pool().query<Row>(text, values)).rows;
}

interface MoveResult {
  moveId: string | null;
  target: {
    categoryId: string;
    weightClass: string;
    maxEntries: number | null;
    freePlaces: number | null;
    entryIds: string[];
  };
  entries: {
    entryId: string;
    outcome: string;
    version: string;
    status: string;
    overCapacity: boolean;
    warnings: { code: string }[];
    otherEntryId: string | null;
  }[];
}

async function send(
  accountId: string,
  path: string,
  body: unknown,
  { runner = transactions, key }: { runner?: TransactionRunner; key?: string } = {},
) {
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      notifications: createNotifications({ clock, delivery: outboxDelivery({ clock, siteUrl }) }),
      clock,
      db: db.pool(),
      identity,
      transactions: runner,
    },
    logSink: (line) => logs.push(line),
  });
  const { accessToken } = await identity.signInAccount(accountId);
  return app.request(`/api/v1${path}`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${accessToken}`,
      "content-type": "application/json",
      ...(key === undefined ? {} : { "idempotency-key": key }),
    },
    body: JSON.stringify(body),
  });
}

async function versions(ids: readonly string[]) {
  const rows = await query<{ id: string; updated_at: Date }>(
    "SELECT id, updated_at FROM entries WHERE id = ANY($1::uuid[])",
    [ids],
  );
  const byId = new Map(rows.map((row) => [row.id, `"${String(row.updated_at.getTime())}"`]));
  return ids.map((entryId) => ({ id: entryId, version: byId.get(entryId) ?? '"1"' }));
}

interface Options {
  by?: string;
  dryRun?: boolean;
  runner?: TransactionRunner;
  acceptWarnings?: boolean;
  overCapacity?: boolean;
}
/** By Leena, at the entries' current versions. */
async function move(
  ids: readonly string[],
  [categoryId, weightClass]: readonly [string, string],
  { by = account.leena, dryRun = false, runner = transactions, ...flags }: Options = {},
) {
  const path = `/competitions/${TALVIJUDO}/entry-moves${dryRun ? "?dryRun=true" : ""}`;
  const body = { entries: await versions(ids), categoryId, weightClass, ...flags };
  return send(by, path, body, { runner });
}
async function done(response: Response): Promise<MoveResult> {
  const text = await response.text();
  assert.equal(response.status, 200, text);
  return JSON.parse(text) as MoveResult;
}
async function refused(response: Response) {
  const body = (await response.json()) as { code: string; errors?: unknown };
  return [response.status, body.code, ...(body.errors ? [body.errors] : [])];
}

/** Adds an entry as if made by Sanna, and counts it when it is registered. */
async function add(
  entryId: string,
  personId: string,
  categoryId: string,
  weightClass: string | null,
  { status = "registered", waitlistedAt = null as Date | null } = {},
) {
  await query(
    `INSERT INTO entries (id, competition_id, category_id, weight_class, status, waitlisted_at,
       registered_by_account_id, registered_via, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'guardian', $8, $8)`,
    [
      entryId,
      TALVIJUDO,
      categoryId,
      weightClass,
      status,
      waitlistedAt,
      account.sanna,
      new Date("2026-11-20T10:00:00Z"),
    ],
  );
  await query(
    `INSERT INTO entry_participants (id, entry_id, person_id, position, created_at, updated_at)
     VALUES ($1, $1, $2, 1, now(), now())`,
    [entryId, personId],
  );
  if (status !== "registered") return;
  for (const [table, recordId] of [
    ["competitions", TALVIJUDO],
    ["categories", categoryId],
  ] as const)
    await query(`UPDATE ${table} SET registered_count = registered_count + 1 WHERE id = $1`, [
      recordId,
    ]);
}

/** Each entry as "category weight status", with "over" when it is marked. */
async function classes(ids: readonly string[]) {
  const rows = await query<{ id: string; text: string }>(
    `SELECT e.id, concat_ws(' ', k.code, e.weight_class, e.status,
                            CASE WHEN e.over_capacity THEN 'over' END) AS text
       FROM entries e JOIN categories k ON k.id = e.category_id WHERE e.id = ANY($1::uuid[])`,
    [ids],
  );
  return ids.map((entryId) => rows.find((row) => row.id === entryId)?.text);
}
const audits = async (action = "entry_moved") =>
  (
    await query<{
      entity_id: string;
      actor_account_id: string;
      on_behalf_of_person_id: string;
      via: string;
      before: string;
      after: string;
    }>("SELECT * FROM audit_entries WHERE action = $1 ORDER BY id", [action])
  ).map((row) => ({
    entityId: row.entity_id,
    actor: row.actor_account_id,
    onBehalfOf: row.on_behalf_of_person_id,
    via: row.via,
    before: JSON.parse(row.before) as unknown,
    after: JSON.parse(row.after) as Record<string, unknown>,
  }));
const outbox = (notificationId = "entriesChanged") =>
  query<{ recipient_id: string; records: string }>(
    "SELECT recipient_id, records FROM outbound_messages WHERE notification_id = $1 ORDER BY id",
    [notificationId],
  );
/** Sends what waits in the outbox and gives the emails. */
async function emails() {
  const sent: Email[] = [];
  await createSender({
    clock,
    transactions,
    siteUrl,
    log: createLogger({ sink: (line) => logs.push(line) }),
    email: {
      send: (email) => {
        sent.push(email);
        return Promise.resolve(`mail-${String(sent.length)}`);
      },
    },
  }).sendDue();
  return sent;
}
/** Everything a move could change. */
const everything = () =>
  Promise.all([
    query("SELECT * FROM entries ORDER BY id"),
    query("SELECT * FROM competitions ORDER BY id"),
    query("SELECT * FROM categories ORDER BY id"),
    query("SELECT id FROM audit_entries"),
    query("SELECT id FROM outbound_messages"),
  ]);
async function count(categoryId: string) {
  const [row] = await query<{ registered_count: number }>(
    "SELECT registered_count FROM categories WHERE id = $1",
    [categoryId],
  );
  return row?.registered_count ?? 0;
}
/** Leaves this many free places in the category. */
const leaveFree = (categoryId: string, places: number) =>
  query("UPDATE categories SET max_entries = registered_count + $2 WHERE id = $1", [
    categoryId,
    places,
  ]);
const promoteAutomatically = () =>
  query(
    `UPDATE competitions SET waitlist_promotion = 'automatic', changes_allowed_until = $2
      WHERE id = $1`,
    [TALVIJUDO, new Date("2026-12-12T06:00:00Z")],
  );

/** Both transactions take their snapshot, on separate connections, before either writes. */
function race(retries: RetryInfo[]): TransactionRunner {
  const runner = createTransactionRunner(db.pool(), { onRetry: (info) => retries.push(info) });
  const ready = Promise.withResolvers<undefined>();
  let started = 0;
  return {
    write: (name, change) =>
      runner.write(name, async (tx) => {
        if (started < 2) {
          await tx.query("SELECT id FROM competitions WHERE id = $1", [TALVIJUDO]);
          if (++started === 2) ready.resolve(undefined);
          await ready.promise;
        }
        return change(tx);
      }),
  };
}

describe("moveEntries", () => {
  let seeded: Record<string, unknown>[] = [];
  /** Counts minus registered rows. */
  const countDifferences = () =>
    query(
      `SELECT c.id, c.registered_count - (SELECT count(*)::int FROM entries e
                WHERE e.competition_id = c.id AND e.status = 'registered') AS difference
         FROM competitions c
       UNION ALL
       SELECT k.id, k.registered_count - (SELECT count(*)::int FROM entries e
                WHERE e.category_id = k.id AND e.status = 'registered')
         FROM categories k ORDER BY id`,
    );

  before(async () => {
    transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    seeded = await countDifferences();
    for (const [accountId, role] of [
      [account.leena, "competition_manager"],
      [account.heidi, "competition_responsible"],
    ])
      await query(
        `INSERT INTO competition_staff (id, account_id, competition_id, role, is_primary_contact)
         VALUES ($1, $2, $3, $4, false)`,
        [randomUUID(), accountId, TALVIJUDO, role],
      );
    await query("UPDATE competitions SET waitlist_promotion = 'manual' WHERE id = $1", [TALVIJUDO]);
    await snapshotTables(db.pool(), RESTORED);
  });
  beforeEach(() => {
    clock.set(TODAY);
    logs = [];
  });
  afterEach(async () => {
    // Hard rule 2: identifiers and codes only.
    const personal = /@|Sanna|Lehtinen|Eetu|Onni|Heikkinen|Veeti|Elias|Salonen|Leevi|Niilo/;
    assert.ok(logs.length > 0);
    assert.doesNotMatch(logs.join("\n"), personal);
    const stored = await query("SELECT before, after FROM audit_entries");
    const messages = await query("SELECT event, records FROM outbound_messages");
    assert.doesNotMatch(JSON.stringify([stored, messages]), personal);
    // The cached counts always follow the entries.
    assert.deepEqual(await countDifferences(), seeded);
    await restoreTables(db.pool(), RESTORED);
    for (const table of ["audit_entries", "outbound_messages", "competition_creation_results"])
      await query(`DELETE FROM ${table}`);
  });

  describe("AC-REG-112 — Merging two weight classes", () => {
    beforeEach(async () => {
      await add(first, person.eetu, category.P11, "-30");
      await add(second, person.onni, category.P11, "-34");
    });

    it("AC-REG-112: Eetu and Onni are moved, with one message and one move ID", async () => {
      const before = await count(category.P11);
      const result = await done(await move([second, first], [category.P11, "-38"]));
      assert.deepEqual(await classes([first, second]), [
        "P11 -38 registered",
        "P11 -38 registered",
      ]);
      assert.equal(await count(category.P11), before);
      assert.deepEqual(
        result.entries.map(({ entryId, outcome }) => [entryId, outcome]),
        [
          [second, "moved"],
          [first, "moved"],
        ],
      );
      // The versions in the answer are the new ones.
      assert.deepEqual(
        result.entries.map(({ entryId, version }) => ({ id: entryId, version })),
        await versions([second, first]),
      );

      const audited = await audits();
      assert.deepEqual(
        audited.map(({ entityId, actor, onBehalfOf, via, before }) => [
          entityId,
          actor,
          onBehalfOf,
          via,
          before,
        ]),
        [
          [
            second,
            account.leena,
            person.onni,
            "staff",
            { categoryId: category.P11, weightClass: "-34" },
          ],
          [
            first,
            account.leena,
            person.eetu,
            "staff",
            { categoryId: category.P11, weightClass: "-30" },
          ],
        ],
      );
      assert.ok(result.moveId);
      for (const { after } of audited)
        assert.deepEqual(after, {
          categoryId: category.P11,
          weightClass: "-38",
          moveId: result.moveId,
          overCapacity: false,
          warningsAccepted: false,
        });

      // Sanna made both entries, but she may no longer register Onni (BR-REG-025).
      assert.deepEqual(
        (await outbox()).map((row) => [row.recipient_id, JSON.parse(row.records) as unknown]),
        [[account.sanna, { movedEntryId: [first] }]],
      );
      // The classes they left still exist.
      const labels = await query<{ label: string }>(
        "SELECT label FROM category_weight_classes WHERE category_id = $1",
        [category.P11],
      );
      for (const label of ["-30", "-34"]) assert.ok(labels.some((row) => row.label === label));
    });

    it("AC-REG-112: the message has the old and the new class, also when the old one is gone", async () => {
      await done(await move([first, second], [category.P11, "-38"]));
      await query("DELETE FROM category_weight_classes WHERE category_id = $1 AND label = '-30'", [
        category.P11,
      ]);
      assert.deepEqual(await emails(), [
        {
          to: "sanna.lehtinen@example.com",
          subject: "Ilmoittautumiset: Tampereen Talvijudo 2026",
          text: "Kilpailu Tampereen Talvijudo 2026 (12.12.2026)\n\nSiirretty toiseen luokkaan:\n- Eetu Lehtinen, P11 U11 pojat, −38 kg: ilmoitettu (aiemmin P11, −30 kg)",
        },
      ]);
    });

    it("BR-REG-119: one message lists every moved entry that concerns the recipient", async () => {
      await query("UPDATE entries SET contact_email = $2 WHERE id = ANY($1::uuid[])", [
        [first, second],
        "sanna.lehtinen@example.com",
      ]);
      await done(await move([first, second], [category.P11, "-38"]));
      const [email, ...others] = await emails();
      assert.deepEqual(others, []);
      assert.match(email?.text ?? "", /Eetu Lehtinen.*\(aiemmin P11, −30 kg\)/);
      assert.match(email?.text ?? "", /Onni Heikkinen.*\(aiemmin P11, −34 kg\)/);
    });

    it("AC-REG-112: an entry that is already there is left as it is", async () => {
      await add(third, person.veeti, category.P11, "-42");
      await done(await move([first, second], [category.P11, "-38"]));
      for (const table of ["audit_entries", "outbound_messages"])
        await query(`DELETE FROM ${table}`);
      const [eetu] = await versions([first]);

      const result = await done(await move([first, third], [category.P11, "-38"]));
      assert.deepEqual(
        result.entries.map(({ outcome }) => outcome),
        ["unchanged", "moved"],
      );
      // Who was in the class before the move, Onni included.
      assert.ok(result.target.entryIds.includes(first) && result.target.entryIds.includes(second));
      assert.ok(!result.target.entryIds.includes(third));
      assert.deepEqual(await versions([first]), [eetu]);
      assert.deepEqual(
        (await audits()).map(({ entityId }) => entityId),
        [third],
      );
      assert.equal((await outbox()).length, 0);
    });
    it("BR-REG-115: when all are already there, nothing is saved", async () => {
      const before = await everything();
      const result = await done(await move([first], [category.P11, "-30"]));
      assert.equal(result.moveId, null);
      assert.deepEqual(await everything(), before);
    });

    it("AC-REG-112: a Competition Responsible moves Veeti back, as staff", async () => {
      await add(third, person.veeti, category.P11, "-42");
      await done(await move([first, third], [category.P11, "-38"]));
      await query("DELETE FROM outbound_messages");
      await done(await move([third, first], [category.P11, "-42"], { by: account.heidi }));
      assert.deepEqual(await classes([first, third]), ["P11 -42 registered", "P11 -42 registered"]);
      assert.deepEqual(
        (await audits())
          .filter(({ actor }) => actor === account.heidi)
          .map(({ entityId, via, onBehalfOf }) => [entityId, via, onBehalfOf])
          .toSorted(),
        [
          [first, "staff", person.eetu],
          [third, "staff", person.veeti],
        ],
      );
      assert.deepEqual(
        (await outbox()).map((row) => [row.recipient_id, JSON.parse(row.records) as unknown]),
        [[account.sanna, { movedEntryId: [first] }]],
      );
    });

    it("AC-REG-112: nobody but the competition's staff and Administrators may move entries", async () => {
      const before = await everything();
      for (const by of [account.mikko, account.sanna])
        assert.deepEqual(await refused(await move([first], [category.P11, "-38"], { by })), [
          403,
          "forbidden",
        ]);
      // A Responsible of another competition.
      await query(
        "UPDATE competition_staff SET competition_id = $2 WHERE account_id = $1 AND competition_id = $3",
        [account.heidi, id(204), TALVIJUDO],
      );
      const elsewhereOnly = await move([first], [category.P11, "-38"], { by: account.heidi });
      assert.deepEqual(await refused(elsewhereOnly), [403, "forbidden"]);
      assert.deepEqual(await everything(), before);
      await done(await move([first], [category.P11, "-38"], { by: account.kaisa }));
    });
  });

  describe("AC-REG-113 — Merging across categories", () => {
    beforeEach(async () => {
      await add(first, person.elias, category.P15, "-50");
      await add(second, person.niilo, category.P18, "-66");
    });
    const target = [category.P18, "-60"] as const;

    it("AC-REG-113: Elias needs an accepted warning, and gets the flag", async () => {
      const before = await everything();
      const pointer = "/entries/0/id";
      assert.deepEqual(await refused(await move([first, second], target)), [
        422,
        "eligibility_warning",
        [
          {
            pointer,
            code: "age_ineligible",
            params: { entryId: first, minAge: 15, maxAge: 18, year: 2026 },
          },
        ],
      ]);
      assert.deepEqual(await everything(), before);

      const counts = [await count(category.P15), await count(category.P18)] as const;
      const result = await done(await move([first, second], target, { acceptWarnings: true }));
      assert.deepEqual(await classes([first, second]), [
        "P18 -60 registered",
        "P18 -60 registered",
      ]);
      // The entry's flag "age" is derived from this warning (BR-REG-102).
      assert.deepEqual(
        result.entries.map(({ warnings }) => warnings.map(({ code }) => code)),
        [["age_ineligible"], []],
      );
      assert.deepEqual(
        [await count(category.P15), await count(category.P18)],
        [counts[0] - 1, counts[1] + 1],
      );
      assert.deepEqual(
        (await audits()).map(({ after }) => after["warningsAccepted"]),
        [true, false],
      );
    });

    it("BR-REG-117: a dry run reports the warning and saves nothing", async () => {
      const before = await everything();
      const result = await done(await move([first, second], target, { dryRun: true }));
      assert.equal(result.moveId, null);
      assert.deepEqual(result.entries[0], {
        entryId: first,
        outcome: "moved",
        version: (await versions([first]))[0]?.version,
        status: "registered",
        overCapacity: false,
        warnings: [{ code: "age_ineligible", params: { minAge: 15, maxAge: 18, year: 2026 } }],
        otherEntryId: null,
      });
      assert.deepEqual(await everything(), before);
    });

    it("BR-REG-117: a missing date of birth is reported but needs no acceptance", async () => {
      await query("UPDATE persons SET date_of_birth = NULL WHERE id = $1", [person.elias]);
      const result = await done(await move([first], target));
      assert.deepEqual(result.entries[0]?.warnings, [{ code: "date_of_birth_missing" }]);
    });

    it("BR-REG-117: a weight class change in the same category needs no acceptance", async () => {
      await query("UPDATE persons SET date_of_birth = '2009-03-09' WHERE id = $1", [person.elias]);
      await done(await move([first], [category.P15, "-55"]));
    });
  });

  describe("AC-REG-114 — Someone is already in the target category", () => {
    const target = [category.P15, "-50"] as const;

    it("AC-REG-114: Elias's entry is named, and the others are moved without him", async () => {
      await add(first, person.elias, category.P15, "-50");
      await add(second, person.elias, category.P18, "-50");
      const before = await everything();
      assert.deepEqual(await refused(await move([leeviEntry, second], target)), [
        409,
        "already_entered",
        [
          {
            pointer: "/entries/1/id",
            code: "already_entered",
            params: { entryId: second, otherEntryId: first },
          },
        ],
      ]);
      const preview = await done(await move([leeviEntry, second], target, { dryRun: true }));
      assert.deepEqual(
        preview.entries.map(({ outcome, otherEntryId }) => [outcome, otherEntryId]),
        [
          ["moved", null],
          ["already_entered", first],
        ],
      );
      assert.deepEqual(await everything(), before);
      await done(await move([leeviEntry], target));
      assert.deepEqual(await classes([leeviEntry, second]), [
        "P15 -50 registered",
        "P18 -50 registered",
      ]);
    });

    it("BR-REG-117: two selected entries of one person can't both go there (Q149)", async () => {
      await add(first, person.elias, category.P13, "-50");
      await add(second, person.elias, category.P18, "-50");
      // The one registered later is named, whatever the order of the request.
      const response = await move([second, first], target);
      assert.deepEqual(await refused(response), [
        409,
        "already_entered",
        [
          {
            pointer: "/entries/0/id",
            code: "already_entered",
            params: { entryId: second, otherEntryId: first },
          },
        ],
      ]);
      await done(await move([first], target));
      assert.deepEqual(await classes([first, second]), [
        "P15 -50 registered",
        "P18 -50 registered",
      ]);
    });

    it("BR-REG-010: an entry that changes only its weight class doesn't clash with itself", async () => {
      await add(first, person.elias, category.P15, "-46");
      await add(second, person.elias, category.P18, "-50");
      assert.equal((await refused(await move([first, second], target)))[1], "already_entered");
      await done(await move([first], target));
    });

    it("BR-REG-117: a withdrawn entry in the target category is no obstacle", async () => {
      await add(first, person.elias, category.P15, "-50", { status: "withdrawn" });
      await add(second, person.elias, category.P18, "-50");
      await done(await move([second], target));
    });
  });

  describe("AC-REG-115 — The target category is full", () => {
    const target = [category.P15, "-50"] as const;
    const three = [first, second, third];
    // Three people born in 2013, for the test (sample-data.md §2.4).
    beforeEach(async () => {
      await query("UPDATE persons SET date_of_birth = '2013-05-01' WHERE id = ANY($1::uuid[])", [
        [person.topias, person.aatu, person.veeti],
      ]);
      await add(first, person.topias, category.P13, "-50");
      await add(second, person.aatu, category.P13, "-50");
      await add(third, person.veeti, category.P13, "-46");
      await leaveFree(category.P15, 1);
    });

    it("AC-REG-115: only with overCapacity, and 2 of the 3 are marked", async () => {
      const before = await everything();
      assert.deepEqual(await refused(await move(three, target)), [
        409,
        "category_full",
        [
          {
            pointer: "/overCapacity",
            code: "category_full",
            params: { freePlaces: 1, entries: 3 },
          },
        ],
      ]);
      const preview = await done(await move(three.toReversed(), target, { dryRun: true }));
      assert.equal(preview.target.freePlaces, 1);
      assert.deepEqual(
        preview.entries.map(({ overCapacity }) => overCapacity),
        [true, true, false],
      );
      assert.deepEqual(await everything(), before);

      const counted = await count(category.P15);
      await done(await move(three.toReversed(), target, { overCapacity: true }));
      assert.deepEqual(await classes(three), [
        "P15 -50 registered",
        "P15 -50 registered over",
        "P15 -50 registered over",
      ]);
      assert.equal(await count(category.P15), counted + 3);
    });

    it("BR-REG-107: a Competition Responsible moves what fits, and never over capacity", async () => {
      const by = account.heidi;
      const before = await everything();
      const [status, code] = await refused(await move(three, target, { by }));
      assert.deepEqual([status, code], [409, "category_full"]);
      for (const ids of [three, [first]])
        assert.deepEqual(await refused(await move(ids, target, { by, overCapacity: true })), [
          403,
          "forbidden",
        ]);
      const preview = await done(await move(three, target, { by, dryRun: true }));
      assert.equal(preview.entries.filter(({ overCapacity }) => overCapacity).length, 2);
      assert.deepEqual(await everything(), before);
      await done(await move([first], target, { by }));
      assert.deepEqual(await classes([first]), ["P15 -50 registered"]);
    });

    it("BR-REG-118: a move within a full category takes no place and keeps the mark", async () => {
      await done(await move(three, target, { overCapacity: true }));
      await done(await move(three, [category.P15, "-55"]));
      assert.deepEqual(await classes(three), [
        "P15 -55 registered",
        "P15 -55 registered over",
        "P15 -55 registered over",
      ]);
      // With room in the new category the mark goes (Q149).
      await done(await move([third], [category.P13, "-50"], { acceptWarnings: true }));
      assert.deepEqual(await classes([third]), ["P13 -50 registered"]);
    });

    it("BR-REG-118: a capacity lowered below the entries leaves no free places", async () => {
      await leaveFree(category.P15, -4);
      const preview = await done(await move([first], target, { dryRun: true }));
      assert.equal(preview.target.freePlaces, 0);
      await done(await move([first], target, { overCapacity: true }));
      assert.deepEqual(await classes([first]), ["P15 -50 registered over"]);
    });

    it("BR-REG-118: a waitlisted entry takes no place and keeps its place in the queue", async () => {
      await leaveFree(category.P15, 0);
      const waitlistedAt = new Date("2026-11-20T10:00:00Z");
      await add(fourth, person.elias, category.P13, "-50", { status: "waitlisted", waitlistedAt });
      await done(await move([fourth], target));
      assert.deepEqual(await classes([fourth]), ["P15 -50 waitlisted"]);
      const [row] = await query("SELECT waitlisted_at FROM entries WHERE id = $1", [fourth]);
      assert.deepEqual(row, { waitlisted_at: waitlistedAt });
    });

    it("BR-REG-118: in manual mode a waitlisted entry waits also when there is room", async () => {
      await add(fourth, person.elias, category.P13, "-50", {
        status: "waitlisted",
        waitlistedAt: TODAY,
      });
      await done(await move([fourth], target));
      assert.deepEqual(await classes([fourth]), ["P15 -50 waitlisted"]);
    });

    it("BR-REG-118: the free places are filled in the old category and in the target", async () => {
      await promoteAutomatically();
      await leaveFree(category.P13, 0);
      await leaveFree(category.P15, 2);
      const [waitsInOld, moves] = [fourth, id(4905)];
      const wait = (minute: number) => ({
        status: "waitlisted",
        waitlistedAt: new Date(TODAY.getTime() + minute * 60_000),
      });
      await add(waitsInOld, person.eetu, category.P13, "-30", wait(1));
      await add(moves, person.elias, category.P13, "-50", wait(2));
      const result = await done(await move([first, moves], target));
      assert.deepEqual(await classes([first, moves, waitsInOld]), [
        "P15 -50 registered",
        "P15 -50 registered",
        "P13 -30 registered",
      ]);
      // The answer tells what became of the moved one.
      assert.deepEqual(
        result.entries.map(({ status, entryId, version }) => [status, { id: entryId, version }]),
        (await versions([first, moves])).map((each) => ["registered", each]),
      );
      const promoted = (await audits("entry_promoted")).map(({ entityId }) => entityId);
      assert.deepEqual(promoted, [waitsInOld, moves]);
      // One event: Eetu's guardian and Elias's each hear of their own child.
      assert.deepEqual(
        (await outbox("entriesPromoted")).map(({ records }) => records).sort(),
        [waitsInOld, moves].map((entryId) => JSON.stringify({ entryId: [entryId] })).sort(),
      );
    });
  });

  describe("AC-REG-116 — The entries changed while the organizer was choosing", () => {
    beforeEach(async () => {
      await add(first, person.eetu, category.P11, "-30");
      await add(second, person.onni, category.P11, "-34");
    });
    const path = `/competitions/${TALVIJUDO}/entry-moves`;
    const target = { categoryId: category.P11, weightClass: "-38" };

    it("AC-REG-116: one changed version refuses the whole move, also in a dry run", async () => {
      const entries = await versions([first, second]);
      await query(
        "UPDATE entries SET updated_at = updated_at + interval '1 second' WHERE id = $1",
        [second],
      );
      const before = await everything();
      for (const dryRun of ["", "?dryRun=true"])
        assert.deepEqual(
          await refused(await send(account.leena, path + dryRun, { entries, ...target })),
          [
            412,
            "version_mismatch",
            [
              {
                pointer: "/entries/1/version",
                code: "version_mismatch",
                params: { entryId: second },
              },
            ],
          ],
        );
      assert.deepEqual(await everything(), before);
    });

    it("AC-REG-116: an old version counts also for an entry that is already in the class", async () => {
      const entries = await versions([first, second]);
      await done(await move([second], [category.P11, "-38"]));
      const [status] = await refused(await send(account.leena, path, { entries, ...target }));
      assert.equal(status, 412);
      assert.deepEqual(await classes([first]), ["P11 -30 registered"]);
    });

    it("BR-REG-115: of two simultaneous moves of the same entries one gets 412", async () => {
      const retries: RetryInfo[] = [];
      const runner = race(retries);
      const responses = await Promise.all([
        move([first, second], [category.P11, "-38"], { runner }),
        move([second, first], [category.P11, "-42"], { runner }),
      ]);
      assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 412]);
      assert.equal(retries.length, 1);
      const [eetu, onni] = await classes([first, second]);
      assert.equal(eetu, onni);
      assert.equal((await audits()).length, 2);
    });
  });

  describe("simultaneous requests", () => {
    it("BR-REG-014: of two moves one gets the last place of the category", async () => {
      await add(first, person.elias, category.P13, "-50");
      await add(second, person.leevi, category.P18, "-50");
      await leaveFree(category.P15, 1);
      const retries: RetryInfo[] = [];
      const runner = race(retries);
      const responses = await Promise.all(
        [first, second].map((entryId) => move([entryId], [category.P15, "-50"], { runner })),
      );
      assert.deepEqual(responses.map(({ status }) => status).sort(), [200, 409]);
      assert.equal(retries.length, 1);
    });

    it("BR-REG-014: a move and a new registration can't both take the last place", async () => {
      clock.set(new Date("2026-11-22T10:00:00+02:00"));
      await add(first, person.elias, category.P13, "-50");
      await leaveFree(category.P15, 1);
      const max = (await count(category.P15)) + 1;
      const retries: RetryInfo[] = [];
      const runner = race(retries);
      const entry = {
        personId: person.eetu,
        clubId: null,
        categoryId: category.P15,
        weightClass: "-34",
        contactEmail: "koti@example.com",
        acceptWarnings: true,
      };
      const [moved, registered] = await Promise.all([
        move([first], [category.P15, "-50"], { runner }),
        send(
          account.sanna,
          `/competitions/${TALVIJUDO}/entries`,
          { entries: [entry] },
          { runner, key: randomUUID() },
        ),
      ]);
      const { results } = (await registered.json()) as { results: { status: string }[] };
      // Whichever came second was refused or put on the waiting list.
      assert.deepEqual(
        results[0]?.status,
        moved.status === 200 ? "waitlisted" : "registered",
        String(moved.status),
      );
      assert.equal(await count(category.P15), max);
      assert.equal(retries.length, 1);
    });

    it("AC-DEV-005: a forced conflict is retried, and the entries move once", async () => {
      await add(first, person.elias, category.P13, "-50");
      const before = await count(category.P15);
      const retries: RetryInfo[] = [];
      const runner = createTransactionRunner(db.pool(), {
        forcedConflicts: ["entry.move"],
        onRetry: (info) => retries.push(info),
      });
      await done(await move([first], [category.P15, "-50"], { runner }));
      assert.equal(retries.length, 1);
      assert.equal(await count(category.P15), before + 1);
      assert.equal((await audits()).length, 1);
    });
  });

  it("BR-REG-115: 100 entries are moved with as many queries as one", async () => {
    const generated = await query<{ id: string }>(
      `SELECT id FROM entries WHERE competition_id = $1 AND status = 'registered'
          AND category_id <> $2 ORDER BY id LIMIT 101`,
      [TALVIJUDO, category.M21],
    );
    const [one, ...hundred] = generated.map((row) => row.id);
    assert.ok(one);
    assert.equal(hundred.length, 100);
    let queries = 0;
    const runner: TransactionRunner = {
      write: (name, change) =>
        transactions.write(name, (tx) =>
          change({
            query: (text, values) => {
              queries += 1;
              return tx.query(text, values);
            },
          }),
        ),
    };
    const options = { runner, acceptWarnings: true, overCapacity: true };
    await done(await move([one], [category.M21, "-66"], options));
    const forOne = queries;
    queries = 0;
    await done(await move(hundred, [category.M21, "-66"], options));
    assert.ok(queries <= forOne + 1, `${String(queries)} queries, ${String(forOne)} for one`);
    assert.equal(new Set((await audits()).map(({ after }) => after["moveId"])).size, 2);
  });

  describe("what can be moved", () => {
    beforeEach(() => add(first, person.eetu, category.P11, "-30"));
    const target = [category.P11, "-38"] as const;

    it("BR-REG-115: every entry must belong to the competition in the path", async () => {
      // The same for another competition's entry and for one that doesn't exist.
      const response = await move([first, elsewhere, id(4999)], target, { by: account.kaisa });
      assert.deepEqual(await refused(response), [
        422,
        "validation_failed",
        [
          { pointer: "/entries/1/id", code: "not_in_competition" },
          { pointer: "/entries/2/id", code: "not_in_competition" },
        ],
      ]);
      assert.deepEqual(await classes([first]), ["P11 -30 registered"]);
    });

    it("BR-REG-115: only registered and waitlisted individual entries", async () => {
      await add(second, person.onni, category.P11, "-34", { status: "withdrawn" });
      assert.deepEqual(await refused(await move([first, second], target)), [
        409,
        "invalid_status_change",
        [
          {
            pointer: "/entries/1/id",
            code: "invalid_status_change",
            params: { entryId: second },
          },
        ],
      ]);
      const kata = category.M21;
      await query("UPDATE categories SET entry_type = 'kata_pair' WHERE id = $1", [kata]);
      await add(third, person.veeti, kata, null);
      assert.deepEqual(await refused(await move([first, third], target)), [
        422,
        "validation_failed",
        [{ pointer: "/entries/1/id", code: "not_individual" }],
      ]);
      assert.deepEqual(await refused(await move([first], [kata, "-60"])), [
        422,
        "validation_failed",
        [{ pointer: "/categoryId", code: "not_in_competition" }],
      ]);
    });

    it("BR-REG-103: until the competition is completed or cancelled", async () => {
      for (const status of ["completed", "cancelled"]) {
        await query("UPDATE competitions SET status = $2 WHERE id = $1", [TALVIJUDO, status]);
        assert.deepEqual(await refused(await move([first], target)), [409, "competition_ended"]);
      }
    });

    it("BR-REG-116: the target must exist", async () => {
      assert.deepEqual(await refused(await move([first], [id(40401), "-60"])), [
        422,
        "validation_failed",
        [{ pointer: "/categoryId", code: "not_in_competition" }],
      ]);
      assert.deepEqual(await refused(await move([first], [category.P11, "-99"])), [
        422,
        "validation_failed",
        [{ pointer: "/weightClass", code: "not_in_category" }],
      ]);
    });

    it("refuses a malformed request, and the same entry twice", async () => {
      const path = `/competitions/${TALVIJUDO}/entry-moves`;
      const [entry] = await versions([first]);
      const valid = { entries: [entry], categoryId: category.P11, weightClass: "-38" };
      const upper = { ...entry, id: first.toUpperCase() };
      const issue = (pointer: string, code: string) => [
        422,
        "validation_failed",
        [{ pointer, code }],
      ];
      for (const [body, expected] of [
        [{ ...valid, entries: [entry, upper] }, issue("/entries/1/id", "duplicate")],
        [{ ...valid, entries: [] }, issue("/entries", "invalid_value")],
        [
          { ...valid, entries: Array.from({ length: 101 }, () => entry) },
          issue("/entries", "invalid_value"),
        ],
        [{ ...valid, entries: [{ id: first }] }, issue("/entries/0/version", "required")],
        [
          { ...valid, entries: [{ id: first, version: "*" }] },
          issue("/entries/0/version", "invalid_value"),
        ],
        [{ ...valid, categoryId: undefined }, issue("/categoryId", "required")],
        [{ ...valid, overCapacity: "yes" }, issue("/overCapacity", "invalid_value")],
        [{ ...valid, reason: "x" }, [422, "unknown_field"]],
      ])
        assert.deepEqual(await refused(await send(account.leena, path, body)), expected);
      assert.deepEqual(await classes([first]), ["P11 -30 registered"]);
      await done(await send(account.leena, path, { ...valid, entries: [upper] }));
    });
  });
});
