// The calculation of a competitor's record (features/competitor-record.md §6). The people are
// those of sample-data.md; their results here are made up for the case.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { winningScore, type ResultSideScore } from "@judokisa/results";
import {
  calculateRecord,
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
  classKey: null,
  ...more,
});

const contestant = (more: Partial<Contestant> = {}): Contestant => ({
  ref: null,
  personId: null,
  entryId: null,
  name: "Tuomas Lahtinen",
  club: "Rauman JS Samurai",
  ...more,
});

const LAURI_BLUE = contestant({
  personId: LAURI,
  name: "Lauri Peltonen",
  club: "Tampereen Judo",
});

type Score = Partial<ResultSideScore>;
const score = (more: Score = {}): ResultSideScore => ({
  ippon: 0,
  wazaAri: 0,
  yuko: 0,
  shido: 0,
  hansokuMake: false,
  ...more,
});

let matchNumber = 0;
/** Lauri is blue. */
const match = (own: Score, opponent: Score = {}, more: Partial<MatchFacts> = {}): MatchFacts => ({
  ...place("Savon Judo 2026"),
  matchId: String(++matchNumber).padStart(3, "0"),
  status: "finished",
  isBye: false,
  round: null,
  sequence: matchNumber,
  winner: null,
  winReason: null,
  techniqueType: null,
  score: { blue: score(own), white: score(opponent) },
  contestants: { blue: LAURI_BLUE, white: contestant() },
  ownSide: "blue",
  ...more,
});
const WON = { winner: "blue", winReason: "score" } as const;

const record = (
  matches: MatchFacts[],
  placements: PlacementFacts[] = [],
  entries: EntryFacts[] = [],
) => calculateRecord({ matches, placements, entries });

describe("AC-REC-013: byes, walkovers, disqualifications and win percentage", () => {
  const nobody = contestant({ name: null, club: null });
  const bye = () =>
    match({}, {}, { isBye: true, contestants: { blue: LAURI_BLUE, white: nobody } });

  it("counts 1 win, 2 losses and 33 %", () => {
    const { summary, matches } = record([
      bye(),
      match({}, {}, { status: "scheduled" }),
      match({}, {}),
      match({ ippon: 1 }, {}, { winner: "blue", winReason: "walkover" }),
      match({}, { ippon: 1 }, { winner: "white", winReason: "walkover" }),
      match({ hansokuMake: true }, {}, { winner: "white", winReason: "hansoku_make" }),
    ]).privateRecord;
    assert.deepEqual(summary, { wins: 1, losses: 2, winPercentage: 33 });
    // The match without a winner is counted, but as neither.
    assert.deepEqual(matches.map((m) => m.result).sort(), ["loss", "loss", null, "win"].sort());
  });

  it("adds one loss to each when both are disqualified", () => {
    const out = { hansokuMake: true };
    for (const ownSide of ["blue", "white"] as const) {
      const { summary, matches } = record([
        match(out, out, { winReason: "hansoku_make", ownSide }),
      ]).privateRecord;
      assert.deepEqual(summary, { wins: 0, losses: 1, winPercentage: 0 });
      assert.deepEqual(
        [matches[0]?.winningScore, matches[0]?.otherReason],
        ["other", "hansoku_make"],
      );
    }
  });

  it("gives a walkover that neither won no result", () => {
    for (const winReason of ["walkover", "both_no_show"] as const) {
      const { summary, matches } = record([match({}, {}, { winReason })]).privateRecord;
      assert.deepEqual(summary, { wins: 0, losses: 0, winPercentage: null });
      assert.deepEqual([matches[0]?.result, matches[0]?.winningScore], [null, null]);
    }
  });

  it("counts a match against someone whom the source doesn't name", () => {
    const unnamed = contestant({ ref: "c2", name: null, club: null });
    const { summary, matches } = record([
      match({ ippon: 1 }, {}, { ...WON, contestants: { blue: LAURI_BLUE, white: unnamed } }),
      // Nobody, though not marked as a bye.
      match({ ippon: 1 }, {}, { ...WON, contestants: { blue: LAURI_BLUE, white: nobody } }),
    ]).privateRecord;
    assert.equal(summary.wins, 1);
    assert.equal(matches[0]?.opponent.name, null);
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
  // In the order of the AC's table; the sequence puts the first one first in the answer.
  const rows = [
    match({ ippon: 1 }, { wazaAri: 1 }, { ...WON, techniqueType: "throw" }),
    match({ wazaAri: 2 }, {}, WON),
    match({ wazaAri: 1 }, { yuko: 1 }, { ...WON, winReason: "decision" }),
    match({ yuko: 1 }, {}, WON),
    match({}, { hansokuMake: true }, { ...WON, winReason: "unknown" }),
    match({ ippon: 1 }, {}, { ...WON, winReason: "walkover" }),
    match({}, {}, { ...WON, winReason: null, score: null }),
  ];
  const { publicRecord, privateRecord } = record(
    rows.map((one, index) => ({ ...one, sequence: rows.length - index })),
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

describe("BR-REC-015: the same winning score as on the results pages", () => {
  it("a third shido is 'other', with or without the loser's hansoku-make mark", () => {
    for (const lost of [{ shido: 3 }, { hansokuMake: true }]) {
      const facts = match({ ippon: 1 }, lost, { ...WON, winReason: "hansoku_make" });
      const [counted] = record([facts]).privateRecord.matches;
      assert.deepEqual([counted?.winningScore, counted?.otherReason], ["other", "hansoku_make"]);
      assert.equal(counted?.winningScore, winningScore(facts));
    }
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
      [match({ ippon: 1 }, {}, { ...WON, entryType: "team" })],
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
    const { publicRecord } = record([match({ ippon: 1 }, {}, { ...WON, ...cancelled })]);
    assert.deepEqual(publicRecord.history, []);
  });
});

describe("BR-REC-023: the class of the results", () => {
  const keys = (rows: readonly { classKey: string | null }[]) => rows.map((row) => row.classKey);

  it("is the row's and each match's, and two classes of one category are two rows", () => {
    const of = (classKey: string) => place("Savon Judo 2026", { classKey });
    const { publicRecord, privateRecord } = record(
      [
        match({ ippon: 1 }, {}, { ...WON, classKey: "m-73" }),
        match({}, {}, { classKey: "m-73-2" }),
      ],
      [
        { ...of("m-73"), position: 1, club: null },
        { ...of("m-73-2"), position: 2, club: null },
      ],
    );
    assert.deepEqual(
      publicRecord.history.map((row) => [row.classKey, row.placement]),
      [
        ["m-73", 1],
        ["m-73-2", 2],
      ],
    );
    assert.deepEqual(keys(privateRecord.matches).sort(), ["m-73", "m-73-2"]);
    assert.equal(publicRecord.summary.competitions, 1);
  });

  it("is null for a competition without results", () => {
    const entry = { ...place("Savon Judo 2026"), entryStatus: "registered", club: null };
    const { history } = record([], [], [{ ...entry, competitionHasResults: false }]).publicRecord;
    assert.deepEqual(keys(history), [null]);
  });
});
