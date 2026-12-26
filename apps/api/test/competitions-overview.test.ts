// The overview's pure parts: the competition key and the tabs (features/competitions.md §4
// getCompetition, BR-CMP-005).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type ContentFacts,
  competitionKey,
  competitionTabs,
  ltext,
} from "../src/competitions/overview.ts";

const none: ContentFacts = {
  publishedInfoPages: 0,
  hasMatchOrder: false,
  hasResults: false,
  streamCount: 0,
};
const everything: ContentFacts = {
  publishedInfoPages: 6,
  hasMatchOrder: true,
  hasResults: true,
  streamCount: 3,
};

describe("competition key", () => {
  it("is an ID or a slug", () => {
    assert.deepEqual(competitionKey("0193A5C0-0000-7000-8000-000000000202"), {
      column: "id",
      value: "0193a5c0-0000-7000-8000-000000000202",
    });
    assert.deepEqual(competitionKey("tampereen-talvijudo-2026"), {
      column: "slug",
      value: "tampereen-talvijudo-2026",
    });
  });

  it("is neither for anything else, which is answered as unknown", () => {
    for (const key of ["", "Tampere", "a--b", "-a", "a b", "ä", "x".repeat(201)]) {
      assert.equal(competitionKey(key), null, key);
    }
  });
});

describe("AC-CMP-004 — Tabs follow the content", () => {
  it("AC-CMP-004: completed Savon Judo 2026 with results and no streams shows Results, not Registration, Match list or Video", () => {
    const tabs = competitionTabs("completed", { ...none, hasResults: true, hasMatchOrder: true });
    assert.ok(tabs.includes("results"));
    for (const tab of ["registration", "match_list", "video"] as const) {
      assert.ok(!tabs.includes(tab), tab);
    }
    assert.deepEqual(tabs, ["results", "overview", "competitors"]);
  });

  it("AC-CMP-004: cancelled Rovaniemen Joulujudo 2026 shows only Overview and Info", () => {
    assert.deepEqual(competitionTabs("cancelled", everything), ["overview", "info"]);
    assert.deepEqual(competitionTabs("cancelled", none), ["overview"]);
  });

  it("AC-CMP-004: a published competition shows every tab its content allows, in order", () => {
    assert.deepEqual(competitionTabs("published", everything), [
      "overview",
      "info",
      "competitors",
      "registration",
      "match_list",
      "results",
      "video",
    ]);
    assert.deepEqual(competitionTabs("published", none), [
      "overview",
      "competitors",
      "registration",
    ]);
  });

  it("AC-CMP-004: Video shows when at least one stream is set", () => {
    assert.ok(competitionTabs("published", { ...none, streamCount: 1 }).includes("video"));
    assert.ok(competitionTabs("completed", { ...none, streamCount: 1 }).includes("video"));
  });
});

describe("bilingual text", () => {
  it("is null without Finnish, and English is null when empty", () => {
    assert.equal(ltext(null, "x"), null);
    assert.equal(ltext("", null), null);
    assert.deepEqual(ltext("a", ""), { fi: "a", en: null });
    assert.deepEqual(ltext("a", "b"), { fi: "a", en: "b" });
  });
});

describe("BR-CMP-005: results first after the competition", () => {
  it("BR-CMP-005: a completed competition with results has Results first", () => {
    assert.deepEqual(competitionTabs("completed", everything), [
      "results",
      "overview",
      "info",
      "competitors",
      "video",
    ]);
  });

  it("BR-CMP-005: otherwise the tabs keep their order", () => {
    assert.deepEqual(competitionTabs("completed", none), ["overview", "competitors"]);
    assert.equal(competitionTabs("published", everything)[0], "overview");
  });
});
