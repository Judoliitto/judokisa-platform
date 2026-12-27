// getCompetitorPage against real PostgreSQL with the repository's migrations and seed
// (sample-data.md §6). "Today" is Sunday 22.11.2026.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import type { AccountPrincipal, Principal } from "@judokisa/authz";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { routes } from "../../src/routes/index.ts";
import { testIntegrations } from "../services.ts";

const db = throwAwayDatabase();
const repositoryRoot = join(import.meta.dirname, "..", "..", "..", "..");
const dbPackage = join(repositoryRoot, "packages", "db");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const logs: string[] = [];

const AINO = "0193a5c0-0000-7000-8000-000000004004";
const RONJA = "0193a5c0-0000-7000-8000-000000004047";
const UNKNOWN = "0193a5c0-0000-7000-8000-00000000ffff";
const SAVON = "savon-judo-2026";

const visitor: Principal = { kind: "visitor" };
const account = (personId: string, more: Partial<AccountPrincipal> = {}): Principal => ({
  kind: "account",
  accountId: "0193a5c0-0000-7000-8000-0000000000a1",
  personId,
  federationRoles: [],
  competitionRoles: [],
  clubRoles: [],
  referee: false,
  age: 16,
  ...more,
});

interface Page {
  firstName: string;
  lastName: string;
  avatar: string | null;
  avatarBelt: string | null;
  clubs: { id: string; name: string }[];
  summary: {
    competitions: number;
    firstPlaces: number;
    secondPlaces: number;
    thirdPlaces: number;
    winsByScore: Record<string, number>;
  };
  history: {
    date: string;
    competition: { id: string; slug: string; name: string };
    category: { code: string; name: { fi: string; en: string | null } };
    weightClass: string | null;
    club: string | null;
    placement: number | null;
  }[];
}

/** The answer without the request ID, which is new for every request. */
async function get(personId: string, principal: Principal = visitor) {
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      db: db.pool(),
      transactions: createTransactionRunner(db.pool()),
    },
    resolvePrincipal: () => Promise.resolve(principal),
    logSink: (line) => logs.push(line),
  });
  const response = await app.request(`/api/v1/competitors/${personId}`);
  const headers = Object.fromEntries(response.headers);
  const requestId = headers["x-request-id"] ?? "";
  delete headers["x-request-id"];
  assert.ok(requestId);
  const text = (await response.text()).replaceAll(requestId, "<request>");
  return { status: response.status, headers, text };
}

async function page(personId: string): Promise<Page> {
  const { status, text } = await get(personId);
  assert.equal(status, 200, text);
  return JSON.parse(text) as Page;
}

/** Every field name in the answer, with its path; items of a list share one. */
function fields(value: unknown, path = ""): string[] {
  if (Array.isArray(value)) return value.flatMap((item) => fields(item, `${path}[]`));
  if (value === null || typeof value !== "object") return [path];
  return Object.entries(value).flatMap(([key, item]) => fields(item, `${path}.${key}`));
}

const sql = (text: string, values: unknown[] = []) => db.pool().query(text, values);

async function personId(first: string, last: string): Promise<string> {
  const { rows } = await db
    .pool()
    .query<{ id: string }>("SELECT id FROM persons WHERE first_name = $1 AND last_name = $2", [
      first,
      last,
    ]);
  assert.ok(rows[0], `${first} ${last}`);
  return rows[0].id;
}

let nextId = 0;
const newId = () => `0193a5c0-0000-7000-8000-0000000fa${String(nextId++).padStart(3, "0")}`;

async function addCategory(slug: string, entryType: string, code: string): Promise<string> {
  const id = newId();
  await sql(
    `INSERT INTO categories (id, competition_id, entry_type, code, name_fi, gender, position,
                             created_at, updated_at)
     SELECT $1, id, $3, $4, $4, 'mixed', 99, now(), now() FROM competitions WHERE slug = $2`,
    [id, slug, entryType, code],
  );
  return id;
}

async function addPlacement(category: string, person: string, position: number, type: string) {
  await sql(
    `INSERT INTO placements (id, competition_id, category_id, position, person_id,
                             name_as_received, entry_type, created_at, updated_at)
     SELECT $1, competition_id, id, $3, $4, 'Lauri Peltonen', $5, now(), now()
       FROM categories WHERE id = $2`,
    [newId(), category, position, person, type],
  );
}

async function addEntry(category: string, person: string, status: string) {
  const entry = newId();
  await sql(
    `INSERT INTO entries (id, competition_id, category_id, weight_class, status, contact_email,
                          contact_phone, registered_by_account_id, registered_via, created_at,
                          updated_at)
     SELECT $1, competition_id, id, '-73', $3, 'entry.contact@example.com', '+358 40 000 0000',
            '0193a5c0-0000-7000-8000-000000004100', 'self', now(), now()
       FROM categories WHERE id = $2`,
    [entry, category, status],
  );
  await sql(
    `INSERT INTO entry_participants (id, entry_id, person_id, position, created_at, updated_at)
     VALUES ($1, $2, $3, 1, now(), now())`,
    [newId(), entry, person],
  );
}

describe("getCompetitorPage on the seeded database", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(dbPackage, "migrations"));
    await seed(runner, join(dbPackage, "seed"), await readSeedSources(repositoryRoot));
  });

  beforeEach(async () => {
    await sql(
      `UPDATE persons SET public_page_visible = NULL, erased_at = NULL, profile_picture_key = NULL`,
    );
  });

  describe("AC-REC-001 — Public page shows the achievements", () => {
    it("AC-REC-001: Aino's name, club, figures and seven competitions, for a visitor", async () => {
      const body = await page(AINO);
      assert.equal(`${body.firstName} ${body.lastName}`, "Aino Koskinen");
      assert.deepEqual(
        body.clubs.map((club) => club.name),
        ["Seinäjoen JS"],
      );
      assert.deepEqual(body.summary, {
        competitions: 7,
        firstPlaces: 2,
        secondPlaces: 2,
        thirdPlaces: 2,
        winsByScore: { ippon: 9, wazaAri: 7, yuko: 0, other: 1, notAvailable: 0 },
      });
      assert.equal(body.history.length, 7);
      const [first] = body.history;
      assert.ok(first);
      assert.deepEqual(
        [first.date, first.competition.name, first.category.code, first.weightClass],
        ["2026-10-17", "Savon Judo 2026", "T18", "-57"],
      );
      assert.deepEqual([first.club, first.placement], ["Seinäjoen JS", 1]);
    });

    it("BR-REC-001: only clubs with a confirmed membership", async () => {
      await sql("UPDATE club_memberships SET status = 'requested' WHERE person_id = $1", [AINO]);
      try {
        assert.deepEqual((await page(AINO)).clubs, []);
      } finally {
        await sql("UPDATE club_memberships SET status = 'confirmed' WHERE person_id = $1", [AINO]);
      }
    });

    it("AC-REC-007: the avatar with the belt of the grade, and neither without an avatar", async () => {
      const picture = async () => {
        const { avatar, avatarBelt } = await page(AINO);
        return [avatar, avatarBelt];
      };
      const { rows } = await sql("SELECT judo_grade AS grade FROM persons WHERE id = $1", [AINO]);
      const { grade } = rows[0] as { grade: string };
      const setKey = (key: string | null) =>
        sql("UPDATE persons SET profile_picture_key = $2 WHERE id = $1", [AINO, key]);
      const setGrade = (next: string | null) =>
        sql("UPDATE persons SET judo_grade = $2 WHERE id = $1", [AINO, next]);
      try {
        assert.equal(grade, "kyu1");
        assert.deepEqual(await picture(), [null, null]);
        await setKey("avatar:fox");
        assert.deepEqual(await picture(), ["fox", "brown"]);
        assert.doesNotMatch((await get(AINO)).text, /kyu|grade/i);
        await setGrade("dan1");
        assert.deepEqual(await picture(), ["fox", "black"]);
        await setGrade(null);
        assert.deepEqual(await picture(), ["fox", "white"]);
        for (const key of ["avatar:x", "uploads/1.jpg"]) {
          await setKey(key);
          assert.deepEqual(await picture(), [null, null], key);
        }
      } finally {
        await setKey(null);
        await setGrade(grade);
      }
    });
  });

  describe("AC-REC-002 — Nothing about losses is public", () => {
    it("AC-REC-002: Aino and an Administrator get the same answer as a visitor", async () => {
      const asVisitor = await get(AINO);
      assert.equal(asVisitor.status, 200);
      assert.deepEqual(await get(AINO, account(AINO)), asVisitor);
      const administrator = account(UNKNOWN, { federationRoles: ["administrator"], age: 40 });
      assert.deepEqual(await get(AINO, administrator), asVisitor);
      assert.deepEqual(await get(AINO.toUpperCase()), asVisitor);
    });

    it("AC-REC-002: the answer has exactly the fields of BR-REC-001", async () => {
      assert.deepEqual([...new Set(fields(await page(AINO)))].sort(), [
        ".avatar",
        ".avatarBelt",
        ".clubs[].id",
        ".clubs[].name",
        ".firstName",
        ".history[].category.code",
        ".history[].category.name.en",
        ".history[].category.name.fi",
        ".history[].classKey",
        ".history[].club",
        ".history[].competition.id",
        ".history[].competition.name",
        ".history[].competition.slug",
        ".history[].date",
        ".history[].placement",
        ".history[].weightClass",
        ".lastName",
        ".summary.competitions",
        ".summary.firstPlaces",
        ".summary.secondPlaces",
        ".summary.thirdPlaces",
        ".summary.winsByScore.ippon",
        ".summary.winsByScore.notAvailable",
        ".summary.winsByScore.other",
        ".summary.winsByScore.wazaAri",
        ".summary.winsByScore.yuko",
      ]);
    });
  });

  describe("AC-REC-003 — No page looks the same whatever the reason", () => {
    it("AC-REC-003: hidden, erased, never entered and unknown get the same 404, whoever asks", async () => {
      const lauri = await personId("Lauri", "Peltonen");
      const sanna = await personId("Sanna", "Lehtinen");
      // Lauri has results, so that only the erasure takes his page.
      const category = await addCategory(SAVON, "individual", "M-ERASED");
      await addPlacement(category, lauri, 1, "individual");
      assert.equal((await get(lauri)).status, 200);
      await sql("UPDATE persons SET public_page_visible = false WHERE id = $1", [AINO]);
      await sql("UPDATE persons SET erased_at = now() WHERE id = $1", [lauri]);

      const unknown = await get(UNKNOWN);
      assert.equal(unknown.status, 404);
      const guardian = account(sanna, { guardianFor: [AINO], age: 41 });
      for (const [id, caller] of [
        [AINO, visitor],
        [lauri, visitor],
        [sanna, visitor],
        ["not-an-id", visitor],
        [AINO, account(AINO)],
        [AINO, guardian],
        [AINO, account(UNKNOWN, { federationRoles: ["administrator"], age: 40 })],
      ] as const) {
        assert.deepEqual(await get(id, caller), unknown);
      }
      await sql("DELETE FROM placements WHERE category_id = $1", [category]);
    });
  });

  describe("AC-REC-010 — Short cache and no indexing", () => {
    it("AC-REC-010: five seconds and no stale copies; private once hidden", async () => {
      assert.equal((await get(AINO)).headers["cache-control"], "public, max-age=5");
      await sql("UPDATE persons SET public_page_visible = false WHERE id = $1", [AINO]);
      const hidden = await get(AINO);
      assert.equal(hidden.status, 404);
      assert.equal(hidden.headers["cache-control"], "private, no-store");
    });
  });

  describe("AC-REC-016 — Shared third place", () => {
    it("AC-REC-016: both of two 3rd places count", async () => {
      const before = [await page(AINO), await page(RONJA)];
      const category = await addCategory(SAVON, "individual", "SHARED");
      await addPlacement(category, AINO, 3, "individual");
      await addPlacement(category, RONJA, 3, "individual");
      const after = [await page(AINO), await page(RONJA)];
      assert.deepEqual(
        after.map((body) => body.summary.thirdPlaces),
        before.map((body) => body.summary.thirdPlaces + 1),
      );
      await sql("DELETE FROM placements WHERE category_id = $1", [category]);
    });
  });

  describe("with only the results of the example", () => {
    let lauri: string;
    beforeEach(async () => {
      lauri = await personId("Lauri", "Peltonen");
      await sql("DELETE FROM entry_participants WHERE person_id = $1", [lauri]);
      await sql("DELETE FROM placements WHERE person_id = $1", [lauri]);
    });

    it("AC-REC-018: kata and team results give no page", async () => {
      await addPlacement(await addCategory(SAVON, "kata", "KATA"), lauri, 1, "kata");
      const team = await addCategory(SAVON, "team", "TEAM");
      await sql(
        `INSERT INTO matches (id, competition_id, category_id, status, contestant1_person_id,
                              contestant1_name_as_received, contestant2_name_as_received,
                              win_reason, winner, created_at, updated_at)
         SELECT $1, competition_id, id, 'finished', $3, 'Lauri Peltonen', 'Tuomas Lahtinen', 'score', 1,
                now(), now()
           FROM categories WHERE id = $2`,
        [newId(), team, lauri],
      );
      assert.equal((await get(lauri)).status, 404);
    });

    it("AC-REC-015: one competition, and three rows of which one has no placement", async () => {
      for (const code of ["M", "M21"]) {
        const category = await addCategory(SAVON, "individual", `${code}-X`);
        await addPlacement(category, lauri, 2, "individual");
      }
      // Two completed competitions with results of others, and one whose results are missing.
      const none = "vaasan-syysjudo-2024";
      await sql(
        "DELETE FROM matches WHERE competition_id = (SELECT id FROM competitions WHERE slug = $1)",
        [none],
      );
      await sql(
        "DELETE FROM placements WHERE competition_id = (SELECT id FROM competitions WHERE slug = $1)",
        [none],
      );
      await addEntry(await addCategory(none, "individual", "M-X"), lauri, "registered");
      const others = ["savon-judo-2025", "pohjanmaan-kevatjudo-2025"] as const;
      await addEntry(await addCategory(others[0], "individual", "M-X"), lauri, "registered");
      await addEntry(await addCategory(others[1], "individual", "M-X"), lauri, "withdrawn");

      const body = await page(lauri);
      assert.equal(body.summary.competitions, 1);
      assert.deepEqual(
        body.history.map((row) => [row.competition.slug, row.placement]),
        [
          [SAVON, 2],
          [SAVON, 2],
          [none, null],
        ],
      );
    });
  });

  it("hard rule 2: no names in the log", () => {
    assert.ok(logs.length > 0);
    assert.doesNotMatch(logs.join("\n"), /Koskinen|Peltonen|Seinäjoen/);
  });
});
