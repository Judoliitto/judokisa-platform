// What an import would save, without a database (features/results-interface.md). People are from
// sample-data.md.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CompetitionResults, ResultClass, ResultCompetitor } from "@judokisa/results";
import { classSlugs, planImport, type CompetitionFacts } from "../src/results/plan.ts";

const id = (number: number) => `0193a5c0-0000-7000-8000-${String(number).padStart(12, "0")}`;
const AINO_ENTRY = id(4711);
const AINO = id(4004);

const facts: CompetitionFacts = {
  entries: [{ entryId: AINO_ENTRY, personId: AINO, firstName: "Aino", lastName: "Koskinen" }],
  categories: [
    { id: id(1), code: "T18", weightClasses: ["-57", "+63"] },
    { id: id(2), code: "M", weightClasses: ["-60", "open"] },
    { id: id(3), code: "P11", weightClasses: [] },
  ],
  shown: null,
};

const competitor = (extra: Partial<ResultCompetitor> = {}): ResultCompetitor => ({
  ref: "c1",
  firstName: "Aino",
  lastName: "KOSKINEN",
  club: "Seinäjoen JS",
  entryId: AINO_ENTRY,
  withdrawn: false,
  ...extra,
});

const resultClass = (extra: Partial<ResultClass> = {}): ResultClass => ({
  key: "a",
  name: "T18-57",
  status: "finished",
  structure: null,
  competitors: [competitor()],
  placements: [{ position: 1, ref: "c1" }],
  matches: [],
  ...extra,
});

const results = (...classes: ResultClass[]): CompetitionResults => ({
  source: "judoshiai_files",
  classes,
});
const plan = (...classes: ResultClass[]) => planImport(results(...classes), [], facts);
const linked = (extra: Partial<ResultCompetitor>) =>
  plan(resultClass({ competitors: [competitor(extra)] })).classes[0]?.links.get("c1") ?? null;

describe("linking to entries (BR-RES-021)", () => {
  const link = { entryId: AINO_ENTRY, personId: AINO };

  it("needs one of the names, without case and accents", () => {
    assert.deepEqual(linked({}), link);
    assert.deepEqual(linked({ entryId: AINO_ENTRY.toUpperCase() }), link);
    assert.deepEqual(linked({ firstName: "Áino", lastName: "Saarinen" }), link);
    assert.deepEqual(linked({ firstName: null }), link);
    assert.equal(linked({ firstName: "Ronja", lastName: "SAARINEN" }), null);
    assert.equal(linked({ firstName: "Koskinen", lastName: "Aino" }), null);
  });

  it("never links by name alone, nor a competitor without a name", () => {
    assert.equal(linked({ entryId: null }), null);
    assert.equal(linked({ entryId: id(4712) }), null);
    assert.equal(linked({ firstName: null, lastName: null }), null);
    assert.equal(linked({ firstName: "", lastName: " " }), null);
  });
});

describe("matching a class to a category (BR-RES-022)", () => {
  const place = (name: string) => {
    const [one] = plan(resultClass({ name })).classes;
    return [one?.categoryId, one?.weightClass];
  };

  it("ignores spaces and case", () => {
    for (const name of ["T18-57", "T18 -57", "t18 - 57"])
      assert.deepEqual(place(name), [id(1), "-57"]);
    assert.deepEqual(place("T18 +63"), [id(1), "+63"]);
  });

  it("takes the code alone as the open class or a category without weight classes", () => {
    assert.deepEqual(place("M"), [id(2), "open"]);
    assert.deepEqual(place("M open"), [id(2), "open"]);
    assert.deepEqual(place("P11"), [id(3), null]);
  });

  it("matches nothing else", () => {
    for (const name of ["T18", "T18-63", "P11-27/30"]) assert.deepEqual(place(name), [null, null]);
  });
});

describe("the names of classes in addresses", () => {
  it("are plain, with + as plus and a number for the later of two alike", () => {
    assert.deepEqual(classSlugs(["T18 -57", "M +100", "P11-27/30", "Pojat Ä", "+"]), [
      "t18-57",
      "m-plus100",
      "p11-27-30",
      "pojat-a",
      "plus",
    ]);
    assert.deepEqual(classSlugs(["A", "a", "A 2", "A!", "?"]), ["a", "a-3", "a-2", "a-4", "class"]);
  });
});

describe("warnings (BR-RES-018)", () => {
  it("tell of links, classes and missing classes by class name and count, never by key", () => {
    const { warnings } = planImport(
      results(
        resultClass({
          name: "T18-57/63",
          competitors: [
            competitor(),
            competitor({ ref: "c2", entryId: null }),
            competitor({ ref: "c3", entryId: null, firstName: null, lastName: null }),
          ],
        }),
      ),
      [{ code: "date_unreadable", classKey: null, count: 1 }],
      {
        ...facts,
        shown: { resultSetId: id(9), contentHash: null, classNames: ["t18 -57/63", "T18-57"] },
      },
    );
    assert.deepEqual(warnings, [
      { code: "date_unreadable", className: null, count: 1 },
      { code: "unlinked_competitor", className: "T18-57/63", count: 1 },
      { code: "unmatched_class", className: "T18-57/63", count: 1 },
      { code: "missing_class", className: "T18-57", count: 1 },
    ]);
  });
});

describe("the hash of the content (BR-RES-025)", () => {
  it("depends on the results, not on the order of the fields or the links", () => {
    const one = resultClass();
    const reordered = Object.fromEntries(Object.entries(one).reverse()) as unknown as ResultClass;
    const { contentHash } = plan(one);
    assert.equal(plan(reordered).contentHash, contentHash);
    assert.equal(
      planImport(results(one), [], { ...facts, entries: [], categories: [] }).contentHash,
      contentHash,
    );
    assert.notEqual(plan(resultClass({ status: "in_progress" })).contentHash, contentHash);
  });
});
