// The record and the competitor condition against real PostgreSQL with the repository's
// migrations and seed (sample-data.md §6).
import assert from "node:assert/strict";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { loadPublicPageIds } from "../../src/records/competitor.ts";
import { loadCompetitorRecord } from "../../src/records/repository.ts";

const db = throwAwayDatabase();
const repositoryRoot = join(import.meta.dirname, "..", "..", "..", "..");
const dbPackage = join(repositoryRoot, "packages", "db");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));

const AINO = "0193a5c0-0000-7000-8000-000000004004";
const PINJA = "0193a5c0-0000-7000-8000-000000004046";
const RONJA = "0193a5c0-0000-7000-8000-000000004047";

// The seeded club members who have no results, for the cases of AC-REC-003, 015 and 018.
const person = async (first: string, last: string) => {
  const { rows } = await db
    .pool()
    .query<{ id: string }>("SELECT id FROM persons WHERE first_name = $1 AND last_name = $2", [
      first,
      last,
    ]);
  assert.ok(rows[0], `${first} ${last}`);
  return rows[0].id;
};

const hasPage = async (id: string) => (await loadPublicPageIds(db.pool(), [id])).has(id);

describe("competitor records on the seeded database", () => {
  before(async () => {
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(dbPackage, "migrations"));
    await seed(runner, join(dbPackage, "seed"), await readSeedSources(repositoryRoot));
  });

  describe("Aino Koskinen's record (sample-data.md §6)", () => {
    it("AC-REC-014, AC-REC-016: gives the public figures of §6.1", async () => {
      const { publicRecord } = await loadCompetitorRecord(db.pool(), AINO.toUpperCase());
      assert.deepEqual(publicRecord.summary, {
        competitions: 7,
        firstPlaces: 2,
        secondPlaces: 2,
        thirdPlaces: 2,
        winsByScore: { ippon: 9, wazaAri: 7, yuko: 0, other: 1, notAvailable: 0 },
      });
    });

    it("AC-REC-013: gives 17 wins, 6 losses and 74 %", async () => {
      const { privateRecord } = await loadCompetitorRecord(db.pool(), AINO);
      assert.deepEqual(privateRecord.summary, { wins: 17, losses: 6, winPercentage: 74 });
    });

    it("gives the competition history of §6.2", async () => {
      const { privateRecord } = await loadCompetitorRecord(db.pool(), AINO);
      assert.deepEqual(
        privateRecord.history.map((row) =>
          [
            row.date,
            row.competition.name,
            `${row.category.code} ${String(row.weightClass)}`,
            row.club,
            row.placement,
            `${String(row.wins)}–${String(row.losses)}`,
          ].join("|"),
        ),
        [
          "2026-10-17|Savon Judo 2026|T18 -57|Seinäjoen JS|1|3–0",
          "2026-03-14|Espoon Kevätjudo 2026|T18 -52|Seinäjoen JS|3|2–1",
          "2025-10-18|Savon Judo 2025|T15 -52|Seinäjoen JS|2|3–1",
          "2025-04-12|Pohjanmaan Kevätjudo 2025|T15 -52|Seinäjoen JS|5|1–2",
          "2024-12-13|Tampereen Talvijudo 2024|T15 -52|Seinäjoen JS|1|4–0",
          "2024-10-05|Vaasan Syysjudo 2024|T13 -48|Seinäjoen JS|3|2–1",
          "2024-03-09|Pohjanmaan Kevätjudo 2024|T13 -48|Seinäjoen JS|2|2–1",
        ],
      );
    });

    it("lists 23 matches, newest first", async () => {
      const { matches } = (await loadCompetitorRecord(db.pool(), AINO)).privateRecord;
      assert.equal(matches.length, 23);
      assert.deepEqual(
        matches.slice(0, 3).map((m) => [m.round, m.opponent.name, m.result, m.techniqueType]),
        [
          ["final", "Ronja Saarinen", "win", "throw"],
          ["semi_final", "Pinja Kallio", "win", "throw"],
          ["quarter_final", "Milla Hyvönen", "win", "hold"],
        ],
      );
      assert.equal(matches[0]?.opponent.internalPersonId, RONJA);
    });

    it("sees the matches from the other side for an opponent", async () => {
      const { privateRecord } = await loadCompetitorRecord(db.pool(), RONJA);
      assert.deepEqual(privateRecord.summary, { wins: 1, losses: 2, winPercentage: 33 });
      assert.equal(privateRecord.matches[0]?.opponent.internalPersonId, AINO);
    });
  });

  describe("who is a competitor and has a public page (BR-REC-003)", () => {
    it("is someone with results, while visible and not erased", async () => {
      assert.ok(await hasPage(AINO));
      assert.ok(await hasPage(RONJA));
      await db
        .pool()
        .query("UPDATE persons SET public_page_visible = false WHERE id = $1", [RONJA]);
      assert.ok(!(await hasPage(RONJA)));
      await db.pool().query("UPDATE persons SET erased_at = now() WHERE id = $1", [PINJA]);
      assert.ok(!(await hasPage(PINJA)));
      assert.deepEqual(await loadPublicPageIds(db.pool(), [AINO, RONJA, PINJA]), new Set([AINO]));
    });

    it("AC-REC-018, AC-REC-015: needs an individual entry or result in a shown competition", async () => {
      const lauri = await person("Lauri", "Peltonen");
      await db.pool().query("DELETE FROM entry_participants WHERE person_id = $1", [lauri]);
      assert.ok(!(await hasPage(lauri)));

      // A kata placement and a won team match count for nothing.
      const competition = "0193a5c0-0000-7000-8000-000000000207";
      for (const [id, type] of [
        ["0193a5c0-0000-7000-8000-0000000fd001", "kata"],
        ["0193a5c0-0000-7000-8000-0000000fd002", "team"],
      ]) {
        await db.pool().query(
          `INSERT INTO categories (id, competition_id, entry_type, code, name_fi, gender, position,
                                 created_at, updated_at)
         VALUES ($1, $2, $3, 'X', 'X', 'mixed', 99, now(), now())`,
          [id, competition, type],
        );
      }
      await db.pool().query(
        `INSERT INTO placements (id, competition_id, category_id, position, person_id,
                               name_as_received, entry_type, created_at, updated_at)
       VALUES ('0193a5c0-0000-7000-8000-0000000fd101', $1,
               '0193a5c0-0000-7000-8000-0000000fd001', 1, $2, 'Lauri Peltonen', 'kata',
               now(), now())`,
        [competition, lauri],
      );
      await db.pool().query(
        `INSERT INTO matches (id, competition_id, category_id, status, contestant2_person_id,
                            contestant1_name_as_received, contestant2_name_as_received,
                            win_reason, winner, created_at, updated_at)
       VALUES ('0193a5c0-0000-7000-8000-0000000fd201', $1,
               '0193a5c0-0000-7000-8000-0000000fd002', 'finished', $2, 'Tuomas Lahtinen',
               'Lauri Peltonen', 'score', 2, now(), now())`,
        [competition, lauri],
      );
      assert.ok(!(await hasPage(lauri)));
      const { publicRecord, privateRecord } = await loadCompetitorRecord(db.pool(), lauri);
      assert.deepEqual(publicRecord.history, []);
      assert.deepEqual(privateRecord.matches, []);

      // The same match in an individual category makes him a competitor.
      await db
        .pool()
        .query("UPDATE categories SET entry_type = 'individual' WHERE id = $1", [
          "0193a5c0-0000-7000-8000-0000000fd002",
        ]);
      assert.ok(await hasPage(lauri));
      assert.equal((await loadCompetitorRecord(db.pool(), lauri)).privateRecord.summary.wins, 1);
    });

    it("AC-REC-015: a registered entry is enough, a withdrawn one is not", async () => {
      const { rows } = await db.pool().query<{ id: string; person_id: string }>(
        `SELECT e.id, ep.person_id FROM entries e
         JOIN entry_participants ep ON ep.entry_id = e.id
         JOIN competitions c ON c.id = e.competition_id
        WHERE e.status = 'registered' AND c.status = 'published'
          AND (SELECT count(*) FROM entry_participants x WHERE x.person_id = ep.person_id) = 1
          AND NOT EXISTS (SELECT 1 FROM placements p WHERE p.person_id = ep.person_id)
        ORDER BY e.id LIMIT 1`,
      );
      const entry = rows[0];
      assert.ok(entry);
      assert.ok(await hasPage(entry.person_id));
      // Not held yet, so the history is still empty.
      assert.deepEqual(
        (await loadCompetitorRecord(db.pool(), entry.person_id)).publicRecord.history,
        [],
      );
      await db.pool().query("UPDATE entries SET status = 'withdrawn' WHERE id = $1", [entry.id]);
      assert.ok(!(await hasPage(entry.person_id)));
    });

    it("AC-REC-015: a draw is not a result, so the entry stays in the history", async () => {
      const { rows } = await db.pool().query<{
        person_id: string;
        competition_id: string;
        category_id: string;
        name: string;
      }>(
        `SELECT ep.person_id, e.competition_id, e.category_id, c.name FROM entries e
         JOIN entry_participants ep ON ep.entry_id = e.id
         JOIN competitions c ON c.id = e.competition_id
         JOIN categories k ON k.id = e.category_id
        WHERE e.status = 'registered' AND c.status = 'published' AND k.entry_type = 'individual'
          AND NOT EXISTS (SELECT 1 FROM matches m WHERE m.competition_id = c.id)
          AND NOT EXISTS (SELECT 1 FROM placements p WHERE p.competition_id = c.id)
        ORDER BY e.id LIMIT 1`,
      );
      const entry = rows[0];
      assert.ok(entry);
      await db
        .pool()
        .query("UPDATE competitions SET status = 'completed' WHERE id = $1", [
          entry.competition_id,
        ]);
      // A scheduled match and a bye, as in an upload that has only the draw.
      for (const [id, status, isBye] of [
        ["0193a5c0-0000-7000-8000-0000000fd301", "scheduled", false],
        ["0193a5c0-0000-7000-8000-0000000fd302", "finished", true],
      ]) {
        await db.pool().query(
          `INSERT INTO matches (id, competition_id, category_id, status, is_bye,
                              contestant1_person_id, contestant1_name_as_received,
                              created_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, 'X', now(), now())`,
          [id, entry.competition_id, entry.category_id, status, isBye, entry.person_id],
        );
      }
      const { publicRecord } = await loadCompetitorRecord(db.pool(), entry.person_id);
      assert.deepEqual(
        publicRecord.history.map((row) => [row.competition.name, row.placement]),
        [[entry.name, null]],
      );
      assert.equal(publicRecord.summary.competitions, 0);
    });
  });
});
