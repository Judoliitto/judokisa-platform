// The categories' response items (features/competitions.md §4 listCompetitionCategories,
// BR-CMP-016).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { type CategoryRow, categoryItems } from "../src/competitions/categories.ts";

const p15: CategoryRow = {
  id: "0193a5c0-0000-7000-8000-000000040104",
  entry_type: "individual",
  code: "P15",
  name_fi: "U15 pojat",
  name_en: "U15 boys",
  min_age: 13,
  max_age: 15,
  gender: "men",
  max_entries: null,
  registered_count: 0,
};
const kata: CategoryRow = {
  ...p15,
  id: "0193a5c0-0000-7000-8000-0000000401ff",
  entry_type: "kata",
  code: "KATA",
  name_fi: "Kata",
  name_en: "",
  min_age: null,
  max_age: null,
  gender: "both",
  max_entries: 20,
  registered_count: 3,
};

describe("competition categories (BR-CMP-016)", () => {
  it("gives each category its own weight classes, in order, and keeps the category order", () => {
    const items = categoryItems(
      [kata, p15],
      [
        { category_id: p15.id, label: "-34" },
        { category_id: p15.id, label: "+66" },
      ],
    );
    assert.deepEqual(
      items.map((item) => [item.code, item.weightClasses]),
      [
        ["KATA", []],
        ["P15", ["-34", "+66"]],
      ],
    );
  });

  it("answers a missing English name and missing limits as null", () => {
    const [item] = categoryItems([kata], []);
    assert.ok(item);
    assert.deepEqual(item.name, { fi: "Kata", en: null });
    assert.equal(item.minAge, null);
    assert.equal(item.maxAge, null);
    assert.equal(item.maxEntries, 20);
    assert.equal(item.registeredCount, 3);
  });
});
