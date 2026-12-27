import assert from "node:assert/strict";
import { describe, it } from "node:test";
import en from "../i18n/messages/en.json" with { type: "json" };
import fi from "../i18n/messages/fi.json" with { type: "json" };
import {
  known,
  matchGroups,
  OTHER_REASONS,
  recordTab,
  recordTabPath,
  ROUNDS,
  type RecordMatch,
  type RecordRow,
} from "./record.ts";

const place = (competition: string, code: string, weightClass: string | null) => ({
  date: "2026-10-17",
  competition: { id: competition, slug: competition, name: competition },
  category: { code, name: { fi: code, en: null } },
  weightClass,
  classKey: null,
});
const row = (...at: Parameters<typeof place>): RecordRow => ({
  ...place(...at),
  club: null,
  placement: null,
  wins: 0,
  losses: 0,
});
const match = (id: string, ...at: Parameters<typeof place>): RecordMatch => ({
  ...place(...at),
  id,
  round: null,
  result: "win",
  winningScore: "ippon",
  otherReason: null,
  techniqueType: null,
  opponent: { name: null, club: null, publicPageId: null },
});

describe("The private record's page", () => {
  it("has an address for each tab, in both languages", () => {
    assert.equal(recordTabPath("fi", "competitions"), "/omat/historia");
    assert.equal(
      recordTabPath("en", "matches", "abc"),
      "/en/omat/henkilot/abc/historia?nakyma=ottelut",
    );
    assert.equal(recordTab(new URLSearchParams("nakyma=ottelut")), "matches");
    assert.equal(recordTab(new URLSearchParams("nakyma=x")), "competitions");
  });

  it("BR-REC-023: keeps the matches of two classes of one category apart", () => {
    const groups = matchGroups({
      history: ["x", "y"].map((classKey) => ({ ...row("a", "T18", "-57"), classKey })),
      matches: ["y", "x"].map((classKey) => ({ ...match(classKey, "a", "T18", "-57"), classKey })),
    });
    assert.deepEqual(
      groups.map((group) => group.matches.map(({ id }) => id)),
      [["x"], ["y"]],
    );
  });

  it("groups the matches by competition, category and class, in the history's order", () => {
    const groups = matchGroups({
      history: [row("b", "T18", "-57"), row("a", "T18", "-57"), row("a", "T21", "-57")],
      matches: [
        match("1", "a", "T21", "-57"),
        match("2", "b", "T18", "-57"),
        match("3", "b", "T18", "-57"),
      ],
    });
    assert.deepEqual(
      groups.map(({ row, matches }) => [
        row.competition.id,
        row.category.code,
        matches.map(({ id }) => id),
      ]),
      [
        ["b", "T18", ["2", "3"]],
        ["a", "T21", ["1"]],
      ],
    );
  });

  it("has a text for every round and reason it knows, and leaves others out", () => {
    for (const { privateRecord } of [fi, en]) {
      assert.deepEqual(Object.keys(privateRecord.rounds).sort(), [...ROUNDS].sort());
      assert.deepEqual(Object.keys(privateRecord.reasons).sort(), [...OTHER_REASONS].sort());
    }
    assert.equal(known(ROUNDS, "round_9"), null);
    assert.equal(known(ROUNDS, null), null);
    assert.equal(known(ROUNDS, "final"), "final");
  });
});
