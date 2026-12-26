// listCompetitionResults, getClassResults and the Results tab against real PostgreSQL with the
// repository's migrations and seed (features/results-interface.md). "The files" are the folders of
// packages/db/seed/judoshiai, made for Savon Judo 2026.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { before, beforeEach, describe, it } from "node:test";
import { createTransactionRunner, migrate, readSeedSources, seed, testClock } from "@judokisa/db";
import { throwAwayDatabase } from "@judokisa/db/testing";
import { createLogger } from "@judokisa/log";
import type { ResultClass, ResultMatch } from "@judokisa/results";
import { createApp } from "../../src/app.ts";
import { importResults, type ReceivedResults } from "../../src/results/import.ts";
import type { classResults, competitionResults } from "../../src/results/public.ts";
import { readResultFiles } from "../../src/results/read-files.ts";
import type { Database } from "../../src/route.ts";
import { routes } from "../../src/routes/index.ts";
import { restoreTables, snapshotTables } from "../seeded-tables.ts";
import { testIntegrations } from "../services.ts";

type List = ReturnType<typeof competitionResults>;
type ClassAnswer = ReturnType<typeof classResults>;

const db = throwAwayDatabase();
const root = join(import.meta.dirname, "../../../..");
const clock = testClock(new Date("2026-11-22T10:00:00+02:00"));
const log = createLogger({ sink: () => undefined });

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const SAVON = id(207);
const AINO = id(4004);
const AINO_ENTRY = id(4711);

const CHANGED = [
  "matches",
  "placements",
  "result_sets",
  "result_classes",
  "result_competitors",
  "competition_results",
  "results_uploads",
  "audit_entries",
  "competitions",
  "persons",
];

async function query<Row extends Record<string, unknown>>(text: string, values: unknown[] = []) {
  return (await db.pool().query<Row>(text, values)).rows;
}

async function get(path: string, database: Database = db.pool()): Promise<Response> {
  const app = createApp({
    routes,
    services: {
      ...testIntegrations(clock),
      clock,
      db: database,
      transactions: createTransactionRunner(db.pool()),
    },
    logSink: () => undefined,
  });
  return app.request(`/api/v1/competitions/${path}`);
}

async function answer<T>(path: string): Promise<T> {
  const response = await get(path);
  assert.equal(response.status, 200, await response.clone().text());
  return (await response.json()) as T;
}
const list = (competition = SAVON) => answer<List>(`${competition}/results`);
const classOf = (key: string) => answer<ClassAnswer>(`${SAVON}/results/${key}`);
const tabs = async (key: string) => (await answer<{ tabs: string[] }>(key)).tabs;

async function publish(received: ReceivedResults): Promise<void> {
  const [shown] = await query<{ id: string }>(
    "SELECT current_result_set_id AS id FROM competition_results WHERE competition_id = $1",
    [received.competitionId],
  );
  const { outcome } = await importResults(
    { db: db.pool(), transactions: createTransactionRunner(db.pool()), clock, log },
    {
      ...received,
      replaces: shown?.id ?? null,
      acceptedWarnings: [
        "placements_disagree",
        "unknown_competitor",
        "unfinished_class",
        "date_unreadable",
        "unlinked_competitor",
        "unmatched_class",
        "missing_class",
      ],
      uploadedByAccountId: null,
      via: "local_import",
    },
  );
  assert.equal(outcome, "published");
}

async function publishFolder(folder: string): Promise<void> {
  const path = join(root, "packages/db/seed/judoshiai", folder);
  const files = await Promise.all(
    (await readdir(path)).map(async (name) => [name, await readFile(join(path, name))] as const),
  );
  const read = await readResultFiles(db.pool(), SAVON, new Map(files));
  assert.ok(read?.ok);
  await publish({ competitionId: SAVON, results: read.results, warnings: read.warnings });
}

const publishClasses = (...classes: ResultClass[]) =>
  publish({
    competitionId: SAVON,
    results: { source: "judoshiai_files", classes },
    warnings: [],
  });

/** "3 Nelli Rantakallio" for each placement. */
const places = ({ competitors, placements }: Pick<ClassAnswer, "competitors" | "placements">) =>
  placements.map(({ position, ref }) => {
    const name = competitors.find((one) => one.ref === ref)?.name;
    return `${String(position)} ${String(name)}`;
  });

const named = ({ competitors }: Pick<ClassAnswer, "competitors">, name: string) => {
  const found = competitors.find((one) => one.name === name);
  assert.ok(found, name);
  return found;
};

/** Every field name in an answer. */
function fieldNames(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const one of value) fieldNames(one, found);
  else if (typeof value === "object" && value !== null) {
    for (const [name, one] of Object.entries(value)) {
      found.add(name);
      fieldNames(one, found);
    }
  }
  return found;
}

const match = (number: number, extra: Partial<ResultMatch> = {}): ResultMatch => ({
  key: `source-match-${String(number)}`,
  number,
  status: "finished",
  blue: "source-1",
  white: "source-2",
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

/** Written by hand in the neutral form, with little known. */
const handWritten: ResultClass = {
  key: "source-class",
  name: "T18-57",
  status: "finished",
  structure: null,
  competitors: [
    {
      ref: "source-1",
      firstName: "AINO",
      lastName: "KOSKINEN",
      club: "Seinäjoen JS",
      entryId: AINO_ENTRY,
      withdrawn: false,
    },
    {
      ref: "source-2",
      firstName: "Ronja",
      lastName: "SAARINEN",
      club: null,
      entryId: null,
      withdrawn: false,
    },
    {
      ref: "source-3",
      firstName: null,
      lastName: null,
      club: null,
      entryId: null,
      withdrawn: false,
    },
  ],
  placements: [{ position: 1, ref: "source-1" }],
  matches: [match(1), match(2)],
};

describe("public results", () => {
  before(async () => {
    const transactions = createTransactionRunner(db.pool());
    await migrate(transactions, clock, join(root, "packages/db/migrations"));
    await seed(transactions, join(root, "packages/db/seed"), await readSeedSources(root));
    await snapshotTables(db.pool(), CHANGED);
  });
  beforeEach(() => restoreTables(db.pool(), CHANGED));

  describe("AC-RES-001: placements of every class", () => {
    beforeEach(() => publishFolder("completed"));

    it("AC-RES-001: the list has five classes in category order, each with its placements", async () => {
      const { classes } = await list();
      const order = await query<{ name: string }>(
        `SELECT k.code || w.label AS name
           FROM categories k JOIN category_weight_classes w ON w.category_id = k.id
          WHERE k.competition_id = $1 ORDER BY k.position, w.position`,
        [SAVON],
      );
      const names = classes.map((one) => one.name);
      assert.equal(names.length, 5);
      assert.deepEqual(
        names,
        order.map((row) => row.name).filter((name) => names.includes(name)),
      );
      for (const one of classes) assert.ok(one.placements.some(({ position }) => position === 1));

      const t18 = classes.find((one) => one.key === "t18-57");
      assert.ok(t18);
      assert.equal(t18.category?.code, "T18");
      assert.equal(t18.weightClass, "-57");
      assert.equal(t18.status, "finished");
      const [first, second, ...others] = places(t18);
      assert.deepEqual([first, second], ["1 Aino Koskinen", "2 Ronja Saarinen"]);
      assert.deepEqual(others.slice(0, 2).sort(), ["3 Nelli Rantakallio", "3 Pinja Kallio"]);
      assert.deepEqual(
        t18.placements.map(({ position }) => position),
        [1, 2, 3, 3, 5, 5, 7, 7],
      );
    });

    it("AC-RES-001: P11 -50 has four placements, and names the two who got none", async () => {
      const p11 = await classOf("p11-50");
      assert.equal(p11.placements.length, 4);
      assert.equal(p11.competitors.length, 6);
      assert.ok(p11.competitors.every((one) => one.name !== null));
      const listed = (await list()).classes.find((one) => one.key === "p11-50");
      assert.equal(listed?.competitorCount, 6);
      assert.equal(listed.placements.length, 4);
      // The list names everyone who competed, also the two without a place, for the search.
      assert.deepEqual(
        listed.competitors.map((one) => one.name).sort(),
        p11.competitors.map((one) => one.name).sort(),
      );
      const placed = new Set(listed.placements.map(({ ref }) => ref));
      assert.deepEqual(
        listed.competitors.map((one) => placed.has(one.ref)),
        [true, true, true, true, false, false],
      );
    });

    it("the class holds what its page draws: matches, scores and structure", async () => {
      const p15 = await classOf("p15-50");
      const { rounds } = p15.structure;
      assert.equal(p15.structure.kind, "knockout");
      assert.deepEqual(
        rounds?.map((round) => [round.name, round.matches.length]),
        [
          ["quarter_final", 4],
          ["semi_final", 2],
          ["final", 1],
        ],
      );
      const final = p15.matches.find((one) => one.number === rounds.at(-1)?.matches[0]);
      const winner = final?.winner && final[final.winner];
      assert.equal(p15.competitors.find((one) => one.ref === winner)?.name, "Jesse Suolahti");
      const quarters = p15.matches.filter((one) => rounds[0]?.matches.includes(one.number));
      assert.equal(quarters.filter((one) => one.isBye).length, 1);

      const t18 = await classOf("t18-57");
      const last = t18.matches.find(
        (one) => one.number === t18.structure.rounds?.at(-1)?.matches[0],
      );
      assert.equal(last?.winningScore, "ippon");
      assert.equal(last.durationSeconds, 117);
      assert.ok(t18.matches.some((one) => one.otherReason === "walkover"));

      const [pool] = (await classOf("t15-36")).structure.pools ?? [];
      assert.deepEqual(
        pool?.rows.map(({ wins, points, rank }) => [wins, points, rank]),
        [
          [3, 200, 1],
          [2, 20, 2],
          [1, 1, 3],
          [0, 0, 4],
        ],
      );
    });

    it("BR-RES-007, conventions §10 and §12: headers of both answers", async () => {
      const listed = await get(`${SAVON}/results`);
      assert.equal(listed.headers.get("cache-control"), "public, max-age=5");
      assert.equal(listed.headers.get("access-control-allow-origin"), "*");
      assert.equal(listed.headers.get("x-robots-tag"), null);
      const one = await get(`${SAVON}/results/t18-57`);
      assert.equal(one.headers.get("cache-control"), "public, max-age=5");
      assert.equal(one.headers.get("access-control-allow-origin"), null);
      assert.equal(one.headers.get("x-robots-tag"), "noindex");
      const missing = await get(`${SAVON}/results/t18-99`);
      assert.equal(missing.status, 404);
      assert.equal(missing.headers.get("access-control-allow-origin"), null);
    });
  });

  describe("AC-RES-023: the medal table by club", () => {
    interface Table {
      clubs: { rank: number; name: string; gold: number; silver: number; bronze: number }[];
    }
    const medals = () => answer<Table>(`${SAVON}/club-medals`);

    it("AC-RES-023: two clubs that share 3rd both have a bronze, and equal clubs a rank", async () => {
      await publishFolder("completed");
      const [t18, table] = await Promise.all([classOf("t18-57"), medals()]);
      const thirds = t18.placements
        .filter(({ position }) => position === 3)
        .map(({ ref }) => t18.competitors.find((one) => one.ref === ref)?.club);
      assert.equal(new Set(thirds).size, 2);
      for (const club of thirds) {
        assert.ok((table.clubs.find((one) => one.name === club)?.bronze ?? 0) >= 1, String(club));
      }
      // Every medal of every class is in one club's row.
      const { classes } = await list();
      const given = classes.flatMap((one) => one.placements).filter((one) => one.position <= 3);
      assert.equal(
        table.clubs.reduce((sum, one) => sum + one.gold + one.silver + one.bronze, 0),
        given.length,
      );
      for (const [index, club] of table.clubs.entries()) {
        const before = table.clubs[index - 1];
        if (!before) continue;
        const isEqual =
          before.gold === club.gold &&
          before.silver === club.silver &&
          before.bronze === club.bronze;
        assert.equal(club.rank, isEqual ? before.rank : index + 1);
      }
    });

    it("BR-RES-028: a linked competitor counts for the club of their entry", async () => {
      await publishClasses({
        ...handWritten,
        competitors: handWritten.competitors.map((one) => ({ ...one, club: "Muu Seura" })),
      });
      assert.deepEqual((await medals()).clubs, [
        { rank: 1, name: "Seinäjoen JS", gold: 1, silver: 0, bronze: 0 },
      ]);
    });

    it("BR-RES-001: without results there is no table", async () => {
      const lahti = await answer<{ id: string }>("lahden-marraskuun-judo-2026");
      assert.equal((await get(`${lahti.id}/club-medals`)).status, 404);
    });

    it("conventions §12: other sites can read it", async () => {
      await publishFolder("completed");
      const response = await get(`${SAVON}/club-medals`);
      assert.equal(response.headers.get("access-control-allow-origin"), "*");
      assert.equal(response.headers.get("cache-control"), "public, max-age=5");
    });
  });

  describe("AC-RES-002: no results, no tab", () => {
    const LAHTI = "lahden-marraskuun-judo-2026";
    const is404 = async (competitionId: string) => {
      for (const path of ["results", "results/t18-57"]) {
        assert.equal((await get(`${competitionId}/${path}`)).status, 404, path);
      }
    };

    it("AC-RES-002: without a published upload there is no tab, and 404", async () => {
      const lahti = await answer<{ id: string }>(LAHTI);
      assert.ok(!(await tabs(LAHTI)).includes("results"));
      await is404(lahti.id);
      // Savon Judo 2026 has seeded matches, which are no published results.
      assert.ok(!(await tabs(SAVON)).includes("results"));
      await is404(SAVON);
    });

    it("AC-RES-002: a published competition with results has the tab; a cancelled or draft one doesn't", async () => {
      await publishFolder("completed");
      for (const status of ["completed", "published"]) {
        await query("UPDATE competitions SET status = $2 WHERE id = $1", [SAVON, status]);
        assert.ok((await tabs(SAVON)).includes("results"), status);
        assert.equal((await list()).classes.length, 5);
      }
      await query("UPDATE competitions SET status = 'cancelled' WHERE id = $1", [SAVON]);
      assert.ok(!(await tabs(SAVON)).includes("results"));
      await is404(SAVON);
      await query("UPDATE competitions SET status = 'draft' WHERE id = $1", [SAVON]);
      await is404(SAVON);
    });

    it("AC-RES-002: an unknown competition, class or key is 404", async () => {
      await publishFolder("completed");
      await is404(id(999_999));
      await is404("savon-judo-2026");
      for (const key of ["t18-99", "T18-57", "t18%2057", "%00"]) {
        assert.equal((await get(`${SAVON}/results/${key}`)).status, 404, key);
      }
    });
  });

  describe("AC-RES-008: links and plain names", () => {
    beforeEach(async () => {
      await publishFolder("completed");
      await query(
        "UPDATE persons SET public_page_visible = false WHERE first_name = 'Nelli' AND last_name = 'Rantakallio'",
      );
    });

    it("AC-RES-008: only Aino's name links, and a hidden page looks like an unlinked name", async () => {
      const listed = (await list()).classes.find((one) => one.key === "t18-57");
      assert.ok(listed);
      for (const shown of [listed, await classOf("t18-57")]) {
        assert.equal(named(shown, "Aino Koskinen").publicPageId, AINO);
        const nelli = named(shown, "Nelli Rantakallio");
        assert.deepEqual(Object.keys(nelli), ["ref", "name", "club"]);
        assert.deepEqual(Object.keys(named(shown, "Ronja Saarinen")), Object.keys(nelli));
      }
    });

    it("BR-RES-005, BR-RES-006: only a name that links has the spelling of the entry", async () => {
      await query(
        "UPDATE persons SET last_name = 'RantaKallio' WHERE first_name = 'Nelli' AND last_name = 'Rantakallio'",
      );
      await query("UPDATE persons SET last_name = 'KosKinen' WHERE id = $1", [AINO]);
      const shown = async () => {
        const listed = (await list()).classes.find((one) => one.key === "t18-57");
        assert.ok(listed);
        return [listed, await classOf("t18-57")];
      };
      // Nelli's page is hidden: spelled like the unlinked Ronja's name, from the capitals.
      for (const one of await shown()) {
        named(one, "Nelli Rantakallio");
        named(one, "Ronja Saarinen");
        assert.equal(named(one, "Aino KosKinen").publicPageId, AINO);
      }
      await query("UPDATE persons SET public_page_visible = true");
      for (const one of await shown()) named(one, "Nelli RantaKallio");
      await query("UPDATE persons SET erased_at = now() WHERE id = $1", [AINO]);
      for (const one of await shown()) named(one, "Aino Koskinen");
    });

    it("AC-RES-008: an erased person keeps the name without a link", async () => {
      await query("UPDATE persons SET erased_at = now() WHERE id = $1", [AINO]);
      const aino = named(await classOf("t18-57"), "Aino Koskinen");
      assert.deepEqual(Object.keys(aino), ["ref", "name", "club"]);
    });

    it("AC-RES-008: the answers hold no entry ID, source ID, year of birth or grade", async () => {
      const ids = await query<{ id: string }>(
        `SELECT entry_id::text AS id FROM result_competitors WHERE entry_id IS NOT NULL
         UNION SELECT id::text FROM result_competitors
         UNION SELECT id::text FROM result_classes UNION SELECT id::text FROM result_sets
         UNION SELECT source_key FROM matches WHERE source_key ~ '[^0-9]'
         UNION SELECT person_id::text FROM result_competitors rc JOIN persons p ON p.id = rc.person_id
                WHERE NOT p.public_page_visible`,
      );
      const refs = await query<{ ref: string }>("SELECT DISTINCT ref FROM result_competitors");
      const all = [
        await list(),
        ...(await Promise.all((await list()).classes.map((c) => classOf(c.key)))),
      ];
      const text = JSON.stringify(all);
      for (const { id: secret } of ids) assert.ok(!text.includes(secret), secret);
      const shownRefs = new Set(text.match(/"ref":"[^"]+"/g));
      for (const ref of shownRefs) assert.match(ref, /^"ref":"c\d+"$/);
      assert.ok(refs.length > 0);
      const allowed = [
        ...["publishedAt", "classes", "key", "name", "category", "code", "fi", "en", "weightClass"],
        ...[
          "status",
          "competitorCount",
          "competitors",
          "ref",
          "club",
          "publicPageId",
          "placements",
        ],
        ...["position", "updatedAt", "matches", "number", "blue", "white", "isBye", "winner"],
        ...["winningScore", "otherReason", "goldenScore", "durationSeconds", "score", "ippon"],
        ...["wazaAri", "yuko", "shido", "hansokuMake", "structure", "kind", "rounds", "repechage"],
        ...["bronze", "pools", "rows", "wins", "points", "rank", "withdrew"],
      ];
      assert.deepEqual(
        [...fieldNames(all)].filter((name) => !allowed.includes(name)),
        [],
      );
    });
  });

  it("AC-RES-009: names in capitals are readable, and the received ones are kept", async () => {
    await publishFolder("completed");
    named(await classOf("p15-50"), "Eino Hiekkaniemi");
    named(await classOf("t18-57"), "Ronja Saarinen");
    const kept = await query(
      "SELECT DISTINCT last_name_as_received FROM result_competitors WHERE last_name_as_received IN ('HIEKKANIEMI', 'SAARINEN')",
    );
    assert.equal(kept.length, 2);
  });

  describe("AC-RES-024 (API): results don't depend on JudoShiai's format", () => {
    it("AC-RES-024: hand-written results are shown, without what is not known", async () => {
      await publishClasses(handWritten);
      const one = await classOf("t18-57");
      assert.deepEqual(one.competitors, [
        { ref: "c1", name: "Aino Koskinen", club: "Seinäjoen JS", publicPageId: AINO },
        { ref: "c2", name: "Ronja Saarinen", club: null },
        { ref: "c3", name: null, club: null },
      ]);
      assert.deepEqual(one.placements, [{ position: 1, ref: "c1" }]);
      assert.deepEqual(one.structure, { kind: "best_of_three" });
      assert.deepEqual(one.matches[0], {
        number: 1,
        status: "finished",
        blue: "c1",
        white: "c2",
        isBye: false,
        winner: "blue",
        winningScore: "not_available",
        otherReason: null,
        goldenScore: false,
        durationSeconds: null,
        score: null,
      });
      assert.ok(!JSON.stringify([one, await list()]).includes("source"));
    });

    it("BR-RES-022: a class that matches no category is last, under the name received", async () => {
      const joined = {
        ...handWritten,
        key: "joined",
        name: "P11-27/30",
        status: "in_progress" as const,
        placements: [],
        matches: [],
      };
      await publishClasses(joined, handWritten);
      const { classes } = await list();
      assert.deepEqual(
        classes.map((one) => [one.name, one.category?.code ?? null, one.weightClass, one.status]),
        [
          ["T18-57", "T18", "-57", "finished"],
          ["P11-27/30", null, null, "in_progress"],
        ],
      );
      assert.equal(classes[1]?.competitorCount, 3);
      assert.deepEqual(classes[1].placements, []);
      assert.equal((await classOf(classes[1].key)).category, null);
    });
  });

  it("AC-RES-029: a knock-out is drawn when the one who didn't come is marked, else listed", async () => {
    const competitor = (number: number, firstName: string, lastName: string) => ({
      ref: `source-${String(number)}`,
      firstName,
      lastName,
      club: null,
      entryId: null,
      withdrawn: false,
    });
    const fought = (number: number, winner: number, loser: number) =>
      match(number, { blue: `source-${String(winner)}`, white: `source-${String(loser)}` });
    const absent: ResultClass = {
      ...handWritten,
      competitors: [
        competitor(1, "Aino", "Koskinen"),
        competitor(2, "Ronja", "Saarinen"),
        competitor(3, "Nelli", "Rantakallio"),
        competitor(4, "Pinja", "Kallio"),
      ],
      placements: [
        { position: 1, ref: "source-1" },
        { position: 2, ref: "source-3" },
        { position: 3, ref: "source-4" },
      ],
      matches: [
        { ...fought(1, 1, 2), status: "scheduled", winner: null, winReason: null },
        fought(2, 3, 4),
        fought(3, 1, 3),
      ],
    };

    await publishClasses({
      ...absent,
      competitors: absent.competitors.map((one) => ({
        ...one,
        withdrawn: one.ref === "source-2",
      })),
    });
    const drawn = await classOf("t18-57");
    assert.deepEqual(drawn.structure, {
      kind: "knockout",
      rounds: [
        { name: "semi_final", matches: [1, 2] },
        { name: "final", matches: [3] },
      ],
    });
    // Aino, who had no opponent, is in the final.
    assert.equal(drawn.matches[2]?.blue, named(drawn, "Aino Koskinen").ref);

    await publishClasses(absent);
    const listed = await classOf("t18-57");
    assert.deepEqual(listed.structure, { kind: "unknown" });
    assert.deepEqual(
      listed.matches.map((one) => one.number),
      [1, 2, 3],
    );
  });

  it("BR-RES-024: a set that isn't shown is never read", async () => {
    await publishClasses(handWritten);
    const [other] = [id(888_888)];
    await query(
      `INSERT INTO result_classes (id, result_set_id, source_key, slug, position,
         name_as_received, status, competitor_count, structure, created_at, updated_at)
       VALUES ($1, $1, 'x', 'being-written', 1, 'Being written', 'finished', 0, 'unknown',
               now(), now())`,
      [other],
    );
    assert.equal((await list()).classes.length, 1);
    assert.equal((await get(`${SAVON}/results/being-written`)).status, 404);
  });

  it("each answer takes two queries, whatever the size", async () => {
    await publishFolder("completed");
    for (const path of ["results", "results/t18-57"]) {
      let queries = 0;
      const counting = {
        query: (text: string, values?: unknown[]) => {
          queries += 1;
          return db.pool().query(text, values);
        },
      } as unknown as Database;
      assert.equal((await get(`${SAVON}/${path}`, counting)).status, 200);
      assert.equal(queries, 2, path);
    }
  });
});
