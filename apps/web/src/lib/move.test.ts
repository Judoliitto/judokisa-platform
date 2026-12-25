import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  defaultTarget,
  movePlan,
  noticeCategories,
  targetCategories,
  waitFor,
  weightFor,
  type MoveCategory,
  type MoveItem,
  type MoveResult,
} from "./move.ts";

const category = (
  id: string,
  weightClasses: string[],
  more: Partial<MoveCategory> = {},
): MoveCategory => ({
  id,
  code: id,
  name: { fi: id },
  entryType: "individual",
  minAge: null,
  maxAge: null,
  gender: "men",
  maxEntries: null,
  weightClasses,
  ...more,
});
const P11 = category("P11", ["-30", "-34", "-38", "+55"]);
const P13 = category("P13", ["-34", "-42"]);
const KATA = category("KATA", [], { entryType: "kata" });

describe("the target of a move", () => {
  it("is offered only among categories with weight classes", () => {
    assert.deepEqual(targetCategories([P11, KATA]), [P11]);
  });

  it("keeps the weight, else takes the next one up, else the heaviest", () => {
    assert.equal(weightFor(P13.weightClasses, "-34"), "-34");
    assert.equal(weightFor(P13.weightClasses, "-38"), "-42");
    assert.equal(weightFor(P13.weightClasses, "+55"), "-42");
    assert.equal(weightFor(P11.weightClasses, "-42"), "+55");
  });

  it("starts at the last chosen entry's class", () => {
    const chosen = [
      { category: { id: "P11" }, weightClass: "-30" },
      { category: { id: "P11" }, weightClass: "-34" },
    ];
    assert.deepEqual(defaultTarget([P11, P13], chosen, null), {
      categoryId: "P11",
      weightClass: "-34",
    });
  });

  it("takes the heaviest entry's class in a named category", () => {
    const chosen = [
      { category: { id: "P11" }, weightClass: "-38" },
      { category: { id: "P11" }, weightClass: "-30" },
    ];
    assert.deepEqual(defaultTarget([P11, P13], chosen, "P13"), {
      categoryId: "P13",
      weightClass: "-42",
    });
    assert.equal(defaultTarget([KATA], chosen, null), null);
  });
});

const item = (entryId: string, more: Partial<MoveItem> = {}): MoveItem => ({
  entryId,
  outcome: "moved",
  version: "1",
  status: "registered",
  overCapacity: false,
  warnings: [],
  otherEntryId: null,
  ...more,
});
const result = (entries: MoveItem[]): MoveResult => ({
  moveId: null,
  target: {
    categoryId: "P11",
    weightClass: "-34",
    maxEntries: 5,
    freePlaces: 1,
    entryIds: [],
  },
  entries,
});
const age = { code: "age_ineligible", params: { minAge: 9, maxAge: 11, year: 2026 } };

describe("a move's preview", () => {
  const preview = result([
    item("a", { warnings: [age] }),
    item("b", { overCapacity: true }),
    item("c", { outcome: "already_entered", otherEntryId: "x", warnings: [age] }),
    item("d", { outcome: "unchanged", overCapacity: true }),
    item("e", { warnings: [{ code: "date_of_birth_missing" }] }),
  ]);
  const changing = new Set(["a", "b", "c", "e"]);

  it("lists what must be accepted or left out", () => {
    const plan = movePlan(preview, changing, new Set());
    assert.deepEqual(
      plan.warned.map(({ entryId }) => entryId),
      ["a"],
    );
    assert.deepEqual(
      plan.over.map(({ entryId }) => entryId),
      ["b"],
    );
    assert.equal(plan.warningsKey, "a:age_ineligible");
    assert.deepEqual(
      plan.unresolved.map(({ entryId }) => entryId),
      ["c"],
    );
    assert.deepEqual(plan.sent, ["a", "b", "c", "d", "e"]);
  });

  it("sends nothing that is left out", () => {
    const plan = movePlan(preview, changing, new Set(["c"]));
    assert.deepEqual(plan.unresolved, []);
    assert.deepEqual(plan.sent, ["a", "b", "d", "e"]);
  });

  it("asks again when there is a new warning or more goes over", () => {
    const before = movePlan(preview, changing, new Set());
    const after = movePlan(
      result([...preview.entries, item("f", { warnings: [age], overCapacity: true })]),
      new Set([...changing, "f"]),
      new Set(),
    );
    assert.notEqual(after.warningsKey, before.warningsKey);
    assert.notEqual(after.excessKey, before.excessKey);
  });
});

describe("a move that waits for a class", () => {
  it("notices an added and a changed category, but not a count", () => {
    const waiting = waitFor([P11, P13]);
    assert.equal(waiting.readyId, null);
    assert.equal(noticeCategories(waiting, [P11, { ...P13 }, KATA]), waiting);

    const added = noticeCategories(waiting, [P11, P13, category("P13-15", ["-46"])]);
    assert.equal(added.readyId, "P13-15");

    const changed = noticeCategories(added, [
      { ...P11, weightClasses: [...P11.weightClasses, "-42"] },
      P13,
      category("P13-15", ["-46"]),
    ]);
    assert.equal(changed.readyId, "P11");
  });

  it("offers what was changed last, also before a category added earlier in the list", () => {
    // The organizer adds P13-15, then edits a category that comes after it: each save is seen.
    const before = category("P15", ["-50"]);
    const added = category("P13-15", ["-46"]);
    const first = noticeCategories(waitFor([P11, before]), [P11, added, before]);
    assert.equal(first.readyId, "P13-15");
    const second = noticeCategories(first, [P11, added, { ...before, maxAge: 15 }]);
    assert.equal(second.readyId, "P15");
    // And the other way round: a later addition wins over an earlier edit further down.
    const third = noticeCategories(second, [
      category("P9", ["-24"]),
      P11,
      added,
      { ...before, maxAge: 15 },
    ]);
    assert.equal(third.readyId, "P9");
    // Reading the same categories again keeps it.
    assert.equal(
      noticeCategories(third, [category("P9", ["-24"]), P11, added, { ...before, maxAge: 15 }]),
      third,
    );
  });

  it("forgets a category that is deleted", () => {
    const added = noticeCategories(waitFor([P11]), [P11, P13]);
    assert.equal(noticeCategories(added, [P11]).readyId, null);
  });
});
