import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gradeParts, myPeoplePath, personPath, revokeOutcome } from "./my-people.ts";

describe("My people", () => {
  it("has its addresses in both languages", () => {
    assert.equal(myPeoplePath("fi"), "/omat/henkilot");
    assert.equal(personPath("abc", "en"), "/en/omat/henkilot/abc");
  });

  it("reads a judo grade", () => {
    assert.deepEqual(gradeParts("kyu6"), { kind: "kyu", number: 6 });
    assert.deepEqual(gradeParts("dan10"), { kind: "dan", number: 10 });
    assert.equal(gradeParts(null), null);
  });

  it("BR-ID-039, BR-ID-040: tells the answers of revokeDelegation apart", () => {
    assert.deepEqual([200, 412, 409, 404, 403, 500].map(revokeOutcome), [
      "done",
      "changed",
      "ended",
      "ended",
      "refused",
      "failed",
    ]);
  });
});
