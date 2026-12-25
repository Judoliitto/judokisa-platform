import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { addedAtVenue, fixtureCompetition, judoshiaiFixtures } from "./judoshiai-fixtures.ts";
import { generateEntries } from "./seed-entries.ts";
import { readSeedFiles, readSeedSources } from "./seed.ts";

// These checks read the files on disk and decode them on their own, without the generator's
// help, so that a mistake in the generator shows.
const seedFolder = join(import.meta.dirname, "..", "seed");
const folder = join(seedFolder, "judoshiai");

interface Competitor {
  ix: number;
  id: string;
  pos: number;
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

describe("JudoShiai fixtures", () => {
  it("on disk are what the generator writes", async () => {
    const expected = judoshiaiFixtures(await readSeedFiles(seedFolder));
    const names = (await readdir(folder, { recursive: true }))
      .map((name) => name.replaceAll("\\", "/"))
      .filter((name) => name.endsWith(".json"));
    assert.deepEqual(names.sort(), [...expected.keys()].sort());
    for (const [name, content] of expected) {
      assert.equal(await readFile(join(folder, name), "utf8"), content, name);
    }
  });

  it("are valid JSON on one line, with Finnish letters as UTF-8", async () => {
    for (const name of judoshiaiFixtures(await readSeedFiles(seedFolder)).keys()) {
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
    for (const { id, first, last, club, category } of competitors) {
      if (id === "") {
        const name = Object.keys(addedAtVenue).find(
          (one) => one.replace(/ .*/, (surname) => surname.toUpperCase()) === `${first} ${last}`,
        );
        assert.ok(name && sources.includes(name) && sources.includes(club));
        venue.push(name);
        continue;
      }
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
        [10_001, 2, false],
        [10_002, 9, true],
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
});
