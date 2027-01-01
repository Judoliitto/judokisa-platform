// exportJudoShiaiFile and getJudoShiaiExportState on the seeded database, through the real sign-in
// and authorization layer. "Today" is 11.12.2026 at 20:15.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { afterEach, before, beforeEach, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { decodeEntryId, encodeEntryId } from "@judokisa/format";
import { createApp } from "../../src/app.ts";
import { localIdentity, type LocalIdentity } from "../../src/local-identity.ts";
import { routes } from "../../src/routes/index.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const TODAY = new Date("2026-12-11T20:15:00+02:00");
const clock = testClock(TODAY);

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const account = {
  sanna: id(4100),
  mikko: id(4103),
  leena: id(4106),
  kaisa: id(4108),
  heidi: id(4110),
};
const person = { eetu: id(4001), onni: id(4017), veeti: id(4018) };
const TALVIJUDO = id(202);
const KEVATJUDO = id(205);
const NOWHERE = id(299);
const P11 = id(40206);
const [eetu, waitlisted, withdrawn] = [id(4901), id(4902), id(4903)];

const RESTORED = [
  "competitions",
  "categories",
  "entries",
  "entry_participants",
  "competition_staff",
  "persons",
];

let identity: LocalIdentity;
let logs: string[] = [];

async function query<Row extends Record<string, unknown>>(text: string, values: unknown[] = []) {
  return (await db.pool().query<Row>(text, values)).rows;
}

async function send(accountId: string | null, method: string, path: string, body?: unknown) {
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      db: db.pool(),
      identity,
      transactions: createTransactionRunner(db.pool()),
    },
    logSink: (line) => logs.push(line),
  });
  const headers: Record<string, string> = {};
  if (accountId !== null)
    headers["authorization"] = `Bearer ${(await identity.signInAccount(accountId)).accessToken}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  return app.request(`/api/v1${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

const download = (accountId: string | null, competitionId = TALVIJUDO) =>
  send(accountId, "POST", `/competitions/${competitionId}/judoshiai-exports`);
const state = (accountId: string | null, competitionId = TALVIJUDO) =>
  send(accountId, "GET", `/competitions/${competitionId}/judoshiai-export-state`);

/** The file's lines without the header, each split into its values, as JudoShiai splits them. */
async function file(response: Response) {
  const text = await response.text();
  assert.equal(response.status, 200, text);
  const [header, ...lines] = text.split("\r\n").slice(0, -1);
  assert.equal(
    header,
    "Last name,First name,Year of birth,Grade,Club,Country,Category,Weight class (not weight),ID,Sex",
  );
  const rows = lines.map((line) =>
    [...line.matchAll(/(?:^|,)(?:"([^"]*)"|([^,]*))/g)].map((match) => match[1] ?? match[2] ?? ""),
  );
  return { text, rows };
}

interface ExportState {
  lastDownload: { downloadedAt: string; downloadedBy: { name: string } } | null;
  outOfDate: boolean;
}
async function currentState(accountId = account.leena): Promise<ExportState> {
  const response = await state(accountId);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  return (await response.json()) as ExportState;
}

async function add(entryId: string, personId: string, weightClass: string, status: string) {
  await query(
    `INSERT INTO entries (id, competition_id, category_id, weight_class, status,
       registered_by_account_id, registered_via, contact_email, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'guardian', 'koti@example.com', $7, $7)`,
    [entryId, TALVIJUDO, P11, weightClass, status, account.sanna, TODAY],
  );
  await query(
    `INSERT INTO entry_participants (id, entry_id, person_id, position, grade_snapshot,
       club_id_snapshot, created_at, updated_at)
     SELECT $1, $1, s.id, 1, s.judo_grade,
            (SELECT c.id FROM clubs c WHERE c.display_name = 'Vantaan Jukara'), $3, $3
       FROM persons s WHERE s.id = $2`,
    [entryId, personId, TODAY],
  );
}

const staff = (accountId: string, role: string) =>
  query(
    `INSERT INTO competition_staff (id, account_id, competition_id, role, is_primary_contact)
     VALUES ($1, $2, $3, $4, false)`,
    [randomUUID(), accountId, TALVIJUDO, role],
  );

describe("JudoShiai export", () => {
  before(async () => {
    const transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    identity = await localIdentity(clock, transactions);
    await snapshotTables(db.pool(), RESTORED);
  });
  beforeEach(async () => {
    await add(eetu, person.eetu, "-30", "registered");
    await add(waitlisted, person.onni, "-34", "waitlisted");
    await add(withdrawn, person.veeti, "-42", "withdrawn");
  });
  afterEach(async () => {
    clock.set(TODAY);
    logs = [];
    await restoreTables(db.pool(), RESTORED);
    await query("DELETE FROM judoshiai_exports");
    await query("DELETE FROM audit_entries");
  });

  it("AC-REG-111: the file has the registered entries with their IDs, not for the operator", async () => {
    await staff(account.leena, "competition_manager");
    await staff(account.mikko, "judoshiai_operator");

    const response = await download(account.leena);
    assert.equal(response.headers.get("content-type"), "text/csv; charset=utf-8");
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.match(
      response.headers.get("content-disposition") ?? "",
      /^attachment; filename="judoshiai-[a-z0-9-]+\.csv"$/,
    );
    const { text, rows } = await file(response);
    const registered = await query<{ id: string }>(
      `SELECT id FROM entries WHERE competition_id = $1 AND status = 'registered' ORDER BY id`,
      [TALVIJUDO],
    );
    assert.ok(registered.some((row) => row.id === eetu));
    assert.deepEqual(
      rows.map((row) => decodeEntryId(row[8] ?? "")),
      registered.map((row) => row.id),
    );
    assert.ok(rows.every((row) => row.length === 10));
    const rowOf = (entryId: string, of = rows) =>
      of.find((row) => row[8] === encodeEntryId(entryId));
    assert.deepEqual(rowOf(eetu), [
      "Lehtinen",
      "Eetu",
      "2017",
      "6.kyu",
      "Vantaan Jukara",
      "FIN",
      "P11-30",
      "-30",
      encodeEntryId(eetu),
      "M",
    ]);
    // Neither contacts nor full dates of birth.
    assert.ok(!text.includes("@"));
    assert.ok(!text.includes("2017-03-14"));

    for (const refused of [await download(account.mikko), await state(account.mikko)]) {
      assert.equal(refused.status, 403);
    }
    // One record for the one download, with the hash of the file and nothing of its contents.
    assert.deepEqual(
      await query(
        `SELECT competition_id, exported_by_account_id, exported_at, content_hash
           FROM judoshiai_exports`,
      ),
      [
        {
          competition_id: TALVIJUDO,
          exported_by_account_id: account.leena,
          exported_at: TODAY,
          content_hash: createHash("sha256").update(text).digest("hex"),
        },
      ],
    );
    assert.deepEqual(
      await query("SELECT actor_account_id, action, entity_id, before, after FROM audit_entries"),
      [
        {
          actor_account_id: account.leena,
          action: "judoshiai_file_downloaded",
          entity_id: TALVIJUDO,
          before: null,
          after: null,
        },
      ],
    );
    assert.ok(!logs.join("\n").match(/Lehtinen|Eetu|Jukara|Virtanen|Leena|@/));
  });

  it("AC-REG-117: the file is out of date only when a new one would differ", async () => {
    await staff(account.leena, "competition_manager");
    assert.deepEqual(await currentState(), { lastDownload: null, outOfDate: false });

    await file(await download(account.leena));
    const downloaded = {
      downloadedAt: TODAY.toISOString(),
      downloadedBy: { name: "Leena Virtanen" },
    };
    assert.deepEqual(await currentState(), { lastDownload: downloaded, outOfDate: false });

    clock.set(new Date("2026-12-11T20:30:00+02:00"));
    const [row] = await query<{ updated_at: Date }>(
      "SELECT updated_at FROM entries WHERE id = $1",
      [eetu],
    );
    const moved = await send(account.leena, "POST", `/competitions/${TALVIJUDO}/entry-moves`, {
      entries: [{ id: eetu, version: `"${String(row?.updated_at.getTime())}"` }],
      categoryId: P11,
      weightClass: "-34",
    });
    assert.equal(moved.status, 200, await moved.text());
    // Every organizer sees it, a Competition Responsible too.
    await staff(account.heidi, "competition_responsible");
    assert.deepEqual(await currentState(account.heidi), {
      lastDownload: downloaded,
      outOfDate: true,
    });

    const again = await file(await download(account.leena));
    assert.equal(again.rows.find((row) => row[8] === encodeEntryId(eetu))?.[6], "P11-34");
    assert.equal((await currentState()).outOfDate, false);

    await query("UPDATE entries SET contact_email = 'toinen@example.com' WHERE id = $1", [eetu]);
    assert.equal((await currentState()).outOfDate, false);
  });

  it("BR-REG-120: every change to what the file holds makes it out of date", async () => {
    await staff(account.leena, "competition_manager");
    const changes: [string, unknown[]][] = [
      ["UPDATE entries SET status = 'registered' WHERE id = $1", [waitlisted]],
      ["UPDATE persons SET last_name = 'Virtanen' WHERE id = $1", [person.eetu]],
      ["UPDATE categories SET code = 'P11B' WHERE id = $1", [P11]],
      ["UPDATE entries SET status = 'withdrawn' WHERE id = $1", [eetu]],
    ];
    for (const [minute, [text, values]] of changes.entries()) {
      // Two downloads never share a time, so "the last one" is always one of them.
      clock.set(new Date(TODAY.getTime() + minute * 60_000));
      await file(await download(account.leena));
      assert.equal((await currentState()).outOfDate, false, text);
      await query(text, values);
      assert.equal((await currentState()).outOfDate, true, text);
    }
  });

  it("AC-AUTH-006: a manager of another competition gets 403", async () => {
    // Leena is Competition Manager of Espoon Kevätjudo 2027 only.
    await query("DELETE FROM competition_staff WHERE account_id = $1 AND competition_id <> $2", [
      account.leena,
      KEVATJUDO,
    ]);
    assert.deepEqual(
      await query("SELECT competition_id, role FROM competition_staff WHERE account_id = $1", [
        account.leena,
      ]),
      [{ competition_id: KEVATJUDO, role: "competition_manager" }],
    );
    for (const competitionId of [TALVIJUDO, NOWHERE]) {
      for (const response of [
        await download(account.leena, competitionId),
        await state(account.leena, competitionId),
      ]) {
        assert.equal(response.status, 403);
      }
    }
    assert.deepEqual(await query("SELECT id FROM judoshiai_exports"), []);
  });

  it("BR-REG-114: an anonymous caller gets 401, an Administrator 404 for no competition", async () => {
    assert.equal((await download(null)).status, 401);
    assert.equal((await state(null)).status, 401);
    assert.equal((await download(account.kaisa, NOWHERE)).status, 404);
    assert.equal((await state(account.kaisa, NOWHERE)).status, 404);
    assert.equal((await download(account.kaisa)).status, 200);
  });
});
