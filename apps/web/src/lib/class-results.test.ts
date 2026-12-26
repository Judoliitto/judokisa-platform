import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { className, drawSystem, matchCounts, neighbours } from "./class-results.ts";

const texts = { openWeight: "avoin", weight: (weight: string) => `${weight} kg` };
const category = { code: "T18", name: { fi: "U18 tytöt", en: "U18 girls" } };

describe("class page texts", () => {
  it("writes a class with a true minus, also one that matches no category", () => {
    assert.equal(className({ name: "T18 -57", category, weightClass: "-57" }, texts), "T18 −57 kg");
    assert.equal(className({ name: "T18 +78", category, weightClass: "+78" }, texts), "T18 +78 kg");
    assert.equal(
      className({ name: "P13 avoin", category, weightClass: "open" }, texts),
      "T18 avoin",
    );
    assert.equal(className({ name: "T18", category, weightClass: null }, texts), "T18");
    assert.equal(
      className({ name: "P11 -27/30", category: null, weightClass: null }, texts),
      "P11 −27/30",
    );
    assert.equal(
      className({ name: "T11-25/36", category: null, weightClass: null }, texts),
      "T11-25/36",
    );
  });

  it("names the draw system only when it is known", () => {
    assert.equal(drawSystem({ kind: "unknown" }), null);
    assert.equal(drawSystem({ kind: "knockout" }), "knockout");
    assert.equal(drawSystem({ kind: "knockout", repechage: [{ matches: [1] }] }), "repechage");
    assert.equal(drawSystem({ kind: "two_pools" }), "two_pools");
  });

  it("counts the matches without byes, and gives the classes beside one", () => {
    const match = (isBye: boolean, status: "finished" | "scheduled") => ({ isBye, status });
    const matches = [match(true, "finished"), match(false, "finished"), match(false, "scheduled")];
    assert.deepEqual(matchCounts(matches as never), { count: 2, done: 1 });
    const classes = [{ key: "a" }, { key: "b" }];
    assert.deepEqual(neighbours(classes, "a"), { previous: null, next: { key: "b" } });
    assert.deepEqual(neighbours(classes, "b"), { previous: { key: "a" }, next: null });
    assert.deepEqual(neighbours(classes, "x"), { previous: null, next: null });
  });
});
