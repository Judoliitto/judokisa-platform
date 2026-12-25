// listPublicCompetitors against real PostgreSQL with the repository's migrations and seed
// (sample-data.md §2.3, §8.1). "Today" is Sunday 22.11.2026.
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { removeGeneratedEntries, throwAwayDatabase } from "@judokisa/db/testing";
import { createApp } from "../../src/app.ts";
import { testIntegrations } from "../services.ts";
import { competitorList } from "../../src/registration/public-competitors.ts";
import { routes } from "../../src/routes/index.ts";

const db = throwAwayDatabase();
const repositoryRoot = join(import.meta.dirname, "..", "..", "..", "..");
const dbPackage = join(repositoryRoot, "packages", "db");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const logs: string[] = [];

const POHJOISEN = "0193a5c0-0000-7000-8000-000000000204";
const LAHTI = "lahden-marraskuun-judo-2026";
/** Iida is the only competitor of the Lahti competition. */
const IIDA = "0193a5c0-0000-7000-8000-000000004002";

interface Competitor {
  participants: {
    firstName: string;
    lastName: string;
    nationality: string;
    grade: string | null;
    birthYear: number | null;
    club: { id: string; name: string } | null;
    publicPageId?: string;
  }[];
}
interface CompetitorList {
  registeredCount: number;
  waitlistedCount: number;
  categories: {
    categoryId: string;
    entryType: string;
    code: string;
    name: { fi: string; en: string | null };
    registeredCount: number;
    waitlistedCount: number;
    weightClasses: { weightClass: string | null; competitors: Competitor[] }[];
  }[];
}

async function get(key: string): Promise<Response> {
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      db: db.pool(),
      transactions: createTransactionRunner(db.pool()),
    },
    logSink: (line) => logs.push(JSON.stringify(line)),
  });
  return app.request(`/api/v1/competitions/${key}/competitors`);
}

async function list(key: string): Promise<CompetitorList> {
  const response = await get(key);
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()) as CompetitorList;
}

/** "M -73 Joel Karppinen (Oulun JK)", one line per entry, in the order of the answer. */
function lines(body: CompetitorList): string[] {
  return body.categories.flatMap((category) =>
    category.weightClasses.flatMap((weight) =>
      weight.competitors.map((competitor) => {
        const who = competitor.participants
          .map((p) => `${p.firstName} ${p.lastName} (${p.club?.name ?? "-"})`)
          .join(" + ");
        return `${category.code} ${String(weight.weightClass)} ${who}`;
      }),
    ),
  );
}

/** A registered or other entry for seeded sample persons; the cached counts stay as seeded. */
async function addEntry(
  number: number,
  status: "registered" | "withdrawn" | "removed",
  code: string,
  weightClass: string,
  people: readonly [first: string, last: string][],
): Promise<void> {
  const entryId = `0193a5c0-0000-7000-8000-0000000fe0${String(number).padStart(2, "0")}`;
  await db.pool().query(
    `INSERT INTO entries (id, competition_id, category_id, weight_class, status, contact_email,
                          contact_phone, registered_by_account_id, registered_via, created_at,
                          updated_at)
     SELECT $1, competition_id, id, $2, $3, 'entry.contact@example.com', '+358 40 000 0000',
            '0193a5c0-0000-7000-8000-000000004100', 'self', now(), now()
       FROM categories WHERE competition_id = $4 AND code = $5`,
    [entryId, weightClass, status, POHJOISEN, code],
  );
  for (const [index, [first, last]] of people.entries()) {
    const { rowCount } = await db.pool().query(
      `INSERT INTO entry_participants (id, entry_id, person_id, position, created_at, updated_at)
       SELECT $1, $2, id, $3, now(), now() FROM persons WHERE first_name = $4 AND last_name = $5`,
      [
        `0193a5c0-0000-7000-8000-000000fe${String(number).padStart(2, "0")}0${String(index)}`,
        entryId,
        index + 1,
        first,
        last,
      ],
    );
    assert.equal(rowCount, 1, `${first} ${last}`);
  }
}

describe("listPublicCompetitors on the seeded database", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(dbPackage, "migrations"));
    await seed(runner, join(dbPackage, "seed"), await readSeedSources(repositoryRoot));
    // The lists here are compared entry by entry: keep to the named sample entries.
    await removeGeneratedEntries(db.pool());
  });

  describe("AC-REG-020 — Public competitor list", () => {
    it("AC-REG-020: every category's registered count, 180 in total", async () => {
      const body = await list("pohjoisen-judokisat-2027");
      assert.equal(body.registeredCount, 180);
      assert.deepEqual(
        body.categories.map((category) => [category.code, category.registeredCount]),
        [
          ["M", 14],
          ["M21", 12],
          ["P18", 20],
          ["P15", 28],
          ["P13", 26],
          ["P11", 24],
          ["N", 8],
          ["N21", 6],
          ["T18", 10],
          ["T15", 14],
          ["T13", 10],
          ["T11", 8],
        ],
      );
    });

    it("AC-REG-020: the sample competitors by category and weight class, with name and club", async () => {
      assert.deepEqual(lines(await list(POHJOISEN)), [
        "M -73 Joel Karppinen (Oulun JK)",
        "N -63 Noora Kinnunen (Oulun JK)",
      ]);
    });

    it("AC-REG-020: waitlisted entries are counted per category and not named", async () => {
      const response = await get("pohjoisen-judokisat-2027");
      const text = await response.text();
      const body = JSON.parse(text) as CompetitorList;
      assert.equal(body.waitlistedCount, 6);
      assert.deepEqual(
        body.categories
          .filter((category) => category.waitlistedCount > 0)
          .map((category) => [category.code, category.waitlistedCount]),
        [
          ["M", 3],
          ["N", 2],
          ["T15", 1],
        ],
      );
      for (const name of ["Haapala", "Korhonen", "Iida", "Määttä", "Alatalo", "Kyllönen"]) {
        assert.ok(!text.includes(name), name);
      }
    });

    it("AC-REG-020: grade at registration and year of birth, each empty when missing", async () => {
      // Grades and dates of its own, so the test doesn't depend on the seed's.
      await db.pool().query(
        `UPDATE entry_participants SET grade_snapshot = '1. dan'
          WHERE person_id IN (SELECT id FROM persons WHERE last_name = 'Karppinen')`,
      );
      await db.pool().query(
        `UPDATE entry_participants SET grade_snapshot = NULL
          WHERE person_id IN (SELECT id FROM persons WHERE last_name = 'Kinnunen')`,
      );
      // The current grade is not the one shown.
      await db.pool().query(`UPDATE persons SET judo_grade = '2. dan'`);
      await db
        .pool()
        .query(`UPDATE persons SET date_of_birth = '1998-12-31' WHERE last_name = 'Karppinen'`);
      await db.pool().query(`UPDATE persons SET date_of_birth = NULL WHERE last_name = 'Kinnunen'`);
      const body = await list(POHJOISEN);
      assert.deepEqual(
        body.categories
          .flatMap((category) => category.weightClasses)
          .flatMap((weight) => weight.competitors)
          .flatMap((competitor) => competitor.participants)
          .map((p) => [p.lastName, p.grade, p.birthYear]),
        [
          ["Karppinen", "1. dan", 1998],
          ["Kinnunen", null, null],
        ],
      );
    });

    it("AC-REG-020: exactly these fields, so no full date of birth, contact detail or account ID", async () => {
      await db
        .pool()
        .query(`UPDATE persons SET phone = '+358 40 111 1111', email = 'private@example.com'`);
      const response = await get("pohjoisen-judokisat-2027");
      assert.match(response.headers.get("cache-control") ?? "", /^public/);
      const text = await response.text();
      const body = JSON.parse(text) as CompetitorList;

      const keys = (value: object) => Object.keys(value).sort();
      assert.deepEqual(keys(body), ["categories", "registeredCount", "waitlistedCount"]);
      for (const category of body.categories) {
        assert.deepEqual(keys(category), [
          "categoryId",
          "code",
          "entryType",
          "name",
          "registeredCount",
          "waitlistedCount",
          "weightClasses",
        ]);
        assert.deepEqual(keys(category.name), ["en", "fi"]);
        for (const weight of category.weightClasses) {
          assert.deepEqual(keys(weight), ["competitors", "weightClass"]);
          for (const competitor of weight.competitors) {
            assert.deepEqual(keys(competitor), ["participants"]);
            for (const participant of competitor.participants) {
              assert.deepEqual(keys(participant), [
                "birthYear",
                "club",
                "firstName",
                "grade",
                "lastName",
                "nationality",
                // Both have a public page (BR-REC-012).
                "publicPageId",
              ]);
              assert.equal(participant.nationality, "FIN");
              assert.deepEqual(keys(participant.club ?? {}), ["id", "name"]);
            }
          }
        }
      }

      const { rows } = await db.pool().query<{ value: string }>(
        `SELECT id::text AS value FROM persons
         UNION ALL SELECT id::text FROM accounts
         UNION ALL SELECT to_char(date_of_birth, 'YYYY-MM-DD') FROM persons
                    WHERE date_of_birth IS NOT NULL
         UNION ALL SELECT to_char(date_of_birth, 'DD.MM.YYYY') FROM persons
                    WHERE date_of_birth IS NOT NULL`,
      );
      assert.ok(rows.length > 0);
      // A person ID is in the answer only as publicPageId.
      const rest = JSON.stringify(body, (key, value: unknown) =>
        key === "publicPageId" ? undefined : value,
      );
      for (const { value } of rows) assert.ok(!rest.includes(value), value);
      // The list has no dates at all, in either notation.
      assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4}/);
      assert.ok(!text.includes("@"));
      assert.ok(!text.includes("+358"));

      const logged = logs.join("\n");
      for (const personal of ["Karppinen", "Kinnunen", "@", "+358"]) {
        assert.ok(!logged.includes(personal), personal);
      }
    });
  });

  describe("AC-REC-012 — Names in the competitor list link to visible pages", () => {
    const setVisible = (visible: boolean | null) =>
      db.pool().query("UPDATE persons SET public_page_visible = $2 WHERE id = $1", [IIDA, visible]);
    const only = (body: CompetitorList) => {
      const participants = body.categories
        .flatMap((category) => category.weightClasses)
        .flatMap((weight) => weight.competitors)
        .flatMap((competitor) => competitor.participants);
      assert.equal(participants.length, 1);
      return participants[0];
    };

    it("AC-REC-012: a visible page gives publicPageId; a hidden one leaves only that out", async () => {
      const visible = await list(LAHTI);
      assert.equal(only(visible)?.publicPageId, IIDA);

      await setVisible(false);
      const response = await get(LAHTI);
      const text = await response.text();
      assert.ok(!text.includes(IIDA) && !text.includes("publicPageId"));
      const expected = structuredClone(visible);
      delete only(expected)?.publicPageId;
      assert.deepEqual(JSON.parse(text), expected);

      await setVisible(true);
      assert.deepEqual(await list(LAHTI), visible);
    });

    it("BR-REC-012: the pairs of a kata category and teams get no links", () => {
      const row = (category: string) => ({
        entry_id: category,
        category_id: category,
        person_id: IIDA,
        weight_class: null,
        first_name: "Iida",
        last_name: "Lehtinen",
        nationality: null,
        grade: null,
        birth_year: null,
        club_id: null,
        club_name: null,
      });
      const types = ["individual", "kata", "team"];
      const body = competitorList({
        registeredCount: 3,
        categories: types.map((type) => ({
          id: type,
          entry_type: type,
          code: type,
          name_fi: type,
          name_en: null,
          registered_count: 1,
        })),
        weightClasses: [],
        competitors: types.map(row),
        waitlisted: [],
        publicPageIds: new Set([IIDA]),
      });
      assert.deepEqual(
        body.categories.map((category) =>
          category.weightClasses.flatMap((weight) =>
            weight.competitors.flatMap((entry) =>
              entry.participants.map((participant) => "publicPageId" in participant),
            ),
          ),
        ),
        [[true], [false], [false]],
      );
    });
  });

  describe("BR-REG-024 — Year of birth only in the competitor list (Q130)", () => {
    it("BR-REG-024: other public answers and the logs don't have it", async () => {
      const app = createApp({
        routes,
        services: {
          ...testIntegrations(clock),
          clock,
          db: db.pool(),
          transactions: createTransactionRunner(db.pool()),
        },
        logSink: (line) => logs.push(JSON.stringify(line)),
      });
      for (const path of ["competitions", `competitions/${POHJOISEN}`]) {
        const response = await app.request(`/api/v1/${path}`);
        assert.equal(response.status, 200, path);
        assert.doesNotMatch(await response.text(), /birth/i, path);
      }
      await list(POHJOISEN);
      // 1998 is the year set above; not as part of an ID or a longer number.
      assert.doesNotMatch(logs.join("\n"), /birth|(?<![\w-])1998(?![\w-])/i);
    });
  });

  describe("BR-REG-024 — Which entries show, and in what order", () => {
    it("shows registered entries only: withdrawn and removed appear nowhere", async () => {
      await addEntry(1, "withdrawn", "M", "-81", [["Lauri", "Peltonen"]]);
      await addEntry(2, "removed", "M", "-81", [["Aatu", "Mattila"]]);
      const body = await list(POHJOISEN);
      assert.equal(lines(body).length, 2);
      assert.equal(body.waitlistedCount, 6);
      assert.equal(body.registeredCount, 180);
    });

    it("orders weight classes as the category does and competitors by last and first name", async () => {
      await addEntry(3, "registered", "M", "+100", [["Lauri", "Peltonen"]]);
      await addEntry(4, "registered", "M", "-73", [["Aatu", "Mattila"]]);
      await addEntry(5, "registered", "M", "-66", [["Niilo", "Hakala"]]);
      await db.pool().query(`UPDATE persons SET nationality = 'SWE' WHERE last_name = 'Peltonen'`);
      const body = await list(POHJOISEN);
      // No club was recorded for these, whatever the persons' memberships say now.
      assert.deepEqual(lines(body), [
        "M -66 Niilo Hakala (-)",
        "M -73 Joel Karppinen (Oulun JK)",
        "M -73 Aatu Mattila (-)",
        "M +100 Lauri Peltonen (-)",
        "N -63 Noora Kinnunen (Oulun JK)",
      ]);
      const heaviest = body.categories[0]?.weightClasses.at(-1);
      assert.equal(heaviest?.competitors[0]?.participants[0]?.nationality, "SWE");
    });

    it("keeps the participants of one entry together, in their order", async () => {
      await addEntry(6, "registered", "T11", "-28", [
        ["Venla", "Tuominen"],
        ["Emma", "Nieminen"],
      ]);
      const body = await list(POHJOISEN);
      assert.equal(lines(body).at(-1), "T11 -28 Venla Tuominen (-) + Emma Nieminen (-)");
    });
  });

  describe("BR-CMP-005 — A cancelled competition has no public list", () => {
    it("BR-CMP-005: answers 404 for a cancelled competition that was public, also by a former slug", async () => {
      await db.pool().query(
        `INSERT INTO competition_slug_redirects (slug, competition_id)
           SELECT 'joulu-2026', id FROM competitions WHERE slug = 'rovaniemen-joulujudo-2026'`,
      );
      const { rows } = await db.pool().query<{ id: string }>(
        `SELECT id FROM competitions
            WHERE slug = 'rovaniemen-joulujudo-2026' AND status = 'cancelled'
              AND published_at IS NOT NULL`,
      );
      const id = rows[0]?.id;
      assert.ok(id);
      for (const key of ["rovaniemen-joulujudo-2026", id, "joulu-2026"]) {
        assert.equal((await get(key)).status, 404, key);
      }
    });
  });

  describe("BR-CMP-001 — Public competitions only", () => {
    it("gives a draft, a cancelled draft and an unknown key the same 404", async () => {
      await db.pool().query(
        `INSERT INTO competitions (id, name, slug, status, level, starts_on, ends_on, city,
                                   cancelled_at, created_at, updated_at)
         VALUES ('0193a5c0-0000-7000-8000-0000000002ff', 'Peruttu luonnos 2027',
                 'peruttu-luonnos-2027', 'cancelled', 'Muu', '2027-02-06', '2027-02-06', 'Espoo',
                 now(), now(), now())`,
      );
      const answers = [];
      for (const key of ["espoon-kevatjudo-2027", "peruttu-luonnos-2027", "ei-ole", "%20"]) {
        const response = await get(key);
        assert.equal(response.status, 404, key);
        const problem = (await response.json()) as Record<string, unknown>;
        delete problem["instance"];
        delete problem["traceId"];
        answers.push(problem);
      }
      for (const answer of answers) assert.deepEqual(answer, answers[0]);
    });

    it("redirects a former slug to the current address", async () => {
      await db
        .pool()
        .query(
          `INSERT INTO competition_slug_redirects (slug, competition_id) VALUES ('oulu-2027', $1)`,
          [POHJOISEN],
        );
      const response = await get("oulu-2027");
      assert.equal(response.status, 308);
      assert.equal(
        response.headers.get("location"),
        "/api/v1/competitions/pohjoisen-judokisat-2027/competitors",
      );
    });
  });
});
