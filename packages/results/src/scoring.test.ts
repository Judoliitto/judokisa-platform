import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ResultSideScore, WinReason } from "./neutral.ts";
import { matchResult, otherReason, standingsPoints, winningScore } from "./scoring.ts";
import { NO_SCORE } from "./test/neutral.ts";

const match = (
  own: Partial<ResultSideScore>,
  lost: Partial<ResultSideScore> = {},
  winReason: WinReason = "score",
) => ({
  winner: "white" as const,
  winReason,
  score: { white: { ...NO_SCORE, ...own }, blue: { ...NO_SCORE, ...lost } },
});
const read = (one: Parameters<typeof winningScore>[0]) => [
  winningScore(one),
  otherReason(one),
  standingsPoints(one),
];

describe("winning score and standings points", () => {
  it("BR-RES-012, BR-RES-034: the deciding score gives 100, 10 or 1", () => {
    assert.deepEqual(read(match({ ippon: 1, yuko: 2 })), ["ippon", null, 100]);
    assert.deepEqual(read(match({ wazaAri: 2 })), ["ippon", null, 100]);
    assert.deepEqual(read(match({ wazaAri: 1, yuko: 3 }, { yuko: 5 })), ["waza_ari", null, 10]);
    assert.deepEqual(read(match({ wazaAri: 1, yuko: 1 }, { wazaAri: 1 })), ["yuko", null, 1]);
  });

  it("BR-RES-034: hansoku-make, three shidos and a walkover count as ippon, a decision 0", () => {
    const ippon = { ippon: 1 };
    assert.deepEqual(read(match(ippon, { shido: 3 }, "hansoku_make")), [
      "other",
      "hansoku_make",
      100,
    ]);
    assert.deepEqual(read(match(ippon, { hansokuMake: true })), ["other", "hansoku_make", 100]);
    assert.deepEqual(read(match(ippon, {}, "walkover")), ["other", "walkover", 100]);
    assert.deepEqual(read(match({}, {}, "decision")), ["other", "decision", 0]);
  });

  it("BR-RES-034: without a known winning score there are no points", () => {
    assert.deepEqual(read(match({}, {}, "unknown")), ["other", null, null]);
    assert.deepEqual(read({ winner: "blue", winReason: null, score: null }), [
      "not_available",
      null,
      null,
    ]);
    assert.deepEqual(read({ winner: "blue", winReason: "walkover", score: null }), [
      "other",
      "walkover",
      100,
    ]);
  });

  it("BR-REC-015: three shidos are 'other', however the source tells them", () => {
    const shidos = [{ ippon: 1 }, { shido: 3 }] as const;
    assert.deepEqual(read(match(...shidos, "hansoku_make")), ["other", "hansoku_make", 100]);
    assert.deepEqual(read(match(...shidos, "shido")), ["other", "shido", 100]);
  });

  it("BR-REC-014: a win for one is a loss for the other, and two disqualified both lose", () => {
    const results = (one: Parameters<typeof matchResult>[0]) => [
      matchResult(one, "white"),
      matchResult(one, "blue"),
    ];
    const out = { ...NO_SCORE, hansokuMake: true };
    const nobody = { winner: null, winReason: null, score: null };
    assert.deepEqual(results(match({ ippon: 1 })), ["win", "loss"]);
    assert.deepEqual(results({ ...nobody, winReason: "hansoku_make" }), ["loss", "loss"]);
    assert.deepEqual(results({ ...nobody, score: { white: out, blue: out } }), ["loss", "loss"]);
    assert.deepEqual(results(nobody), [null, null]);
    assert.deepEqual(results({ ...nobody, winReason: "both_no_show" }), [null, null]);
  });

  it("nobody wins a match without a winner", () => {
    assert.deepEqual(read({ winner: null, winReason: null, score: null }), [null, null, null]);
    assert.deepEqual(read({ winner: null, winReason: "both_no_show", score: null }), [
      null,
      "both_no_show",
      null,
    ]);
  });
});
