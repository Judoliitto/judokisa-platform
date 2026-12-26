import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { encodeEntryId } from "@judokisa/format";
import {
  addedAtVenue,
  fixtureCompetition,
  judoshiaiFixtures,
  trialRunFiles,
  type TrialRun,
} from "./judoshiai-fixtures.ts";
import {
  clubNames,
  demoCompetition,
  firstNames,
  generateEntries,
  surnames,
} from "./seed-entries.ts";
import { readSeedFiles, readSeedSources } from "./seed.ts";

// These checks read the files on disk and decode them on their own, without the generator's
// help, so that a mistake in the generator shows.
const seedFolder = join(import.meta.dirname, "..", "seed");
const folder = join(seedFolder, "judoshiai");

interface Competitor {
  ix: number;
  id: string;
  pos: number;
  flags: number;
  last: string;
  first: string;
  club: string;
  category: string;
}
interface Result {
  category: string;
  numcomp: number;
  competitors: { ix: number; pos: number; first: string; last: string; club: string }[];
}
interface Match {
  category: number;
  number: number;
  comp1: number;
  comp2: number;
  score1: number;
  score2: number;
  points1: number;
  points2: number;
  time: number;
  date: number;
  legend: number;
}
interface Category {
  ix: number;
  category: string;
  match_status: number;
  mtime: number;
  matches: { matches: number; matched: number }[];
}

const read = async (set: string, file: string): Promise<unknown> =>
  JSON.parse(await readFile(join(folder, set, file), "utf8"));

async function readSet(set: string) {
  const { categories } = (await read(set, "categories.json")) as { categories: Category[] };
  return {
    categories,
    competitors: (await read(set, "competitors.json")) as Competitor[],
    results: (await read(set, "results.json")) as Result[],
    matches: (await read(set, "matches.json")) as Match[],
  };
}
type FileSet = Awaited<ReturnType<typeof readSet>>;

const NOBODY = 1;
const isBye = (match: Match) => match.comp1 === NOBODY || match.comp2 === NOBODY;

/** Points decide; where there is no opponent, the one who is there goes on. */
function outcome(match: Match): [winner: number, loser: number] {
  const first: [number, number] = [match.comp1, match.comp2];
  const second: [number, number] = [match.comp2, match.comp1];
  if (match.comp2 === NOBODY) return first;
  if (match.comp1 === NOBODY) return second;
  assert.notEqual(match.points1, match.points2, `match ${String(match.number)} has a winner`);
  return match.points1 > match.points2 ? first : second;
}

/** Everything about a set that doesn't fit together. */
function problems({ categories, competitors, results, matches }: FileSet): string[] {
  const found: string[] = [];
  const byIndex = new Map(competitors.map((one) => [one.ix, one]));
  const names = new Map(categories.map(({ ix, category }) => [ix, category]));
  for (const match of matches) {
    const label = `${names.get(match.category) ?? "?"} match ${String(match.number)}`;
    for (const ix of [match.comp1, match.comp2]) {
      if (ix === NOBODY) continue;
      const competitor = byIndex.get(ix);
      if (!competitor) found.push(`${label}: unknown competitor`);
      else if (competitor.category !== names.get(match.category)) {
        found.push(`${label}: competitor of another category`);
      }
    }
  }
  if (found.length > 0) return found;
  for (const { ix, category } of categories) {
    const placed = results.find((result) => result.category === category)?.competitors ?? [];
    const expected = expectedPlacements(matches.filter((match) => match.category === ix));
    const actual = placed.map((one): [number, number] => [one.pos, one.ix]);
    if (JSON.stringify(actual) !== JSON.stringify(expected)) {
      found.push(`${category}: placements don't agree with the matches`);
    }
  }
  return found;
}

/** Placements worked out from the matches alone, for the systems that the fixtures use. */
function expectedPlacements(matches: Match[]): [position: number, ix: number][] {
  const people = new Set(matches.flatMap((match) => [match.comp1, match.comp2]));
  people.delete(NOBODY);
  const at = (number: number) => {
    const match = matches.find((one) => one.number === number);
    assert.ok(match);
    return outcome(match);
  };
  const placed = (rows: [number, number][]) => rows.filter(([, ix]) => ix !== NOBODY);

  if (matches.length === 11) {
    // Knock-out of 8 with double repechage: who meets whom follows from the earlier matches.
    const [w, l] = [(n: number) => at(n)[0], (n: number) => at(n)[1]];
    const meets: [number, number, number][] = [
      [5, w(1), w(2)],
      [6, w(3), w(4)],
      [7, l(1), l(2)],
      [8, l(3), l(4)],
      [9, w(7), l(6)],
      [10, w(8), l(5)],
      [11, w(5), w(6)],
    ];
    for (const [number, blue, white] of meets) {
      const match = matches.find((one) => one.number === number);
      if (match?.comp1 !== blue || match.comp2 !== white) return [];
    }
    return placed([
      [1, w(11)],
      [2, l(11)],
      [3, w(9)],
      [3, w(10)],
      [5, l(9)],
      [5, l(10)],
      [7, l(7)],
      [7, l(8)],
    ]);
  }
  if (matches.length === 9) {
    // Two pools of 3, then semi-finals (7, 8) and the final (9).
    return [
      [1, at(9)[0]],
      [2, at(9)[1]],
      [3, at(7)[1]],
      [3, at(8)[1]],
    ];
  }
  // One pool, or best of three. The fixtures have no equal number of wins.
  const wins = (ix: number) =>
    matches.filter((match) => !isBye(match) && outcome(match)[0] === ix).length;
  return [...people]
    .sort((a, b) => wins(b) - wins(a))
    .map((ix, index): [number, number] => [index + 1, ix]);
}

const goodSets = ["completed", "corrected"];

/**
 * What the real JudoShiai wrote in the trial run of 26.12.2026, with invented people: SHA-256 of
 * the files of each folder, in the order of their names. No generator makes these files, so this
 * is what keeps others out (BR-RES-032). Change a value only for a new trial run.
 */
const recordedSets: Record<string, string> = {
  "trial-run": "ae060cb6f17231e91878096a414731ed727a6eedd9afb86d42724e85cc7a753b",
  "trial-run-disqualified": "d06b950777b75f08ab247e6fa66158cfbbc7d10a39cab742b3e26eb3c537c358",
  "trial-run-no-statistics": "4d90f33291772126e5e152e9ff180a94815dce11db59f8c812360f554822ce5d",
  "trial-run-own-export": "a545c8e023dee815b360fb52e55ac0fa0a57305426373180d7d937138e6b1c30",
  "trial-run-own-export-corrected":
    "5b08846cbf6d10329da007f7dfc41d83be9c0cb81a6915a12288a40939389521",
  "trial-run-own-export-early": "302e05ffc5b07cec763eb16ca993c9fab676ec76cc50508b3addf4cac373cdfd",
  "trial-run-points": "cdad44fa3ee7d6e266bd8b8c80da1691f876588c8e17825ec6ecc91d39bb918f",
  "trial-run-privacy": "465296267fd90cacead24f4b8aa2cfbb70690bffafcd20462ad590e5d197b19b",
};
const isRecorded = (name: string) => (name.split("/")[0] ?? "") in recordedSets;

/** The entry ID that a short form stands for, worked out on its own (BR-RES-036). */
function entryIdOf(short: string): string {
  assert.match(short, /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
  const bits = Array.from(short)
    .map((digit) => "0123456789ABCDEFGHJKMNPQRSTVWXYZ".indexOf(digit).toString(2).padStart(5, "0"))
    .join("")
    .slice(2);
  const hex = (bits.match(/.{4}/g) ?? []).map((four) => parseInt(four, 2).toString(16)).join("");
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

async function readTrialRun(): Promise<TrialRun> {
  const files = trialRunFiles.map(async (name) => [
    name,
    await readFile(join(folder, "trial-run", name), "utf8"),
  ]);
  return Object.fromEntries(await Promise.all(files)) as TrialRun;
}

/** Fails unless the folder holds exactly the generated files and the recorded trial runs. */
async function assertOnlyFixtures(folder: string) {
  const expected = judoshiaiFixtures(await readSeedFiles(seedFolder), await readTrialRun());
  const names = (await readdir(folder, { recursive: true }))
    .map((name) => name.replaceAll("\\", "/"))
    .filter((name) => name.endsWith(".json") && !isRecorded(name));
  assert.deepEqual(names.sort(), [...expected.keys()].sort());
  for (const [name, content] of expected) {
    assert.equal(await readFile(join(folder, name), "utf8"), content, name);
  }
  for (const [set, recorded] of Object.entries(recordedSets)) {
    const hash = createHash("sha256");
    for (const name of (await readdir(join(folder, set))).sort()) {
      hash.update(`${name}\n`).update(await readFile(join(folder, set, name)));
    }
    assert.equal(hash.digest("hex"), recorded, set);
  }
}

describe("AC-RES-026: real files can't be added by accident", () => {
  const repository = join(import.meta.dirname, "..", "..", "..");
  /** Those of the paths that git would leave out of a commit. */
  const ignored = (paths: string[]) => {
    const { status, stdout } = spawnSync("git", ["check-ignore", "--no-index", "--stdin", "-z"], {
      cwd: repository,
      input: paths.join("\0"),
      encoding: "utf8",
    });
    assert.ok(status === 0 || status === 1, "git check-ignore runs");
    return stdout.split("\0").filter((path) => path !== "");
  };

  it("git ignores the files everywhere but among the fixtures", async () => {
    const names = await readdir(join(folder, "completed"));
    assert.ok(names.includes("competitors.json"));
    const elsewhere = ["", "local-imports/", "packages/db/seed/", "apps/api/test/kisa 1/"].flatMap(
      (place) => names.map((name) => place + name),
    );
    elsewhere.push("local-imports/kisa/anything.html");
    assert.deepEqual(ignored(elsewhere), elsewhere);
    assert.deepEqual(
      ignored(names.map((name) => `packages/db/seed/judoshiai/completed/${name}`)),
      [],
    );
  });

  it("a fixture that is replaced, edited or added fails this check", async () => {
    const copy = await mkdtemp(join(tmpdir(), "judokisa-fixtures-"));
    try {
      const reset = () => cp(folder, copy, { recursive: true, force: true });
      await reset();
      await assertOnlyFixtures(copy);
      for (const [from, to] of [
        ["corrected/matches.json", "completed/matches.json"],
        ["completed/competitors.json", "trial-run/competitors.json"],
      ] as const) {
        await cp(join(folder, from), join(copy, to));
        await assert.rejects(assertOnlyFixtures(copy), assert.AssertionError, to);
        await reset();
      }
      await cp(join(folder, "completed"), join(copy, "another"), { recursive: true });
      await assert.rejects(assertOnlyFixtures(copy), assert.AssertionError);
    } finally {
      await rm(copy, { recursive: true });
    }
  });
});

describe("JudoShiai fixtures", () => {
  it("are what the generator writes and the trial run recorded", () => assertOnlyFixtures(folder));

  it("from the trial run name only the seed's made-up people and real clubs", async () => {
    const sources = await readSeedSources(join(import.meta.dirname, "..", "..", ".."));
    const isListed = (names: string[], name: string) =>
      names.some((one) => one.toUpperCase() === name.toUpperCase());
    for (const set of Object.keys(recordedSets)) {
      const competitors = (await read(set, "competitors.json")) as Competitor[];
      const placed = ((await read(set, "results.json")) as Result[]).flatMap(
        (result) => result.competitors,
      );
      for (const { first, last, club } of [...competitors, ...placed]) {
        // A generated person, or one that sample-data.md names in full.
        const generated =
          isListed([...firstNames.men, ...firstNames.women], first) && isListed(surnames, last);
        const surname = last.toLowerCase().replace(/(^|-)./g, (start) => start.toUpperCase());
        const written = `${first} ${surname}`;
        assert.ok(generated || sources.includes(`${written} `), `${set}: ${written}`);
        assert.ok(isListed(clubNames, club) || sources.includes(`| ${club} |`), `${set}: ${club}`);
      }
      for (const { id } of competitors) {
        if (set.startsWith("trial-run-own-export")) {
          assert.match(entryIdOf(id), /^0193a5c0-0000-7000-8000-000000\d{6}$/);
          continue;
        }
        // Whole, cut to 30 characters by JudoShiai's own dialog, or added at the venue.
        assert.match(id, /^(0193a5c0-0000-7000-8000-000000(\d{6})?)?$/);
      }
    }
  });

  it("from Judokisa's own export have every individual entry of that competition", async () => {
    const files = await readSeedFiles(seedFolder);
    const rows = (table: string) =>
      [...files, ...generateEntries(files)]
        .filter((file) => file.table === table)
        .flatMap((file) => file.rows);
    const lahti = rows("competitions").find((row) => row["slug"] === "lahden-marraskuun-judo-2026");
    const entries = rows("entries")
      .filter((row) => row["competition_id"] === lahti?.["id"] && row["status"] === "registered")
      .map((row) => String(row["id"]));
    for (const set of Object.keys(recordedSets).filter((one) => one.includes("own-export"))) {
      const ids = ((await read(set, "competitors.json")) as Competitor[]).map(({ id }) => id);
      assert.deepEqual(ids.map(entryIdOf).sort(), entries.sort(), set);
    }
  });

  it("are valid JSON on one line, with Finnish letters as UTF-8", async () => {
    for (const name of (await readdir(folder, { recursive: true })).filter((one) =>
      one.endsWith(".json"),
    )) {
      const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
        await readFile(join(folder, name)),
      );
      assert.doesNotThrow(() => void JSON.parse(text), name);
      assert.doesNotMatch(text, /[\n\r\uFEFF]|\\u/, name);
    }
    assert.match(await readFile(join(folder, "completed", "results.json"), "utf8"), /PETÄJÄSALO/);
  });

  for (const set of goodSets) {
    it(`${set}: indexes resolve and placements follow from the matches`, async () => {
      const files = await readSet(set);
      assert.deepEqual(problems(files), []);
      for (const { ix, category, matches } of files.categories) {
        const real = files.matches.filter((match) => match.category === ix && !isBye(match));
        assert.deepEqual(
          matches.map((count) => [count.matches, count.matched]),
          [[real.length, real.length]],
          category,
        );
      }
      // competitors.json and results.json agree on every placement and name.
      for (const competitor of files.competitors) {
        const result = files.results.find((one) => one.category === competitor.category);
        const placed = result?.competitors.find((one) => one.ix === competitor.ix);
        assert.equal(placed?.pos ?? 0, competitor.pos);
        if (placed) {
          assert.deepEqual(
            [placed.first, placed.last, placed.club],
            [competitor.first, competitor.last, competitor.club],
          );
        }
        assert.equal(
          result?.numcomp,
          files.competitors.filter((one) => one.category === competitor.category).length,
        );
      }
    });

    it(`${set}: points agree with the packed scores, and byes hold nothing`, async () => {
      for (const match of (await readSet(set)).matches) {
        const { score1, score2, points1, points2, time, date, legend } = match;
        if (isBye(match)) {
          assert.deepEqual(
            [score1, score2, points1, points2, time, date, legend],
            [0, 0, 0, 0, 0, 0, 0],
          );
          continue;
        }
        const [won, lost] = points1 > points2 ? [score1, score2] : [score2, score1];
        const digit = (score: number, shift: number) => (score >> shift) & 15;
        const decidedBy = [16, 12, 8].find((shift) => digit(won, shift) !== digit(lost, shift));
        assert.equal(
          Math.max(points1, points2),
          decidedBy === undefined ? 1 : { 16: 10, 12: 7, 8: 5 }[decidedBy],
        );
        assert.ok(decidedBy === undefined || digit(won, decidedBy) > digit(lost, decidedBy));
        assert.equal(Math.min(points1, points2), 0);
        assert.equal(new Date(date * 1000).toISOString().slice(0, 10), "2026-10-17");
      }
    });

    it(`${set}: the time of a golden score includes the regular time`, async () => {
      const { categories, matches } = await readSet(set);
      for (const { category, legend, time } of matches) {
        const regular = categories.find(({ ix }) => ix === category)?.mtime ?? 0;
        assert.equal((legend & 256) !== 0, time > regular);
      }
    });
  }

  it("link every competitor to a seeded entry, except those added at the venue", async () => {
    const files = await readSeedFiles(seedFolder);
    const rows = (table: string) =>
      [...files, ...generateEntries(files)]
        .filter((file) => file.table === table)
        .flatMap((file) => file.rows);
    const byId = (table: string) => new Map(rows(table).map((row) => [row["id"], row]));
    const [entries, categories, persons, clubs, competitions] = [
      byId("entries"),
      byId("categories"),
      byId("persons"),
      byId("clubs"),
      byId("competitions"),
    ];
    const personOf = new Map(
      rows("entry_participants").map((row) => [row["entry_id"], row["person_id"]]),
    );
    const sources = await readSeedSources(join(import.meta.dirname, "..", "..", ".."));
    const { competitors } = await readSet("completed");
    const venue: string[] = [];
    for (const { id: short, first, last, club, category } of competitors) {
      if (short === "") {
        const name = Object.keys(addedAtVenue).find(
          (one) => one.replace(/ .*/, (surname) => surname.toUpperCase()) === `${first} ${last}`,
        );
        assert.ok(name && sources.includes(name) && sources.includes(club));
        venue.push(name);
        continue;
      }
      const id = entryIdOf(short);
      assert.equal(encodeEntryId(id), short);
      const entry = entries.get(id);
      const person = persons.get(personOf.get(id) ?? null);
      const competition = competitions.get(entry?.["competition_id"] ?? null);
      assert.equal(competition?.["slug"], fixtureCompetition);
      assert.equal(person?.["first_name"], first);
      assert.equal(String(person["last_name"]).toUpperCase(), last);
      assert.equal(clubs.get(entry?.["club_id"] ?? null)?.["display_name"], club);
      const code = categories.get(entry?.["category_id"] ?? null)?.["code"];
      assert.equal(`${String(code)}${String(entry?.["weight_class"])}`, category);
    }
    assert.deepEqual(venue.sort(), Object.keys(addedAtVenue).sort());
  });

  it("demo is the trial run as fought, for the entries of the demo competition", async () => {
    const [demo, run] = [await readSet("demo"), await readSet("trial-run")];
    // All but the times, which follow the rules in the demo (the next test).
    const outcomes = ({ matches, results }: FileSet) => [
      matches.map((match) => ({ ...match, time: 0 })),
      results.map(({ category, competitors }) => [category, competitors.map((one) => one.pos)]),
    ];
    assert.deepEqual(outcomes(demo), outcomes(run));

    const files = await readSeedFiles(seedFolder);
    const all = [...files, ...generateEntries(files)];
    const rows = (table: string) =>
      all.filter((file) => file.table === table).flatMap((file) => file.rows);
    const competition = rows("competitions").find((row) => row["slug"] === demoCompetition);
    const persons = new Map(rows("persons").map((row) => [row["id"], row]));
    const names = new Map(
      rows("entry_participants").map((row) => {
        const person = persons.get(row["person_id"] ?? null);
        return [
          row["entry_id"],
          `${String(person?.["first_name"])} ${String(person?.["last_name"]).toUpperCase()}`,
        ];
      }),
    );
    const entries = rows("entries").filter((row) => row["competition_id"] === competition?.["id"]);
    const linked = demo.competitors.filter(({ id }) => id !== "");
    assert.deepEqual(
      linked.map(({ id, first, last }) => [entryIdOf(id), `${first} ${last}`]).sort(),
      entries.map(({ id }) => [id, names.get(id ?? null)]).sort(),
    );
    assert.deepEqual(
      demo.competitors.filter(({ id }) => id === "").map(({ last }) => last),
      ["HYVÖNEN", "KALLIO", "SAARINEN"],
    );
    // Aino's whole record is in sample-data.md §6.
    assert.ok(!JSON.stringify(demo).includes("KOSKINEN"));
  });

  it("demo has the match times of the Finnish competition rules", async () => {
    const { categories, matches } = await readSet("demo");
    for (const { ix, category, mtime } of categories) {
      const expected = /^[PT](11|13)/.test(category) ? 120 : /^[PT]15/.test(category) ? 180 : 240;
      assert.equal(mtime, expected, category);
      for (const { time, legend, number } of matches.filter((match) => match.category === ix)) {
        const isGoldenScore = (legend & 0x100) !== 0;
        const name = `${category} match ${String(number)}`;
        // A time in golden score includes the regular time.
        if (isGoldenScore) assert.ok(time > mtime, name);
        else assert.ok(time <= mtime, name);
      }
    }
  });

  it("give Aino Koskinen the matches of sample-data.md §6.3", async () => {
    const { competitors, matches } = await readSet("completed");
    const aino = competitors.find(({ last }) => last === "KOSKINEN");
    assert.equal(aino?.pos, 1);
    const own = matches.filter(({ comp1, comp2 }) => comp1 === aino.ix || comp2 === aino.ix);
    assert.deepEqual(
      own.map((match) => {
        const [winner, loser] = outcome(match);
        assert.equal(winner, aino.ix);
        const opponent = competitors.find(({ ix }) => ix === loser);
        return [opponent?.last, Math.max(match.points1, match.points2), match.legend];
      }),
      [
        ["HYVÖNEN", 10, 2],
        ["KALLIO", 7, 14],
        ["SAARINEN", 10, 1],
      ],
    );
  });

  it("corrected differs from completed in two matches and two placements", async () => {
    const [before, after] = [await readSet("completed"), await readSet("corrected")];
    const changed = after.matches.filter(
      (match, index) => JSON.stringify(match) !== JSON.stringify(before.matches[index]),
    );
    assert.deepEqual(
      changed.map((match) => {
        const old = before.matches.find(
          (one) => one.category === match.category && one.number === match.number,
        );
        return [match.category, match.number, match.date === old?.date];
      }),
      [
        [10_002, 2, false],
        [10_003, 9, true],
      ],
    );
    const moved = after.competitors.filter(
      ({ pos }, index) => pos !== before.competitors[index]?.pos,
    );
    assert.deepEqual(moved.map(({ last, pos }) => [last, pos]).sort(), [
      ["SAARIKOSKI", 3],
      ["VAAHTERASALO", 5],
    ]);
  });

  it("invalid sets have the fault that their name says, and no other", async () => {
    await assert.rejects(readSet("invalid-no-matches"), { code: "ENOENT" });
    assert.deepEqual(problems(await readSet("invalid-stale-matches")), [
      "P15-50: placements don't agree with the matches",
    ]);
    assert.deepEqual(problems(await readSet("invalid-unknown-competitor")), [
      "T18-57 match 1: unknown competitor",
    ]);
  });

  it("write an entry ID in 26 characters, as in results-judoshiai-files.md", () => {
    const examples = {
      "0193a5c0-0000-7000-8000-000000004711": "01JEJW0000E008000000000HRH",
      "ffffffff-ffff-ffff-ffff-ffffffffffff": "7ZZZZZZZZZZZZZZZZZZZZZZZZZ",
      "00000000-0000-0000-0000-000000000000": "00000000000000000000000000",
    };
    for (const [id, short] of Object.entries(examples)) {
      assert.equal(encodeEntryId(id), short);
      assert.equal(entryIdOf(short), id);
    }
  });

  it("from the trial run hold the cases that their README lists", async () => {
    const run = await readSet("trial-run");
    const inClass = (files: FileSet, name: string) => {
      const found = files.categories.find(({ category }) => category === name);
      assert.ok(found, name);
      return {
        status: found.match_status,
        matches: files.matches.filter(({ category }) => category === found.ix),
        people: files.competitors.filter(({ category }) => category === name),
        placed: files.results
          .find(({ category }) => category === name)
          ?.competitors.map(({ ix, pos }) => [ix, pos]),
      };
    };
    const fought = ({ points1, points2 }: Match) => points1 > 0 || points2 > 0;

    // Withdrawn, with an ID cut to 30 characters.
    const withdrawn = run.competitors.filter(({ flags }) => (flags & 2) !== 0);
    assert.deepEqual(
      withdrawn.map(({ id, pos, category }) => [id.length, pos, category]),
      [[30, 0, "T15-63"]],
    );
    const pool = inClass(run, "T15-63");
    assert.equal(pool.status, 51);
    assert.equal(pool.matches.filter((match) => !fought(match)).length, 1);

    const single = inClass(run, "N-48");
    assert.deepEqual([single.status, single.matches.length], [32, 0]);
    assert.deepEqual(single.placed, [[single.people[0]?.ix, 1]]);

    const undrawn = inClass(run, "P11-27");
    assert.deepEqual([undrawn.status, undrawn.matches.length, undrawn.placed], [0, 0, []]);
    assert.equal(undrawn.people.length, 6);

    for (const name of ["T15-48", "P15-38"]) {
      const unfinished = inClass(run, name);
      assert.deepEqual([unfinished.status, unfinished.placed], [55, []]);
      assert.ok(unfinished.matches.some(fought));
    }

    // Disqualified after the class was over: a gap in a pool, and no places at all in a bracket,
    // where cancelled matches keep their score.
    const late = await readSet("trial-run-disqualified");
    assert.deepEqual(
      inClass(late, "T11-25/36").placed?.map(([, pos]) => pos),
      [1, 2, 3, 5],
    );
    const bracket = inClass(late, "P15-50");
    assert.deepEqual([bracket.status, bracket.placed], [55, []]);
    assert.ok(bracket.matches.some((match) => !fought(match) && match.score1 > 0));

    // The same matches with 100, 10, 1 and 0 for a win have another winner.
    const points = await readSet("trial-run-points");
    assert.deepEqual(inClass(points, "T15-36").matches, inClass(run, "T15-36").matches);
    assert.notDeepEqual(inClass(points, "T15-36").placed, inClass(run, "T15-36").placed);

    // The privacy setting leaves out competitors and whole classes, but not their matches.
    const hidden = await readSet("trial-run-privacy");
    assert.equal(hidden.matches.length, run.matches.length);
    assert.ok(hidden.competitors.length < run.competitors.length);
    assert.equal(inClass(hidden, "P11-50").placed, undefined);

    await assert.rejects(readSet("trial-run-no-statistics"), { code: "ENOENT" });
  });
});
