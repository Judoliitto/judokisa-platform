import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addWeight,
  classBadge,
  hasFewCompetitors,
  weightLabel,
  weightsError,
  withLockedClasses,
} from "./weight-classes.ts";

const P15 = ["-34", "-38", "-42", "+42"];

describe("weight classes (BR-CMP-016)", () => {
  it("reads a typed class", () => {
    assert.equal(weightLabel(" −70,5 "), "-70.5");
    assert.equal(weightLabel("Open"), "open");
    for (const text of ["70", "-", "-70kg", "-1000", ""]) assert.equal(weightLabel(text), null);
  });

  it("adds a class in its place, the + class last", () => {
    assert.deepEqual(addWeight(["-34", "-42", "+42"], "-38"), { labels: P15 });
    assert.deepEqual(addWeight([], "open"), { labels: ["open"] });
    assert.deepEqual(addWeight(P15, "-38"), { error: "duplicate" });
    assert.deepEqual(addWeight(P15, "+50"), { error: "plus" });
    assert.deepEqual(addWeight(P15, "open"), { error: "open" });
    assert.deepEqual(addWeight(["open"], "-38"), { error: "open" });
    assert.deepEqual(addWeight(P15, "38"), { error: "format" });
  });

  it("AC-CMP-010: says which lists can be saved", () => {
    assert.equal(weightsError(P15), null);
    assert.equal(weightsError(["open"]), null);
    assert.equal(weightsError(["-38", "-34", "+34"]), "invalid");
    assert.equal(weightsError(["-34", "-38", "+42"]), "plus_limit");
    assert.equal(weightsError(["+42"]), "plus_limit");
    assert.equal(weightsError([]), "required");
  });
});

describe("locked and small classes", () => {
  it("BR-REG-123: a class with entries comes back to its place when it was taken out", () => {
    assert.deepEqual(withLockedClasses(["-30", "-38", "+38"], ["-34", "-30"]), [
      "-30",
      "-34",
      "-38",
      "+38",
    ]);
    assert.deepEqual(withLockedClasses(["-30"], ["-30"]), ["-30"]);
  });

  it("AC-REG-118: 1 or 2 registered entries are few, 0 and 3 are not", () => {
    assert.deepEqual([0, 1, 2, 3].map(hasFewCompetitors), [false, true, true, false]);
  });
});

describe("the badge of a weight class", () => {
  const badge = (registeredCount: number, waitlistedCount: number) =>
    classBadge({ registeredCount, waitlistedCount });

  it("BR-REG-121: counts the registered, and those waiting only when nobody is registered", () => {
    assert.deepEqual(badge(5, 2), { kind: "count", count: 5 });
    assert.deepEqual(badge(3, 0), { kind: "count", count: 3 });
    assert.deepEqual(badge(2, 4), { kind: "few", count: 2 });
    assert.deepEqual(badge(1, 0), { kind: "few", count: 1 });
    assert.deepEqual(badge(0, 2), { kind: "waiting", count: 2 });
    assert.deepEqual(badge(0, 0), { kind: "none", count: 0 });
  });
});
