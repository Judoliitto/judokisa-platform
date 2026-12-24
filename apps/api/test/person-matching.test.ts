// Matching a new person against existing ones (features/identity-accounts.md BR-ID-013,
// features/delegations.md BR-ID-049), with the names of specs/sample-data.md written in other ways.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { narrowByClub, normalizedName, sameName } from "../src/persons/matching.ts";

describe("BR-ID-013: matching names", () => {
  const same: [string, string, string][] = [
    ["case", "ELLA", "ella"],
    ["Finnish and Swedish letters", "Räsänen", "Rasanen"],
    ["an accent as a character of its own", "Nystro\u0308m", "Nyström"],
    ["foreign letters", "Çağrı Žižek", "cagri zizek"],
    ["letters without a separate accent", "Bjørn Łuße", "bjorn lusse"],
    ["a capital İ", "İlkay", "ilkay"],
    ["spaces around and between", "  Ella \t Maria ", "Ella Maria"],
    ["a no-break space", "Ella\u00a0Maria", "Ella Maria"],
    ["a double name with a space", "Anna-Liisa", "Anna Liisa"],
    ["a double name with spaces around the hyphen", "Anna - Liisa", "anna-liisa"],
    ["other hyphens", "Anna\u2011Liisa", "Anna–Liisa"],
    ["an invisible character", "Anna\u200bLiisa", "AnnaLiisa"],
    ["apostrophes", "O'Connor", "O’Connor"],
  ];
  for (const [what, a, b] of same)
    it(`the same: ${what}`, () => {
      assert.equal(normalizedName(a), normalizedName(b));
    });

  const different: [string, string, string][] = [
    ["one of two first names", "Anna-Liisa", "Anna"],
    ["a double name written together", "Anna-Liisa", "Annaliisa"],
    ["another order", "Anna Liisa", "Liisa Anna"],
    ["one letter", "Ella", "Elle"],
    ["another alphabet", "Элла", "Ella"],
  ];
  for (const [what, a, b] of different)
    it(`different: ${what}`, () => {
      assert.notEqual(normalizedName(a), normalizedName(b));
    });

  it("first and last names are compared on their own", () => {
    const ella = { firstName: "Ella", lastName: "Koivisto" };
    assert.ok(sameName(ella, { firstName: "ella", lastName: "KOIVISTO " }));
    assert.ok(!sameName(ella, { firstName: "Koivisto", lastName: "Ella" }));
    assert.ok(!sameName(ella, { firstName: "Ella", lastName: "Koskinen" }));
    assert.ok(!sameName(ella, { firstName: "Emma", lastName: "Koivisto" }));
  });
});

it("BR-ID-049: the club picks among matches, and never turns them into none", () => {
  assert.deepEqual(narrowByClub(["a", "b"], new Set(["b"])), ["b"]);
  assert.deepEqual(narrowByClub(["a", "b"], new Set()), ["a", "b"]);
  assert.deepEqual(narrowByClub(["a", "b", "c"], new Set(["a", "c"])), ["a", "c"]);
  assert.deepEqual(narrowByClub(["a"], new Set()), ["a"]);
  assert.deepEqual(narrowByClub([], new Set(["b"])), []);
});
