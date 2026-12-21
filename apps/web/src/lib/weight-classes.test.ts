import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addWeight, weightLabel, weightsError } from "./weight-classes.ts";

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
