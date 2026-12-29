// The results import against real PostgreSQL with the repository's migrations and seed
// (features/results-interface.md, features/results-judoshiai-files.md). "The files" are the folders
// of packages/db/seed/judoshiai, made for Savon Judo 2026.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import {
  createTransactionRunner,
  demoCompetition,
  migrate,
  readSeedSources,
  seed,
  testClock,
  type TransactionRunner,
  type Tx,
} from "@judokisa/db";
import { onDsql, throwAwayDatabase } from "@judokisa/db/testing";
import { encodeEntryId } from "@judokisa/format";
import { createLogger } from "@judokisa/log";
import type { CompetitionResults, ResultClass, ResultMatch } from "@judokisa/results";
import { loadPublicPageIds } from "../../src/records/competitor.ts";
import { loadCompetitorRecord, loadRecordFacts } from "../../src/records/repository.ts";
import { loadClassResults } from "../../src/results/public-repository.ts";
import {
  checkResults,
  importResults,
  type ImportOutcome,
  type ImportWarningCode,
  type ReceivedResults,
} from "../../src/results/import.ts";
import type { Database } from "../../src/route.ts";
import { runLocalImport } from "../../src/results/local-import.ts";
import { readResultFiles } from "../../src/results/read-files.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const fixtures = join(root, "packages/db/seed/judoshiai");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const SAVON = id(207);
const AINO = id(4004);
const AINO_ENTRY = id(4711);

const RESULT_TABLES = [
  "matches",
  "placements",
  "result_sets",
  "result_classes",
  "result_competitors",
  "competition_results",
  "results_uploads",
];
const RESTORED = [...RESULT_TABLES, "audit_entries", "entries", "persons"];

let logs: string[] = [];
const log = createLogger({ sink: (line) => logs.push(line) });

async function query<Row extends Record<string, unknown>>(text: string, values: unknown[] = []) {
  return (await db.pool().query<Row>(text, values)).rows;
}

const count = async (table: string, condition = "true") =>
  Number((await query(`SELECT count(*) AS n FROM ${table} WHERE ${condition}`))[0]?.["n"]);

type FileMap = Map<string, Uint8Array>;
async function files(folder: string): Promise<FileMap> {
  const names = await readdir(join(fixtures, folder));
  return new Map(
    await Promise.all(
      names.map(async (name) => [name, await readFile(join(fixtures, folder, name))] as const),
    ),
  );
}

async function received(content: FileMap): Promise<ReceivedResults> {
  const read = await readResultFiles(db.pool(), SAVON, content);
  assert.ok(read?.ok);
  return { competitionId: SAVON, results: read.results, warnings: read.warnings };
}
const fromFolder = async (folder: string) => received(await files(folder));

const EVERY_WARNING: ImportWarningCode[] = [
  "placements_disagree",
  "unknown_competitor",
  "unfinished_class",
  "date_unreadable",
  "unlinked_competitor",
  "unmatched_class",
  "missing_class",
];

interface PublishOptions {
  transactions?: TransactionRunner;
  replaces?: string | null;
  acceptedWarnings?: ImportWarningCode[];
}

/** Publishes in place of what is shown now, unless `replaces` says otherwise. */
async function publish(
  results: ReceivedResults,
  { transactions, replaces, acceptedWarnings = EVERY_WARNING }: PublishOptions = {},
): Promise<ImportOutcome> {
  return importResults(
    { db: db.pool(), transactions: transactions ?? createTransactionRunner(db.pool()), clock, log },
    {
      ...results,
      replaces: replaces === undefined ? await shownSet() : replaces,
      acceptedWarnings,
      uploadedByAccountId: null,
      via: "local_import",
    },
  );
}

async function published(results: ReceivedResults, options?: PublishOptions): Promise<string> {
  const outcome = await publish(results, options);
  assert.equal(outcome.outcome, "published");
  assert.ok("resultSetId" in outcome);
  return outcome.resultSetId;
}

const shownSet = async () =>
  (
    await query<{ id: string }>(
      "SELECT current_result_set_id AS id FROM competition_results WHERE competition_id = $1",
      [SAVON],
    )
  )[0]?.id ?? null;

/** The places of a class of the shown results, as "3 Name". */
const places = async (slug: string) =>
  (
    await query<{ place: string }>(
      `SELECT p.position || ' ' || p.name_as_received AS place
         FROM competition_results s
         JOIN result_classes k ON k.result_set_id = s.current_result_set_id
         JOIN placements p ON p.result_class_id = k.id
        WHERE s.competition_id = $1 AND k.slug = $2 ORDER BY 1`,
      [SAVON, slug],
    )
  ).map(({ place }) => place);

const BRONZE_BEFORE = ["3 Oskari TERVAOJA", "3 Tuukka VAAHTERASALO"];
const BRONZE_AFTER = ["3 Aapo SAARIKOSKI", "3 Oskari TERVAOJA"];
const bronzes = async () => (await places("p15-50")).filter((place) => place.startsWith("3"));

/** Every row in the result tables belongs to the shown set. */
async function assertNothingLeftOver() {
  const shown = await shownSet();
  assert.deepEqual(
    (await query<{ id: string }>("SELECT id FROM result_sets")).map((row) => row.id),
    [shown],
  );
  for (const table of ["result_classes", "result_competitors", "matches", "placements"]) {
    const others = table.startsWith("result_") ? "true" : `competition_id = '${SAVON}'`;
    assert.equal(
      await count(table, `${others} AND result_set_id IS DISTINCT FROM '${String(shown)}'`),
      0,
      table,
    );
  }
}

/** Runs `step` before each write transaction, with its name and number from 1. */
function interrupted(step: (name: string, number: number) => Promise<void> | void) {
  const runner = createTransactionRunner(db.pool());
  let number = 0;
  return {
    write: async <T>(name: string, fn: (tx: Tx) => Promise<T>) => {
      number += 1;
      await step(name, number);
      return runner.write(name, fn);
    },
  };
}

const NO_SCORE = { ippon: 0, wazaAri: 0, yuko: 0, shido: 0, hansokuMake: false };
const match = (number: number, extra: Partial<ResultMatch> = {}): ResultMatch => ({
  key: `a/${String(number)}`,
  number,
  status: "finished",
  blue: "c1",
  white: "c2",
  isBye: false,
  winner: "blue",
  winReason: "unknown",
  techniqueType: null,
  goldenScore: false,
  durationSeconds: null,
  score: null,
  place: null,
  ...extra,
});

const neutral = (...classes: ResultClass[]): ReceivedResults => ({
  competitionId: SAVON,
  results: { source: "judoshiai_files", classes } satisfies CompetitionResults,
  warnings: [],
});

/** Made-up results written by hand, with little known. */
const handWritten = () =>
  neutral({
    key: "a",
    name: "T18-57",
    status: "finished",
    structure: null,
    competitors: [
      {
        ref: "c1",
        firstName: "Aino",
        lastName: "Koskinen",
        club: "Seinäjoen JS",
        entryId: AINO_ENTRY,
        withdrawn: false,
      },
      {
        ref: "c2",
        firstName: "Ronja",
        lastName: "Saarinen",
        club: null,
        entryId: null,
        withdrawn: true,
      },
      // In no match and without a place.
      { ref: "c3", firstName: null, lastName: null, club: null, entryId: null, withdrawn: false },
    ],
    placements: [{ position: 1, ref: "c1" }],
    matches: [
      match(1),
      match(2, {
        winner: "white",
        winReason: "score",
        techniqueType: "throw",
        goldenScore: true,
        durationSeconds: 35,
        score: { blue: { ...NO_SCORE, shido: 2 }, white: { ...NO_SCORE, wazaAri: 1 } },
      }),
    ],
  });

/** A class that Judokisa doesn't know, from a source that gives the structure. */
const joinedClass: ResultClass = {
  key: "b",
  name: "P11-27/30",
  status: "in_progress",
  structure: "knockout",
  competitors: [],
  placements: [],
  matches: [
    match(1, {
      key: "b/1",
      status: "scheduled",
      blue: null,
      white: null,
      winner: null,
      winReason: null,
      place: { phase: "main", pool: null, round: "semi_final", slot: 2 },
    }),
  ],
};

describe("results import", () => {
  before(async () => {
    const transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    await snapshotTables(db.pool(), RESTORED);
  });
  beforeEach(async () => {
    await restoreTables(db.pool(), RESTORED);
    logs = [];
  });

  describe("AC-RES-016: only an entry ID links", () => {
    const LICENCE = "20260042";

    it("a licence number, another competition's entry and another person's entry link nobody", async () => {
      const content = await files("completed");
      const competitors = JSON.parse(new TextDecoder().decode(content.get("competitors.json"))) as {
        id: string;
        last: string;
        first: string;
      }[];
      const give = (last: string, value: string) => {
        const one = competitors.find((competitor) => competitor.last === last);
        assert.ok(one, last);
        one.id = value;
      };
      const [elsewhere] = await query<{ id: string }>(
        "SELECT id FROM entries WHERE competition_id <> $1 ORDER BY id LIMIT 1",
        [SAVON],
      );
      assert.ok(elsewhere);
      // Rasmus Kantolahti's first and last name are neither Aino's nor Koskinen.
      const wrong = [
        ["VUORENSOLA", LICENCE],
        ["SUOLAHTI", encodeEntryId(elsewhere.id)],
        ["KANTOLAHTI", encodeEntryId(AINO_ENTRY)],
      ] as const;
      for (const [last, value] of wrong) give(last, value);
      give("KOSKINEN", "");
      content.set("competitors.json", new TextEncoder().encode(JSON.stringify(competitors)));

      const results = await received(content);
      const checked = await checkResults(db.pool(), results);
      // The three added at the venue, Aino without an ID and these three.
      assert.equal(checked?.counts.linkedCompetitors, 27 - 7);
      const setId = await published(results);

      for (const [last] of wrong) {
        const rows = await query(
          `SELECT entry_id, person_id FROM result_competitors
            WHERE result_set_id = $1 AND last_name_as_received = $2`,
          [setId, last],
        );
        assert.deepEqual(rows, [{ entry_id: null, person_id: null }], last);
        assert.ok(
          (await count("placements", `name_as_received LIKE '% ${last}'`)) === 1,
          "shown in the results",
        );
      }
      let stored = "";
      for (const table of [...RESULT_TABLES, "audit_entries"]) {
        stored += JSON.stringify(
          await query(`SELECT * FROM ${table} WHERE created_at = $1`, [clock.now()]),
        );
      }
      assert.ok(stored.includes("VUORENSOLA"));
      for (const value of [LICENCE, elsewhere.id, AINO_ENTRY, ...wrong.map(([, one]) => one)]) {
        assert.ok(!stored.includes(value));
        assert.ok(!logs.join("\n").includes(value));
      }
      // Aino's entry gives nobody else's results to her.
      const facts = await loadRecordFacts(db.pool(), AINO);
      assert.ok(!facts.matches.some((one) => one.competitionId === SAVON));
      assert.ok(!facts.placements.some((one) => one.competitionId === SAVON));
    });

    it("links an entry in any status, also of an erased person", async () => {
      await query("UPDATE entries SET status = 'withdrawn' WHERE id = $1", [AINO_ENTRY]);
      await query("UPDATE persons SET erased_at = now() WHERE id = $1", [AINO]);
      await published(handWritten());
      assert.equal(await count("result_competitors", `person_id = '${AINO}'`), 1);
      assert.deepEqual(await loadPublicPageIds(db.pool(), [AINO]), new Set());
    });
  });

  describe("AC-RES-020 (import): old or new, never both", () => {
    /** What Aino's record and the bronze medallists of P15 -50 are read from. */
    const seen = async () => {
      const { matches, placements, entries } = await loadRecordFacts(db.pool(), AINO);
      const inOrder = (rows: readonly unknown[]) => rows.map((row) => JSON.stringify(row)).sort();
      return {
        bronzes: await bronzes(),
        record: [matches, placements, entries].map(inOrder),
      };
    };

    it("an import that stops half-way shows nothing, and the next one clears its rows", async () => {
      await published(await fromFolder("completed"));
      const before = await seen();
      assert.deepEqual(before.bronzes, BRONZE_BEFORE);

      const corrected = await fromFolder("corrected");
      // Stops at every point in turn, and can't clean up after itself either.
      for (const last of ["results.write", "results.publish"]) {
        const transactions = interrupted((name, number) => {
          if (name === last && number > 2) throw new Error("stopped");
          if (name === "results.remove") throw new Error("stopped");
        });
        await assert.rejects(publish(corrected, { transactions }), /stopped/);
        assert.deepEqual(await seen(), before);
      }
      assert.equal(await count("result_sets"), 3);

      await published(corrected);
      assert.deepEqual(await bronzes(), BRONZE_AFTER);
      await assertNothingLeftOver();
    });

    it("an import that fails removes its own rows", async () => {
      await published(await fromFolder("completed"));
      const transactions = interrupted((name) => {
        if (name === "results.publish") throw new Error("stopped");
      });
      await assert.rejects(publish(await fromFolder("corrected"), { transactions }), /stopped/);
      await assertNothingLeftOver();
    });

    it("of two imports at the same time one is published and the other gives up", async () => {
      const [completed, corrected] = [await fromFolder("completed"), await fromFolder("corrected")];
      for (const first of [null, "shown"]) {
        await restoreTables(db.pool(), RESTORED);
        const replaces = first === null ? null : await published(handWritten());
        const outcomes = await Promise.all([
          publish(completed, { replaces }),
          publish(corrected, { replaces }),
        ]);
        assert.deepEqual(outcomes.map(({ outcome }) => outcome).sort(), [
          "published",
          "replaced_by_another",
        ]);
        const winner = outcomes[0].outcome === "published" ? BRONZE_BEFORE : BRONZE_AFTER;
        assert.deepEqual(await bronzes(), winner);
        await assertNothingLeftOver();
      }
    });

    it("an import that is overtaken between its batches leaves nothing behind", async () => {
      const [completed, corrected] = [await fromFolder("completed"), await fromFolder("corrected")];
      for (const point of [2, 3, 5, 6]) {
        await restoreTables(db.pool(), RESTORED);
        const transactions = interrupted(async (_, number) => {
          if (number === point) await published(corrected, { replaces: null });
        });
        const { outcome } = await publish(completed, { replaces: null, transactions });
        assert.equal(outcome, "replaced_by_another", String(point));
        assert.deepEqual(await bronzes(), BRONZE_AFTER);
        await assertNothingLeftOver();
      }
    });

    it("refuses to replace other results than the caller saw", async () => {
      const first = await published(await fromFolder("completed"));
      await published(await fromFolder("corrected"));
      for (const replaces of [first, null]) {
        const { outcome } = await publish(handWritten(), { replaces });
        assert.equal(outcome, "replaced_by_another");
      }
      assert.deepEqual(await bronzes(), BRONZE_AFTER);
    });

    it("replaces 1,500 matches and 700 competitors in small transactions", async () => {
      const large = (name: string) =>
        neutral(
          ...Array.from({ length: 50 }, (_, index): ResultClass => {
            const key = `${name}${String(index)}`;
            const refs = Array.from({ length: 14 }, (__, one) => `c${String(one + 1)}`);
            return {
              key,
              name: key,
              status: "finished",
              structure: "unknown",
              competitors: refs.map((ref) => ({
                ref,
                firstName: ref,
                lastName: null,
                club: null,
                entryId: null,
                withdrawn: false,
              })),
              placements: refs.map((ref, place) => ({ ref, position: place + 1 })),
              matches: Array.from({ length: 30 }, (__, one) =>
                match(one + 1, { key: `${key}/${String(one + 1)}` }),
              ),
            };
          }),
        );
      const shownMatches = async () =>
        (
          await query<{ class: string; matches: string }>(
            `SELECT left(k.name_as_received, 1) AS class, count(*) AS matches
               FROM competition_results s
               JOIN result_classes k ON k.result_set_id = s.current_result_set_id
               JOIN matches m ON m.result_class_id = k.id GROUP BY 1`,
          )
        ).map((row) => `${row.class} ${row.matches}`);
      await published(large("a"));

      const runner = createTransactionRunner(db.pool());
      let largest = 0;
      const readers = new Set<string>();
      const counting: TransactionRunner = {
        write: async (name, fn) => {
          readers.add((await shownMatches()).join());
          return runner.write(name, async (tx) => {
            let changed = 0;
            const result = await fn({
              query: async <Row extends Record<string, unknown>>(
                text: string,
                values?: unknown[],
              ) => {
                const answer = await tx.query<Row>(text, values);
                if (!text.startsWith("SELECT")) changed += answer.rowCount ?? 0;
                return answer;
              },
            });
            largest = Math.max(largest, changed);
            return result;
          });
        },
      };
      await published(large("b"), { transactions: counting });
      assert.deepEqual([...readers], ["a 1500", "b 1500"]);
      assert.ok(largest > 0 && largest <= 3000, String(largest));
      assert.deepEqual(await shownMatches(), ["b 1500"]);
      assert.equal(await count("result_competitors"), 700);
      await assertNothingLeftOver();
    });

    it("every transaction can be retried", async () => {
      const retried = new Set<string>();
      const transactions = createTransactionRunner(db.pool(), {
        forcedConflicts: ["results.start", "results.write", "results.publish", "results.remove"],
        onRetry: ({ name }) => retried.add(name),
      });
      await published(await fromFolder("completed"), { transactions });
      await published(await fromFolder("corrected"), { transactions });
      assert.equal(retried.size, 4);
      assert.equal(await count("matches", `result_set_id IS NOT NULL`), 39);
      assert.equal(await count("audit_entries", "action = 'results_published'"), 2);
      await assertNothingLeftOver();
    });
  });

  describe("sending again (BR-RES-023, BR-RES-025)", () => {
    it("the shown results change nothing, and an earlier version is shown again", async () => {
      const [completed, corrected] = [await fromFolder("completed"), await fromFolder("corrected")];
      const first = await published(completed);
      const state = async () =>
        JSON.stringify(
          await Promise.all(RESULT_TABLES.map((table) => query(`SELECT * FROM ${table}`))),
        );
      const before = await state();
      assert.deepEqual(await publish(completed), { outcome: "unchanged", resultSetId: first });
      // Also when the answer to the first try was lost.
      const { outcome } = await publish(completed, { replaces: null });
      assert.equal(outcome, "unchanged");
      assert.equal(await state(), before);

      await published(corrected);
      const again = await published(completed);
      assert.notEqual(again, first);
      assert.deepEqual(await bronzes(), BRONZE_BEFORE);
      assert.equal(await count("results_uploads"), 2);
      assert.equal(await count("results_uploads", `result_set_id = '${again}'`), 1);
      await assertNothingLeftOver();
    });

    it("replaces the seeded results of this competition only", async () => {
      const others = `competition_id <> '${SAVON}'`;
      const before = [await count("matches", others), await count("placements", others)];
      assert.ok((await count("matches", `competition_id = '${SAVON}'`)) > 0);
      await published(await fromFolder("completed"));
      await assertNothingLeftOver();
      assert.deepEqual([await count("matches", others), await count("placements", others)], before);
      const { placements } = await loadRecordFacts(db.pool(), AINO);
      assert.equal(placements.filter((one) => one.competitionId === SAVON).length, 1);
    });
  });

  describe("AC-RES-019: seeded results are replaced", () => {
    const savonRow = async () => {
      const { privateRecord } = await loadCompetitorRecord(db.pool(), AINO);
      return privateRecord.history
        .filter((row) => row.competition.id === SAVON)
        .map((row) => [row.category.code, row.weightClass, row.placement, row.wins, row.losses]);
    };

    it("AC-RES-019: Aino's figures stay, and Savon Judo 2026 is there once", async () => {
      const before = await loadCompetitorRecord(db.pool(), AINO);
      assert.deepEqual(before.privateRecord.summary, { wins: 17, losses: 6, winPercentage: 74 });
      await published(await fromFolder("completed"));
      const after = await loadCompetitorRecord(db.pool(), AINO);
      // Only the way to the class is new (BR-REC-023).
      assert.deepEqual(
        {
          ...after.publicRecord,
          history: after.publicRecord.history.map((row) => ({ ...row, classKey: null })),
        },
        before.publicRecord,
      );
      assert.equal(after.publicRecord.summary.competitions, 7);
      assert.deepEqual(after.privateRecord.summary, before.privateRecord.summary);
      assert.deepEqual(await savonRow(), [["T18", "-57", 1, 3, 0]]);
      // How each was won and in which round doesn't change either. The files have no trusted
      // technique for the waza-ari (BR-RES-020), and spell last names in capitals.
      const matches = (record: typeof after) =>
        record.privateRecord.matches.map((one) => [
          one.opponent.name?.toLowerCase(),
          one.result,
          one.winningScore,
          one.round,
        ]);
      assert.deepEqual(matches(after), matches(before));
    });

    it("BR-RES-027: the figures change with the shown results", async () => {
      await published(handWritten());
      // Won one without score data, and lost one.
      assert.deepEqual(await savonRow(), [["T18", "-57", 1, 1, 1]]);
      const { publicRecord } = await loadCompetitorRecord(db.pool(), AINO);
      assert.equal(publicRecord.summary.winsByScore.notAvailable, 1);
    });

    it("BR-REC-023: a row names the class page of the published results, and only then", async () => {
      const savonKeys = async () => {
        const { publicRecord, privateRecord } = await loadCompetitorRecord(db.pool(), AINO);
        const own = (rows: readonly { competition: { id: string }; classKey: string | null }[]) =>
          rows.filter((row) => row.competition.id === SAVON).map((row) => row.classKey);
        return {
          rows: own(publicRecord.history),
          matches: [...new Set(own(privateRecord.matches))],
        };
      };
      // The seeded results have no class page.
      assert.deepEqual(await savonKeys(), { rows: [null], matches: [null] });
      await published(await fromFolder("completed"));
      assert.deepEqual(await savonKeys(), { rows: ["t18-57"], matches: ["t18-57"] });
      assert.ok(await loadClassResults(db.pool(), SAVON, "t18-57"));

      // Two classes of the results for one category and weight class.
      const [one] = handWritten().results.classes;
      assert.ok(one);
      await published(neutral(one, { ...one, key: "b", name: "T18 -57", matches: [] }));
      assert.deepEqual((await savonKeys()).rows, ["t18-57", "t18-57-2"]);
    });

    it("BR-RES-022: a class that matches no category counts under the name received", async () => {
      const [one] = handWritten().results.classes;
      assert.ok(one);
      // Only this result makes her a competitor.
      await query("DELETE FROM matches");
      await query("DELETE FROM placements");
      await query("UPDATE entries SET status = 'withdrawn' WHERE id = $1", [AINO_ENTRY]);
      assert.deepEqual(await loadPublicPageIds(db.pool(), [AINO]), new Set());
      for (const placements of [one.placements, []]) {
        await published(neutral({ ...one, name: "T18-52/57", placements }));
        assert.deepEqual(await savonRow(), [["T18-52/57", null, placements.length || null, 1, 1]]);
        assert.deepEqual(await loadPublicPageIds(db.pool(), [AINO]), new Set([AINO]));
      }
    });

    it("BR-RES-019: a match counts against someone whom the source doesn't name", async () => {
      const [one] = handWritten().results.classes;
      assert.ok(one);
      await query("DELETE FROM matches");
      await query("DELETE FROM placements");
      await query("UPDATE entries SET status = 'withdrawn' WHERE id = $1", [AINO_ENTRY]);
      await published(neutral({ ...one, placements: [], matches: [match(1, { white: "c3" })] }));
      const { matches, summary } = (await loadCompetitorRecord(db.pool(), AINO)).privateRecord;
      assert.deepEqual([summary.wins, summary.losses], [1, 0]);
      assert.deepEqual(matches[0]?.opponent, { name: null, club: null, internalPersonId: null });
      assert.deepEqual(await loadPublicPageIds(db.pool(), [AINO]), new Set([AINO]));
    });

    it("BR-RES-024: a record read while results are published is of one set", async () => {
      const seeded = await loadRecordFacts(db.pool(), AINO);
      let reads = 0;
      const publishing: Database = {
        query: async <Row extends Record<string, unknown>>(text: string, values?: unknown[]) => {
          const answer = await db.pool().query<Row>(text, values);
          reads += 1;
          if (reads === 1) await published(handWritten());
          return answer;
        },
      } as Database;
      assert.deepEqual(await loadRecordFacts(publishing, AINO), seeded);
      // One statement sees the database at one moment.
      assert.equal(reads, 1);
      assert.notDeepEqual(await loadRecordFacts(db.pool(), AINO), seeded);
    });
  });

  describe("AC-RES-024 (import): results don't depend on JudoShiai's format", () => {
    it("hand-written results are saved as received, and again without duplicates", async () => {
      const setId = await published(handWritten());
      const [category] = await query<{ id: string }>(
        "SELECT id FROM categories WHERE competition_id = $1 AND code = 'T18'",
        [SAVON],
      );
      assert.deepEqual(await query("SELECT source, competition_id FROM result_sets"), [
        { source: "judoshiai_files", competition_id: SAVON },
      ]);
      assert.deepEqual(
        await query(
          `SELECT source_key, slug, name_as_received, category_id, weight_class, status,
                  competitor_count, structure FROM result_classes`,
        ),
        [
          {
            source_key: "a",
            slug: "t18-57",
            name_as_received: "T18-57",
            category_id: category?.id,
            weight_class: "-57",
            status: "finished",
            competitor_count: 3,
            structure: "best_of_three",
          },
        ],
      );
      assert.deepEqual(
        await query(
          `SELECT ref, first_name_as_received AS first, last_name_as_received AS last,
                  club_as_received AS club, entry_id, person_id, withdrawn
             FROM result_competitors ORDER BY ref`,
        ),
        [
          {
            ref: "c1",
            first: "Aino",
            last: "Koskinen",
            club: "Seinäjoen JS",
            entry_id: AINO_ENTRY,
            person_id: AINO,
            withdrawn: false,
          },
          {
            ref: "c2",
            first: "Ronja",
            last: "Saarinen",
            club: null,
            entry_id: null,
            person_id: null,
            withdrawn: true,
          },
          {
            ref: "c3",
            first: null,
            last: null,
            club: null,
            entry_id: null,
            person_id: null,
            withdrawn: false,
          },
        ],
      );
      const matches = await query(
        `SELECT source_key, sequence, winner, win_reason, technique_type, golden_score, duration_s,
                contestant1_ref, contestant1_person_id,
                contestant1_name_as_received, contestant2_ref, contestant2_name_as_received,
                contestant1_shido, contestant2_waza_ari
           FROM matches WHERE result_set_id = $1 ORDER BY sequence`,
        [setId],
      );
      const same = {
        contestant1_ref: "c1",
        contestant1_person_id: AINO,
        contestant1_name_as_received: "Aino Koskinen",
        contestant2_ref: "c2",
        contestant2_name_as_received: "Ronja Saarinen",
      };
      assert.deepEqual(matches, [
        {
          ...same,
          source_key: "a/1",
          sequence: 1,
          winner: 1,
          win_reason: "unknown",
          technique_type: null,
          golden_score: false,
          duration_s: null,
          contestant1_shido: null,
          contestant2_waza_ari: null,
        },
        {
          ...same,
          source_key: "a/2",
          sequence: 2,
          winner: 2,
          win_reason: "score",
          technique_type: "throw",
          golden_score: true,
          duration_s: 35,
          contestant1_shido: 2,
          contestant2_waza_ari: 1,
        },
      ]);

      assert.equal((await publish(handWritten())).outcome, "unchanged");
      assert.equal(await count("matches", "result_set_id IS NOT NULL"), 2);
      assert.equal(await count("placements", "result_set_id IS NOT NULL"), 1);
    });

    it("keeps an unknown class under its name, and the structure that a source gives", async () => {
      await published(neutral(joinedClass));
      assert.deepEqual(
        await query("SELECT slug, name_as_received, category_id, structure FROM result_classes"),
        [
          {
            slug: "p11-27-30",
            name_as_received: "P11-27/30",
            category_id: null,
            structure: "knockout",
          },
        ],
      );
      assert.deepEqual(
        await query(
          `SELECT phase, pool, round, slot, status, category_id FROM matches
            WHERE result_set_id IS NOT NULL`,
        ),
        [
          {
            phase: "main",
            pool: null,
            round: "semi_final",
            slot: 2,
            status: "scheduled",
            category_id: null,
          },
        ],
      );
    });
  });

  it("publishes only when every warning is accepted, and records the upload", async () => {
    const results = await fromFolder("completed");
    const before = await count("matches");
    assert.deepEqual(await publish(results, { acceptedWarnings: [] }), {
      outcome: "warnings_not_accepted",
      codes: ["unlinked_competitor"],
    });
    assert.equal(await count("matches"), before);
    assert.equal(await count("result_sets"), 0);

    const setId = await published(results, { acceptedWarnings: ["unlinked_competitor"] });
    const [upload] = await query("SELECT * FROM results_uploads");
    assert.equal(upload?.["result_set_id"], setId);
    assert.equal(upload["status"], "processed");
    assert.deepEqual(JSON.parse(String(upload["report"])), {
      counts: { classes: 5, competitors: 27, linkedCompetitors: 24, matches: 37, placements: 25 },
      warnings: [{ code: "unlinked_competitor", className: "T18-57", count: 3 }],
    });
    const audit = await query(
      "SELECT entity_id, actor_account_id, via FROM audit_entries WHERE action = 'results_published'",
    );
    assert.deepEqual(audit, [
      { entity_id: upload["id"], actor_account_id: null, via: "local_import" },
    ]);
    const line = JSON.parse(logs[0] ?? "") as Record<string, unknown>;
    assert.equal(logs.length, 1);
    assert.deepEqual(
      [line["event"], line["resultSetId"], line["competitors"], line["rejectedFields"]],
      ["results.published", setId, 27, undefined],
    );
  });

  it("saves every class of the trial run", async () => {
    await published(await fromFolder("trial-run"));
    assert.equal(await count("result_classes"), 18);
    assert.ok((await count("result_competitors", "withdrawn")) > 0);
  });

  it("knows no other competition", async () => {
    const unknown = { ...handWritten(), competitionId: id(299) };
    assert.equal(await checkResults(db.pool(), unknown), null);
    assert.equal((await publish(unknown)).outcome, "competition_not_found");
    assert.equal(await readResultFiles(db.pool(), id(299), new Map()), null);
  });

  // The command refuses every database that isn't on this computer.
  describe("AC-RES-025: importing a folder locally", { skip: onDsql }, () => {
    const run = async (folder: string, ...more: string[]) => {
      const lines: string[] = [];
      const code = await runLocalImport({
        args: ["savon-judo-2026", folder, ...more],
        env: { JUDOKISA_ENV: "local", ...db.env() },
        workingFolder: fixtures,
        print: (line) => lines.push(line),
      });
      return { code, lines };
    };
    const COUNTS = "  Classes 5, competitors 27, linked 24, matches 37, placements 25";

    it("prints counts and codes only, and publishes when the warnings are accepted", async () => {
      assert.deepEqual(await run("completed"), {
        code: 1,
        lines: [
          COUNTS,
          "  Warning unlinked_competitor: 3",
          "✗ Nothing was published. To accept the warnings, add --accept-warnings",
        ],
      });
      assert.equal(await shownSet(), null);

      const accepted = await run("completed", "--accept-warnings");
      assert.deepEqual(accepted, {
        code: 0,
        lines: [COUNTS, "  Warning unlinked_competitor: 3", "✓ Published"],
      });
      assert.equal(await count("result_classes"), 5);

      const again = await run("completed");
      assert.equal(again.code, 0);
      assert.equal(again.lines.at(-1), "✓ These results are shown already: nothing changed");
    });

    it("sample-data.md §2.8: the demo's results are in its competitors' records", async () => {
      const lines: string[] = [];
      const code = await runLocalImport({
        args: [demoCompetition, "demo", "--accept-warnings"],
        env: { JUDOKISA_ENV: "local", ...db.env() },
        workingFolder: fixtures,
        print: (line) => lines.push(line),
      });
      assert.deepEqual([code, lines.at(-1)], [0, "✓ Published"]);
      assert.equal(
        lines[0],
        "  Classes 18, competitors 104, linked 101, matches 138, placements 65",
      );

      const recordOf = async (first: string, last: string) => {
        const [person] = await query<{ id: string }>(
          "SELECT id FROM persons WHERE first_name = $1 AND last_name = $2",
          [first, last],
        );
        assert.ok(person);
        assert.ok((await loadPublicPageIds(db.pool(), [person.id])).has(person.id));
        const { publicRecord, privateRecord } = await loadCompetitorRecord(db.pool(), person.id);
        assert.equal(publicRecord.summary.competitions, 1);
        assert.equal(privateRecord.history.length, 1);
        const { wins, losses } = privateRecord.summary;
        const byScore: number[] = Object.values({ ...publicRecord.summary.winsByScore });
        assert.equal(
          byScore.reduce((sum, some) => sum + some, 0),
          wins,
        );
        const [row] = privateRecord.history;
        return [row?.category.code, row?.weightClass, row?.placement, wins, losses];
      };
      assert.deepEqual(await recordOf("Kaisla", "Koskenniska"), ["T18", "-57", 1, 3, 0]);
      // A class joined at the venue.
      assert.deepEqual(await recordOf("Milja", "Mäntyharju"), ["T11-25/36", null, 1, 3, 1]);

      const { privateRecord } = await loadCompetitorRecord(db.pool(), AINO);
      assert.deepEqual(privateRecord.summary, { wins: 17, losses: 6, winPercentage: 74 });
    });

    it("tells what is wrong with the files by code and place", async () => {
      const refused = await run("invalid-no-matches");
      assert.deepEqual(refused, {
        code: 1,
        lines: ["✗ The files were refused:", "  file_missing matches.json"],
      });
      assert.equal(await shownSet(), null);
    });

    it("refuses to run against a database that is not the local stack", () => {
      const local = "postgres://localhost:1/none";
      for (const [environment, url] of [
        [undefined, local],
        ["", local],
        ["preview", local],
        ["staging", local],
        ["production", local],
        ["local", undefined],
        ["local", "postgres://db.example.com/judokisa"],
        ["local", "postgres://localhost/judokisa?host=db.example.com"],
        ["local", "postgres:///judokisa"],
      ]) {
        const env: Record<string, string> = { PATH: process.env["PATH"] ?? "" };
        if (environment !== undefined) env["JUDOKISA_ENV"] = environment;
        if (url !== undefined) env["DATABASE_URL"] = url;
        const result = spawnSync(
          process.execPath,
          [join(root, "apps/api/bin/import-results.ts"), "savon-judo-2026", "x"],
          { env, encoding: "utf8", timeout: 20_000 },
        );
        assert.equal(result.status, 2, `${String(environment)} ${String(url)}`);
        assert.match(result.stdout, /runs only on the local stack/);
        assert.ok(!result.stdout.includes("example.com"));
      }
    });
  });
});
