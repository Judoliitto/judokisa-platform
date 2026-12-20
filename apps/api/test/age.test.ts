import assert from "node:assert/strict";
import { it } from "node:test";
import { ageOn } from "../src/principal.ts";

it("Q42: a leap birthday reaches 13 and 18 on 28 February in non-leap years", () => {
  const leapDay = "2012-02-29";
  assert.equal(ageOn(leapDay, "2025-02-27"), 12);
  assert.equal(ageOn(leapDay, "2025-02-28"), 13);
  assert.equal(ageOn(leapDay, "2030-02-27"), 17);
  assert.equal(ageOn(leapDay, "2030-02-28"), 18);
  assert.equal(ageOn(leapDay, "2028-02-28"), 15);
  assert.equal(ageOn(leapDay, "2028-02-29"), 16);
});
