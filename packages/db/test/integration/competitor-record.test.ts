// The seeded results of Aino Koskinen give the figures that specs/sample-data.md §6 publishes.
// The counting here is only for this check; the rules (BR-REC-013…020) are built with the API.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { testClock } from "../../src/clock.ts";
import { migrate } from "../../src/migrate.ts";
import { readSeedSources, seed } from "../../src/seed.ts";
import { createTransactionRunner } from "../../src/transaction.ts";
import { throwAwayDatabase } from "./helpers.ts";

const db = throwAwayDatabase();
const packageRoot = join(import.meta.dirname, "..", "..");
const repositoryRoot = join(packageRoot, "..", "..");
const clock = testClock(new Date("2026-11-22T10:00:00Z"));
const AINO = "0193a5c0-0000-7000-8000-000000004004";

interface Match {
  date: string;
  competition: string;
  round: string;
  opponent: string;
  opponent_club: string;
  opponent_id: string | null;
  won: boolean;
  score: "Ippon" | "Waza-ari" | "Yuko" | "Other (hansoku-make)";
  win_code: string;
}

interface Placing {
  date: string;
  competition: string;
  category: string;
  club: string;
  position: number;
}

let matches: Match[] = [];
let placings: Placing[] = [];
let spec = "";

/** The data rows of the table under a heading of sample-data.md, without bold marks. */
function table(heading: string): string[][] {
  const start = spec.indexOf(`### ${heading}`);
  assert.notEqual(start, -1, heading);
  const lines = spec.slice(start).split("\n").slice(1);
  const rows: string[] = [];
  for (const line of lines) {
    if (line.startsWith("|")) rows.push(line);
    else if (rows.length > 0) break;
  }
  return rows.slice(2).map((row) =>
    row
      .slice(1, -1)
      .split("|")
      .map((cell) => cell.trim().replaceAll("**", "")),
  );
}

const day = (date: string) => date.split("-").reverse().map(Number).join(".");
const winsAndLosses = (of: Match[]) => {
  const wins = of.filter((match) => match.won).length;
  return [wins, of.length - wins] as const;
};

describe("Aino Koskinen's seeded record (sample-data.md §6)", () => {
  before(async () => {
    spec = await readFile(join(repositoryRoot, "specs", "sample-data.md"), "utf8");
    const runner = createTransactionRunner(db.pool());
    await migrate(runner, clock, join(packageRoot, "migrations"));
    await seed(runner, join(packageRoot, "seed"), await readSeedSources(repositoryRoot));

    // The side Aino is on as "mine", the other as "theirs". The score is read from the scores,
    // not the win code (BR-REC-015).
    const side = (mine: 1 | 2) => {
      const theirs = mine === 1 ? 2 : 1;
      const winner = (field: string) =>
        `CASE WHEN m.winner = ${String(mine)} THEN m.contestant${String(mine)}_${field}
            ELSE m.contestant${String(theirs)}_${field} END`;
      const loser = `CASE WHEN m.winner = ${String(mine)} THEN m.contestant${String(theirs)}_hansoku_make
                   ELSE m.contestant${String(mine)}_hansoku_make END`;
      return `SELECT c.starts_on::text AS date, c.name AS competition, m.round,
        m.contestant${String(theirs)}_name_as_received AS opponent,
        m.contestant${String(theirs)}_club_as_received AS opponent_club,
        m.contestant${String(theirs)}_person_id AS opponent_id,
        m.winner = ${String(mine)} AS won, m.win_code,
        CASE WHEN ${loser} THEN 'Other (hansoku-make)'
             WHEN ${winner("ippon")} > 0 THEN 'Ippon'
             WHEN ${winner("waza_ari")} > 0 THEN 'Waza-ari'
             WHEN ${winner("yuko")} > 0 THEN 'Yuko' END AS score
      FROM matches m
      JOIN competitions c ON c.id = m.competition_id
      JOIN categories k ON k.id = m.category_id
     WHERE m.contestant${String(mine)}_person_id = $1 AND m.status = 'finished' AND NOT m.is_bye
       AND c.status IN ('published', 'completed') AND k.entry_type = 'individual'`;
    };
    matches = (await db.pool().query<Match>(`${side(1)} UNION ALL ${side(2)}`, [AINO])).rows;
    placings = (
      await db.pool().query<Placing>(
        `SELECT c.starts_on::text AS date, c.name AS competition,
              k.code || ' ' || p.weight_class AS category, p.club_as_received AS club, p.position
         FROM placements p
         JOIN competitions c ON c.id = p.competition_id
         JOIN categories k ON k.id = p.category_id
        WHERE p.person_id = $1
        ORDER BY c.starts_on DESC`,
        [AINO],
      )
    ).rows;
  });

  it("gives the summary of §6.1", () => {
    const competitions = new Set([...matches, ...placings].map((row) => row.competition));
    assert.equal(competitions.size, 7);
    const places = [1, 2, 3].map(
      (place) => placings.filter((placing) => placing.position === place).length,
    );
    assert.deepEqual(places, [2, 2, 2]);
    const [wins, losses] = winsAndLosses(matches);
    assert.deepEqual([wins, losses], [17, 6]);
    assert.equal(Math.round((100 * wins) / (wins + losses)), 74);
    const by = (score: Match["score"]) =>
      matches.filter((match) => match.won && match.score === score).length;
    assert.deepEqual(
      [by("Ippon"), by("Waza-ari"), by("Yuko"), by("Other (hansoku-make)")],
      [9, 7, 0, 1],
    );
    assert.deepEqual(table("6.1"), [["7", "2", "2", "2", "17", "6", "74 %"]]);
  });

  it("gives the competition history of §6.2", () => {
    const history = placings.map((placing) => {
      const [wins, losses] = winsAndLosses(
        matches.filter((match) => match.competition === placing.competition),
      );
      return [
        day(placing.date),
        placing.competition,
        placing.category,
        placing.club,
        String(placing.position),
        `${String(wins)}–${String(losses)}`,
      ];
    });
    assert.deepEqual(history, table("6.2"));
  });

  it("has the matches of §6.3", () => {
    const rounds: Record<string, string> = {
      final: "Final",
      semi_final: "Semi-final",
      quarter_final: "Quarter-final",
      bronze: "Bronze",
      round_1: "Round 1",
      round_2: "Round 2",
      repechage: "Repechage",
    };
    const technique = (code: string) =>
      code.startsWith("throw_") ? "throw" : code.startsWith("hold_") ? "hold-down" : null;
    const seeded = matches.map((match) =>
      [
        day(match.date),
        match.competition,
        rounds[match.round],
        `${match.opponent} (${match.opponent_club})`,
        match.won ? "Win" : "Loss",
        match.score,
        technique(match.win_code),
      ].join("|"),
    );
    const published = table("6.3").map((row) =>
      // "—" and "details not available" are both a win code without a technique.
      [...row.slice(0, 6), row[6] === "throw" || row[6] === "hold-down" ? row[6] : null].join("|"),
    );
    assert.equal(published.length, 23);
    assert.deepEqual(seeded.sort(), published.sort());
  });

  it("gives the head-to-head of §6.4 against the linked opponents", () => {
    const linked = [...new Set(matches.flatMap((match) => match.opponent_id ?? []))];
    const rows = linked.map((id) => {
      const met = matches.filter((match) => match.opponent_id === id);
      const [wins, losses] = winsAndLosses(met);
      const last =
        met
          .map((match) => match.date)
          .sort()
          .at(-1) ?? "";
      return [
        met[0]?.opponent,
        met[0]?.opponent_club,
        String(met.length),
        String(wins),
        String(losses),
        day(last),
      ].join("|");
    });
    assert.deepEqual(
      rows.sort(),
      table("6.4")
        .map((row) => row.join("|"))
        .sort(),
    );
  });
});
