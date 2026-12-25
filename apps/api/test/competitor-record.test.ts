// The calculation of a competitor's record (features/competitor-record.md §6). The people are
// those of sample-data.md; their results here are made up for the case.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calculateRecord,
  matchResult,
  winPercentage,
  type Contestant,
  type EntryFacts,
  type MatchFacts,
  type PlacementFacts,
  type ResultPlace,
} from "../src/records/calculate.ts";

const LAURI = "0193a5c0-0000-7000-8000-000000000001";

const place = (competition: string, more: Partial<ResultPlace> = {}): ResultPlace => ({
  competitionId: competition,
  competitionSlug: competition,
  competitionName: competition,
  date: "2026-10-17",
  competitionStatus: "completed",
  categoryId: `${competition}-men`,
  categoryCode: "M",
  categoryNameFi: "Miehet",
  categoryNameEn: "Men",
  entryType: "individual",
  weightClass: "-73",
  ...more,
});

const contestant = (more: Partial<Contestant> = {}): Contestant => ({
  personId: null,
  entryId: null,
  name: "Tuomas Lahtinen",
  club: "Rauman JS Samurai",
  points: 0,
  ippon: 0,
  wazaAri: 0,
  yuko: 0,
  hansokuMake: false,
  ...more,
});

const lauri = (more: Partial<Contestant> = {}) =>
  contestant({ personId: LAURI, name: "Lauri Peltonen", club: "Tampereen Judo", ...more });

let matchNumber = 0;
const match = (
  own: Partial<Contestant>,
  opponent: Partial<Contestant> = {},
  more: Partial<MatchFacts> = {},
): MatchFacts => ({
  ...place("Savon Judo 2026"),
  matchId: String(++matchNumber).padStart(3, "0"),
  status: "finished",
  isBye: false,
  round: null,
  sequence: matchNumber,
  winCode: null,
  own: lauri(own),
  opponent: contestant(opponent),
  ...more,
});

const record = (
  matches: MatchFacts[],
  placements: PlacementFacts[] = [],
  entries: EntryFacts[] = [],
) => calculateRecord({ matches, placements, entries });

describe("AC-REC-013: byes, walkovers, disqualifications and win percentage", () => {
  const bye = () =>
    match({ points: 10 }, { name: null, club: null }, { isBye: true, winCode: null });
  const walkover = { winCode: "fusen_gachi" };

  it("counts 1 win, 2 losses and 33 %", () => {
    const { summary, matches } = record([
      bye(),
      match({}, {}, { status: "scheduled" }),
      match({}, {}),
      match({ points: 10 }, {}, walkover),
      match({}, { points: 10 }, walkover),
      match({ hansokuMake: true }, { points: 10 }, { winCode: "hansoku_make" }),
    ]).privateRecord;
    assert.deepEqual(summary, { wins: 1, losses: 2, winPercentage: 33 });
    // The match without a winner is counted, but as neither.
    assert.deepEqual(matches.map((m) => m.result).sort(), ["loss", "loss", null, "win"].sort());
  });

  it("adds one loss to each when both are disqualified", () => {
    const both = { hansokuMake: true };
    assert.equal(matchResult(lauri(both), contestant(both)), "loss");
    assert.equal(matchResult(contestant(both), lauri(both)), "loss");
    const { summary } = record([
      match(both, both, { winCode: "double_hansoku_make" }),
    ]).privateRecord;
    assert.deepEqual(summary, { wins: 0, losses: 1, winPercentage: 0 });
  });

  it("gives the win to the other side of a disqualified contestant whatever the points", () => {
    const out = { hansokuMake: true };
    for (const points of [0, null]) {
      assert.equal(matchResult(lauri({ points }), contestant({ points, ...out })), "win");
      assert.equal(matchResult(lauri({ points, ...out }), contestant({ points })), "loss");
    }
    assert.equal(matchResult(lauri(), contestant({ points: 10, ...out })), "win");
  });

  it("gives a walkover without a points difference no winner", () => {
    for (const points of [0, null]) {
      const { summary, matches } = record([match({ points }, { points }, walkover)]).privateRecord;
      assert.deepEqual(summary, { wins: 0, losses: 0, winPercentage: null });
      assert.equal(matches[0]?.result, null);
    }
  });

  it("gives no percentage with only the bye", () => {
    assert.deepEqual(record([bye()]).privateRecord.summary, {
      wins: 0,
      losses: 0,
      winPercentage: null,
    });
  });

  it("rounds halves up", () => {
    assert.equal(winPercentage(1, 7), 13);
    assert.equal(winPercentage(2, 1), 67);
  });
});

describe("AC-REC-014: the winning score comes from the scores", () => {
  const noData = { ippon: null, wazaAri: null, yuko: null, hansokuMake: null };
  // In the order of the AC's table; the sequence puts the first one first in the answer.
  const rows: [Partial<Contestant>, Partial<Contestant>, string | null][] = [
    [{ ippon: 1 }, { wazaAri: 1 }, "throw_ippon"],
    [{ wazaAri: 2 }, {}, null],
    [{ wazaAri: 1 }, { yuko: 1 }, "decision"],
    [{ yuko: 1 }, {}, null],
    [{}, { hansokuMake: true }, null],
    [{ ippon: 1 }, {}, "fusen_gachi"],
    [noData, noData, null],
  ];
  const { publicRecord, privateRecord } = record(
    rows.map(([own, opponent, winCode], index) =>
      match({ points: 10, ...own }, opponent, { winCode, sequence: rows.length - index }),
    ),
  );

  it("groups the wins by score, which add up to all wins", () => {
    assert.deepEqual(publicRecord.summary.winsByScore, {
      ippon: 2,
      wazaAri: 1,
      yuko: 1,
      other: 2,
      notAvailable: 1,
    });
    assert.equal(privateRecord.summary.wins, 7);
  });

  it("gives a technique type to the first match only, and reasons for other", () => {
    assert.deepEqual(
      privateRecord.matches.map((m) => [m.winningScore, m.techniqueType, m.otherReason]),
      [
        ["ippon", "throw", null],
        ["ippon", null, null],
        ["waza_ari", null, null],
        ["yuko", null, null],
        ["other", null, "hansoku_make"],
        ["other", null, "walkover"],
        ["not_available", null, null],
      ],
    );
  });
});

describe("AC-REC-015: which competitions count", () => {
  const placement = (at: ResultPlace): PlacementFacts => ({
    ...at,
    position: 2,
    club: "Tampereen Judo",
  });
  const entry = (at: ResultPlace, more: Partial<EntryFacts> = {}): EntryFacts => ({
    ...at,
    entryStatus: "registered",
    club: "Tampereen Judo",
    competitionHasResults: false,
    ...more,
  });
  const { publicRecord } = record(
    [],
    [
      placement(place("Savon Judo 2026")),
      placement(place("Savon Judo 2026", { categoryId: "open", weightClass: "open" })),
    ],
    [
      entry(place("Without results", { date: "2026-05-01" })),
      entry(place("Did not compete"), { competitionHasResults: true }),
      entry(place("Withdrawn"), { entryStatus: "withdrawn" }),
      entry(place("Removed"), { entryStatus: "removed" }),
      entry(place("Waitlisted"), { entryStatus: "waitlisted" }),
      entry(place("Not yet held", { competitionStatus: "published" })),
    ],
  );

  it("counts one competition", () => {
    assert.equal(publicRecord.summary.competitions, 1);
  });

  it("has three rows, the last without a placement", () => {
    assert.deepEqual(
      publicRecord.history.map((row) => [row.competition.name, row.weightClass, row.placement]),
      [
        ["Savon Judo 2026", "-73", 2],
        ["Savon Judo 2026", "open", 2],
        ["Without results", "-73", null],
      ],
    );
  });
});

describe("AC-REC-016: shared third place", () => {
  it("adds one 3rd place to each of the two", () => {
    for (const club of ["Seinäjoen JS", "JS Sakura, Kuopio"]) {
      const third = { ...place("Espoon Kevätjudo 2026"), position: 3, club };
      const { summary } = record([], [third]).publicRecord;
      assert.deepEqual([summary.firstPlaces, summary.secondPlaces, summary.thirdPlaces], [0, 0, 1]);
    }
  });
});

describe("AC-REC-018: kata and team results are left out", () => {
  it("leaves nothing in either record", () => {
    const kata = place("Kata", { entryType: "kata" });
    const { publicRecord, privateRecord } = record(
      [match({ points: 10, ippon: 1 }, {}, { entryType: "team" })],
      [{ ...kata, position: 1, club: null }],
      [{ ...kata, entryStatus: "registered", club: null, competitionHasResults: false }],
    );
    assert.equal(publicRecord.summary.competitions, 0);
    assert.equal(publicRecord.summary.firstPlaces, 0);
    assert.deepEqual(publicRecord.history, []);
    assert.deepEqual(privateRecord.matches, []);
    assert.deepEqual(privateRecord.history, []);
    assert.equal(privateRecord.summary.wins, 0);
  });

  it("leaves a cancelled competition out too", () => {
    const cancelled = { competitionStatus: "cancelled" };
    const { publicRecord } = record([match({ points: 10 }, {}, cancelled)]);
    assert.deepEqual(publicRecord.history, []);
  });
});
