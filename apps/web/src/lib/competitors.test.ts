import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { byGrade, competitorRows, gradeOrder, weightOrder } from "./competitors.ts";

const entry = (lastName: string, grade: string | null = null) => ({
  participants: [
    { firstName: "Aada", lastName, nationality: "FIN", club: null, grade, birthYear: 2012 },
  ],
});

const category = (code: string, weightClasses: { weightClass: string; names: string[] }[]) => ({
  categoryId: `id-${code}`,
  entryType: "individual" as const,
  code,
  name: { fi: code, en: null },
  registeredCount: 0,
  waitlistedCount: 0,
  weightClasses: weightClasses.map(({ weightClass, names }) => ({
    weightClass,
    competitors: names.map((name) => entry(name)),
  })),
});

describe("AC-REG-024 — Filtering and sorting the public competitor list", () => {
  it("AC-REG-024: the default order is category, weight class, last name", () => {
    const rows = competitorRows({
      registeredCount: 4,
      waitlistedCount: 0,
      categories: [
        category("T15", [
          { weightClass: "+63", names: ["Aalto"] },
          // Finnish order: ä after z.
          { weightClass: "-44", names: ["Äijälä", "Ylönen"] },
        ]),
        category("N", [{ weightClass: "-57", names: ["Aho"] }]),
      ],
    });
    assert.deepEqual(
      rows.map((row) => row.participants[0]?.lastName),
      ["Ylönen", "Äijälä", "Aalto", "Aho"],
    );
  });

  it("AC-REG-024: weight classes go by weight, lighter first, the open class last", () => {
    const classes = ["open", "+100", "-100", "-73", "-8"];
    assert.deepEqual(
      classes.sort((a, b) => weightOrder(a) - weightOrder(b)),
      ["-8", "-73", "-100", "+100", "open"],
    );
  });

  it("AC-REG-024: grades go from 6. kyu up to the dan grades, none first", () => {
    const grades = ["dan2", "kyu1", null, "dan1", "kyu6"];
    assert.deepEqual(
      grades.sort((a, b) => gradeOrder(a) - gradeOrder(b)),
      [null, "kyu6", "kyu1", "dan1", "dan2"],
    );
    const row = (grade: string) => ({
      ...entry("A", grade),
      id: grade,
      categoryId: "",
      categoryOrder: 0,
      categoryCode: "",
      weightClass: null,
    });
    assert.ok(byGrade(row("kyu2"), row("dan1")) < 0);
  });
});
