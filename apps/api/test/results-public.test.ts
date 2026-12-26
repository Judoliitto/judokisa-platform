// The rules of the public results that need no database (features/results-interface.md).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ResultMatch } from "@judokisa/results";
import {
  areMatchesPublic,
  classResults,
  competitionResults,
  MATCHES_HIDDEN,
  readableName,
} from "../src/results/public.ts";
import type { ClassResultsFacts } from "../src/results/public-repository.ts";

describe("BR-RES-006: readable names", () => {
  it("AC-RES-009: a name in capitals has only the first letter of each part as a capital", () => {
    for (const [received, shown] of [
      ["SAARINEN", "Saarinen"],
      ["VIRTANEN-MÄKI", "Virtanen-Mäki"],
      ["O'BRIEN", "O'Brien"],
      ["ÅKERBLOM", "Åkerblom"],
      ["A\u0308IJA\u0308LA\u0308", "A\u0308ija\u0308la\u0308"],
      ["VON ESSEN", "Von Essen"],
      ["McDonald", "McDonald"],
      ["von Essen", "von Essen"],
      ["J.", "J."],
      [null, null],
    ] as const) {
      assert.equal(readableName(received, null), shown);
    }
  });

  it("AC-RES-009: a linked name that matches has the spelling of the entry, another doesn't", () => {
    assert.equal(readableName("MCDONALD", "McDonald"), "McDonald");
    assert.equal(readableName("MAKI", "Mäki"), "Mäki");
    assert.equal(readableName("LEHTINEN", "Virtanen"), "Lehtinen");
    assert.equal(readableName(null, "Virtanen"), null);
  });
});

describe("BR-RES-003: whether matches are public is decided in one place", () => {
  const T13 = { code: "T13", nameFi: "Tytöt alle 13", nameEn: null, maxAge: 12 };
  const person = (ref: string, firstName: string) => ({
    ref,
    firstName,
    lastName: null,
    club: null,
    personId: null,
    enteredFirstName: null,
    enteredLastName: null,
    withdrawn: false,
  });
  const match = (number: number): ResultMatch & ClassResultsFacts["matches"][number] => ({
    key: "k",
    number,
    status: "finished",
    blue: "7",
    white: "8",
    isBye: false,
    winner: "blue",
    winReason: "unknown",
    techniqueType: null,
    goldenScore: false,
    durationSeconds: null,
    score: null,
    place: { phase: "main", pool: null, round: null, slot: null },
  });
  const facts: ClassResultsFacts = {
    key: "t13-40",
    name: "T13-40",
    status: "finished",
    weightClass: "-40",
    category: T13,
    structure: "best_of_three",
    updatedAt: new Date("2026-10-17T15:12:00Z"),
    competitors: [person("7", "Eeva"), person("8", "Lotta")],
    placements: [
      { position: 1, ref: "7" },
      { position: 2, ref: "8" },
    ],
    matches: [match(1), match(2)],
  };

  it("all are public at first", () => {
    assert.equal(MATCHES_HIDDEN, "none");
    assert.equal(classResults(facts, new Set()).matches.length, 2);
  });

  it("a limited age group has placements only, without the structure", () => {
    for (const hidden of ["all", { under: 13 }] as const) {
      const answer = classResults(facts, new Set(), hidden);
      assert.equal(answer.placements.length, 2);
      assert.deepEqual(answer.matches, []);
      assert.deepEqual(answer.structure, { kind: "unknown" });
    }
    assert.equal(classResults(facts, new Set(), { under: 12 }).matches.length, 2);
  });

  it("a class of adults isn't limited by age, and one of an unknown age is", () => {
    assert.equal(areMatchesPublic({ maxAge: null }, { under: 13 }), true);
    assert.equal(areMatchesPublic(null, { under: 13 }), false);
    assert.equal(areMatchesPublic(null, "none"), true);
    assert.equal(areMatchesPublic({ maxAge: null }, "all"), false);
  });
});

describe("the list of a competition's results", () => {
  const person = (ref: string, position: number | null) => ({
    classId: "k1",
    position,
    ref,
    firstName: "Eeva",
    lastName: null,
    club: null,
    personId: null,
    enteredFirstName: null,
    enteredLastName: null,
  });

  it("names everyone once, and places only who has a placement", () => {
    const [listed] = competitionResults(
      {
        publishedAt: new Date("2026-10-17T15:12:00Z"),
        classes: [
          {
            id: "k1",
            key: "t13-40",
            name: "T13-40",
            status: "finished",
            weightClass: "-40",
            category: null,
            competitorCount: 2,
          },
        ],
        // The first has two places, as a source may give.
        competitors: [person("7", 1), person("7", 2), person("8", null)],
      },
      new Set(),
    ).classes;
    assert.deepEqual(
      listed?.competitors.map((one) => one.ref),
      ["c1", "c2"],
    );
    assert.deepEqual(listed.placements, [
      { position: 1, ref: "c1" },
      { position: 2, ref: "c1" },
    ]);
  });
});
