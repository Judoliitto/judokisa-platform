// listCompetitionEntries on the seeded database, through the real sign-in and authorization layer.
// "Today" is 22.11.2026 unless a test says otherwise.
import assert from "node:assert/strict";
import { join } from "node:path";
import { afterEach, before, beforeEach, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import type { CompetitionEntry } from "../../src/registration/competition-entries.ts";
import { routes } from "../../src/routes/index.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const TODAY = new Date("2026-11-22T10:00:00+02:00");
const clock = testClock(TODAY);
const transactions = () => createTransactionRunner(db.pool());

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const account = {
  sanna: id(4100),
  mikko: id(4103),
  aino: id(4104),
  jari: id(4105),
  leena: id(4106),
  kaisa: id(4108),
  heidi: id(4110),
};
const TALVIJUDO = id(202);
const POHJOINEN = id(204);
const NOWHERE = id(299);
const category = { P13: id(40205), T15: id(40210) };
const TAMPERE = id(1122);
const SOFIA = id(4710);
/** The waiting list of Pohjoisen Judokisat, in its order. */
const waitingList = [4720, 4721, 4722, 4723, 4724, 4725].map(id);

interface EntryList {
  items: CompetitionEntry[];
  nextCursor: string | null;
}

let identity: LocalIdentity;
let logs: string[] = [];

async function query<Row extends Record<string, unknown>>(text: string, values: unknown[] = []) {
  return (await db.pool().query<Row>(text, values)).rows;
}
async function get(accountId: string | null, competitionId: string, search = "") {
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      db: db.pool(),
      identity,
      transactions: transactions(),
    },
    logSink: (line) => logs.push(line),
  });
  const headers =
    accountId === null
      ? undefined
      : { authorization: `Bearer ${(await identity.signIn(accountId)).accessToken}` };
  return app.request(`/api/v1/competitions/${competitionId}/entries${search}`, {
    ...(headers ? { headers } : {}),
  });
}
async function page(accountId: string, competitionId: string, search = ""): Promise<EntryList> {
  const response = await get(accountId, competitionId, search);
  const text = await response.text();
  assert.equal(response.status, 200, text);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return JSON.parse(text) as EntryList;
}
/** Every page, as the screen reads them. */
async function all(accountId: string, competitionId: string, filters = "", limit = 200) {
  const items: CompetitionEntry[] = [];
  let cursor: string | null = null;
  do {
    const search: string = `?limit=${String(limit)}${filters}${cursor ? `&cursor=${cursor}` : ""}`;
    const next: EntryList = await page(accountId, competitionId, search);
    assert.ok(next.items.length <= limit);
    items.push(...next.items);
    cursor = next.nextCursor;
  } while (cursor);
  return items;
}
const ids = (items: readonly CompetitionEntry[]) => items.map((entry) => entry.id);
async function refused(response: Response) {
  return [response.status, ((await response.json()) as { code: string }).code];
}
const entryOf = (items: readonly CompetitionEntry[], firstName: string, lastName: string) =>
  items.find(({ participants: [person] }) => {
    return person?.firstName === firstName && person.lastName === lastName;
  });

let staffNumber = 9100;
const staff = (accountId: string, role: string, competitionId = TALVIJUDO) =>
  query(
    `INSERT INTO competition_staff (id, account_id, competition_id, role, is_primary_contact)
     VALUES ($1, $2, $3, $4, false)`,
    [id(staffNumber++), accountId, competitionId, role],
  );

const RESTORED = [
  "entries",
  "entry_participants",
  "entry_extra_values",
  "extra_field_definitions",
  "persons",
  "competition_staff",
];

describe("listCompetitionEntries", () => {
  before(async () => {
    await migrate(transactions(), clock, join(root, "packages/db/migrations"));
    await seed(transactions(), join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions());
    for (const table of RESTORED)
      await query(`CREATE TABLE seeded_${table} AS SELECT * FROM ${table}`);
  });
  beforeEach(async () => {
    clock.set(TODAY);
    logs = [];
    // The criteria's assumption (registration-organizers.md §7).
    await staff(account.leena, "competition_manager");
  });
  afterEach(async () => {
    // Hard rule 2: identifiers and codes only.
    assert.ok(logs.length > 0);
    assert.doesNotMatch(
      logs.join("\n"),
      /@|040 000|Lindqvist|Sofia|Ojala|Kasper|Järvinen|Leevi|vegaani/,
    );
    for (const table of RESTORED) {
      await query(`DELETE FROM ${table}`);
      await query(`INSERT INTO ${table} SELECT * FROM seeded_${table}`);
    }
  });

  describe("AC-REG-101 — The staff list", () => {
    it("AC-REG-101: Leena sees all 231 registered entries with contact details and flags", async () => {
      const items = await all(account.leena, TALVIJUDO, "&status=registered");
      assert.equal(items.length, 231);
      assert.equal(new Set(ids(items)).size, 231);
      for (const { status, contact } of items) {
        assert.equal(status, "registered");
        assert.match(contact?.email ?? "", /@example\.com$/);
      }
      assert.ok(entryOf(items, "Kasper", "Ojala")?.flags.includes("age"));
      assert.ok(entryOf(items, "Leevi", "Järvinen")?.flags.includes("licence_unchecked"));
    });

    it("AC-REG-101: Mikko is denied with 403", async () => {
      assert.deepEqual(await refused(await get(account.mikko, TALVIJUDO)), [403, "forbidden"]);
    });
  });

  describe("BR-REG-101 — who sees the list, and what it shows", () => {
    it("BR-REG-101: a Competition Responsible and an Administrator see the same entries", async () => {
      await staff(account.heidi, "competition_responsible");
      const expected = ids(await all(account.leena, TALVIJUDO));
      for (const caller of [account.heidi, account.kaisa])
        assert.deepEqual(ids(await all(caller, TALVIJUDO)), expected);
    });

    it("BR-REG-101, Q132: everyone else gets 403, also for a competition that doesn't exist", async () => {
      await staff(account.jari, "judoshiai_operator");
      // Leena manages Talvijudo only; Sanna and Mikko registered people there.
      for (const [caller, competitionId] of [
        [account.leena, POHJOINEN],
        [account.sanna, TALVIJUDO],
        [account.aino, TALVIJUDO],
        [account.jari, TALVIJUDO],
        [account.leena, NOWHERE],
        [account.mikko, NOWHERE],
        [account.mikko, "not-an-id"],
      ] as const)
        assert.deepEqual(await refused(await get(caller, competitionId)), [403, "forbidden"]);
      assert.deepEqual(await refused(await get(account.kaisa, NOWHERE)), [404, "not_found"]);
      assert.deepEqual(await refused(await get(null, TALVIJUDO)), [401, "unauthenticated"]);
    });

    it("BR-REG-101: an entry has exactly the agreed fields, and never the date of birth", async () => {
      await query(
        "UPDATE persons SET date_of_birth = '2012-02-29' WHERE first_name = 'Sofia' AND last_name = 'Lindqvist'",
      );
      await query("UPDATE entries SET contact_phone = '040 000 0001' WHERE id = $1", [SOFIA]);
      await query(
        "UPDATE entry_participants SET grade_snapshot = 'kyu3', license_status = 'valid' WHERE entry_id = $1",
        [SOFIA],
      );
      const [row] = await query<{ updated_at: Date }>(
        "SELECT updated_at FROM entries WHERE id = $1",
        [SOFIA],
      );
      const items = await all(account.leena, TALVIJUDO);
      const club = { id: TAMPERE, name: "Tampereen Judo" };
      const entry = items.find((item) => item.id === SOFIA);
      assert.ok(entry);
      const { category: inCategory, participants, ...rest } = entry;
      assert.deepEqual([inCategory.id, inCategory.code], [category.T15, "T15"]);
      assert.deepEqual(participants, [
        {
          personId: id(4027),
          position: 1,
          firstName: "Sofia",
          lastName: "Lindqvist",
          nationality: "FIN",
          club,
          grade: "kyu3",
          birthYear: 2012,
          licenseStatus: "valid",
        },
      ]);
      assert.deepEqual(rest, {
        id: SOFIA,
        version: `"${String(row?.updated_at.getTime())}"`,
        weightClass: "-48",
        status: "registered",
        queuePosition: null,
        club,
        contact: { email: "mikko.rantanen@example.com", phone: "040 000 0001" },
        extraValues: [],
        registeredBy: { name: "Mikko Rantanen", via: "club_representative" },
        flags: [],
        canChangeCategory: true,
        canChangeContact: true,
        canWithdraw: true,
      });
      assert.doesNotMatch(JSON.stringify(items), /2012-02-29|dateOfBirth/);
    });

    it("BR-REG-101: every status is listed, and waitlisted entries have their queue position", async () => {
      const statuses = ["withdrawn", "removed", "pending_confirmation"];
      const chosen = waitingList.slice(3);
      for (const [index, status] of statuses.entries())
        await query("UPDATE entries SET status = $2, waitlisted_at = NULL WHERE id = $1", [
          chosen[index],
          status,
        ]);
      const items = await all(account.kaisa, POHJOINEN);
      const rows = await query("SELECT id FROM entries WHERE competition_id = $1", [POHJOINEN]);
      assert.equal(items.length, rows.length);
      assert.deepEqual(
        waitingList.map((entryId) => {
          const entry = items.find((item) => item.id === entryId);
          return [entry?.status, entry?.queuePosition];
        }),
        [
          ["waitlisted", 1],
          ["waitlisted", 2],
          ["waitlisted", 3],
          ...statuses.map((status) => [status, null]),
        ],
      );
      for (const status of statuses)
        assert.equal((await all(account.kaisa, POHJOINEN, `&status=${status}`)).length, 1);
    });

    it("BR-REG-103: a Competition Responsible sees that they can't change the entries", async () => {
      await staff(account.heidi, "competition_responsible");
      const allowed = async (caller: string) => {
        const entry = (await all(caller, TALVIJUDO)).find((item) => item.id === SOFIA);
        return [entry?.canChangeCategory, entry?.canChangeContact, entry?.canWithdraw];
      };
      clock.set(new Date("2026-12-08T10:00:00+02:00"));
      assert.deepEqual(await allowed(account.leena), [true, true, true]);
      assert.deepEqual(await allowed(account.heidi), [false, false, false]);
    });
  });

  describe("BR-REG-102 — flags that are always current", () => {
    const flagsOfSofia = async () =>
      (await all(account.leena, TALVIJUDO)).find((item) => item.id === SOFIA)?.flags;
    const licence = (status: string) =>
      query("UPDATE entry_participants SET license_status = $2 WHERE entry_id = $1", [
        SOFIA,
        status,
      ]);

    it("BR-REG-102: licence, gender, age, missing date of birth and a pending pair", async () => {
      await licence("valid");
      assert.deepEqual(await flagsOfSofia(), []);
      await licence("invalid");
      assert.deepEqual(await flagsOfSofia(), ["licence_invalid"]);
      await licence("unchecked");
      assert.deepEqual(await flagsOfSofia(), ["licence_unchecked"]);

      await licence("valid");
      await query("UPDATE entries SET category_id = $2 WHERE id = $1", [SOFIA, category.P13]);
      assert.deepEqual(await flagsOfSofia(), ["age", "gender"]);
      await query("UPDATE entries SET category_id = $2, status = $3 WHERE id = $1", [
        SOFIA,
        category.T15,
        "pending_confirmation",
      ]);
      await query("UPDATE persons SET date_of_birth = NULL WHERE id = $1", [id(4027)]);
      assert.deepEqual(await flagsOfSofia(), ["dob_missing", "pending_confirmation"]);
      const entry = (await all(account.leena, TALVIJUDO)).find((item) => item.id === SOFIA);
      assert.equal(entry?.participants[0]?.birthYear, null);
    });

    it("BR-REG-102: a missing required extra value, until it is filled in", async () => {
      await licence("valid");
      await query("DELETE FROM extra_field_definitions WHERE competition_id = $1", [TALVIJUDO]);
      await query(
        `INSERT INTO extra_field_definitions
           (id, competition_id, key, label_fi, type, required, position, created_at, updated_at)
         VALUES ($1, $2, 'ruokavalio', 'Ruokavalio', 'text', true, 1, now(), now())`,
        [id(9001), TALVIJUDO],
      );
      assert.deepEqual(await flagsOfSofia(), ["extra_missing"]);
      await query("INSERT INTO entry_extra_values VALUES ($1, $2, $3, 'vegaani', now(), now())", [
        id(9002),
        SOFIA,
        id(9001),
      ]);
      const entry = (await all(account.leena, TALVIJUDO)).find((item) => item.id === SOFIA);
      assert.deepEqual(entry?.flags, []);
      assert.deepEqual(entry.extraValues, [{ key: "ruokavalio", value: "vegaani" }]);
    });
  });

  describe("filters and pages (api/conventions.md §8)", () => {
    it("each filter, alone and together, gives what the whole list holds", async () => {
      // Some licences unchecked, so that flagged entries fill several pages.
      await query(
        `UPDATE entry_participants SET license_status = 'unchecked'
          WHERE entry_id IN (SELECT id FROM entries WHERE category_id = $1)`,
        [category.P13],
      );
      const everything = await all(account.leena, TALVIJUDO);
      for (const [filters, matches] of [
        [`&category=${category.T15}`, (entry) => entry.category.id === category.T15],
        [`&club=${TAMPERE}`, (entry) => entry.club?.id === TAMPERE],
        ["&flag=age", (entry) => entry.flags.includes("age")],
        ["&flag=licence_unchecked", (entry) => entry.flags.includes("licence_unchecked")],
        [
          `&flag=licence_unchecked&category=${category.P13}&club=${TAMPERE}&status=registered`,
          (entry) =>
            entry.flags.includes("licence_unchecked") &&
            entry.category.id === category.P13 &&
            entry.club?.id === TAMPERE &&
            entry.status === "registered",
        ],
      ] as [string, (entry: CompetitionEntry) => boolean][]) {
        const expected = ids(everything.filter(matches));
        assert.ok(expected.length > 0 && expected.length < everything.length, filters);
        assert.deepEqual(ids(await all(account.leena, TALVIJUDO, filters, 7)), expected, filters);
      }
      assert.deepEqual(await all(account.leena, TALVIJUDO, "&status=removed"), []);
      assert.equal((await page(account.leena, TALVIJUDO)).items.length, 50);
    });

    it("refuses a malformed query, and a cursor of other filters or over a day old", async () => {
      const status = async (search: string) => (await get(account.leena, TALVIJUDO, search)).status;
      const { nextCursor } = await page(account.leena, TALVIJUDO, "?limit=1");
      assert.ok(nextCursor);
      for (const search of [
        "?limit=0",
        "?limit=201",
        "?status=unknown",
        "?flag=possible_duplicate",
        "?category=P13",
        "?club=x",
        "?status=registered&status=removed",
        "?cursor=abc",
        `?status=registered&cursor=${nextCursor}`,
      ])
        assert.equal(await status(search), 400, search);
      assert.equal(await status(`?limit=1&cursor=${nextCursor}`), 200);
      clock.set(new Date(TODAY.getTime() + 24 * 60 * 60 * 1000 + 1));
      assert.equal(await status(`?limit=1&cursor=${nextCursor}`), 400);
    });
  });
});
