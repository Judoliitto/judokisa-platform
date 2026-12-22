import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseFirstTimeProfile, signupAllowed } from "../src/accounts/signup.ts";
import { finnishToday } from "../src/principal.ts";

const today = "2026-11-22";
const valid = {
  firstName: "Sanna",
  lastName: "Lehtinen",
  dateOfBirth: "1985-06-14",
  gender: "woman",
};

describe("BR-ID-012: sign-up age by the exact date of birth", () => {
  it("refuses Eetu Lehtinen, born 14.3.2017, on 22.11.2026", () => {
    assert.equal(signupAllowed("2017-03-14", today), false);
  });
  it("allows sign-up on the 13th birthday and refuses the day before", () => {
    assert.equal(signupAllowed("2013-11-22", today), true);
    assert.equal(signupAllowed("2013-11-23", today), false);
  });
  it("counts a 29 February birthday from 28 February in a common year (Q42)", () => {
    assert.equal(signupAllowed("2012-02-29", "2025-02-27"), false);
    assert.equal(signupAllowed("2012-02-29", "2025-02-28"), true);
  });
  it("uses the Finnish calendar date, not UTC", () => {
    // 22:30 UTC on 21.11. is already 22.11. in Helsinki.
    assert.equal(finnishToday(new Date("2026-11-21T22:30:00Z")), "2026-11-22");
    assert.equal(finnishToday(new Date("2026-11-21T21:59:59Z")), "2026-11-21");
  });
});

describe("BR-ID-011: first-time profile validation", () => {
  it("accepts a complete profile and tidies the names", () => {
    const parsed = parseFirstTimeProfile({ ...valid, firstName: "  Sanna  " }, today);
    assert.deepEqual(parsed, { ok: true, profile: valid });
  });
  it("names every missing field, without echoing values", () => {
    const parsed = parseFirstTimeProfile({}, today);
    assert.ok(!parsed.ok);
    assert.deepEqual(
      parsed.errors.map((issue) => [issue.pointer, issue.code]),
      [
        ["/firstName", "required"],
        ["/lastName", "required"],
        ["/dateOfBirth", "required"],
        ["/gender", "required"],
      ],
    );
  });
  it("refuses impossible, future and malformed dates and unknown genders", () => {
    for (const [dateOfBirth, code] of [
      ["2015-02-29", "invalid_date"],
      ["14.3.2017", "invalid_date"],
      ["2026-11-23", "out_of_range"],
      ["1899-12-31", "out_of_range"],
    ]) {
      const parsed = parseFirstTimeProfile({ ...valid, dateOfBirth }, today);
      assert.deepEqual(!parsed.ok && parsed.errors, [{ pointer: "/dateOfBirth", code }]);
    }
    const parsed = parseFirstTimeProfile({ ...valid, gender: "other" }, today);
    assert.deepEqual(!parsed.ok && parsed.errors, [{ pointer: "/gender", code: "invalid_value" }]);
  });
  it("accepts a name of 100 characters and refuses a longer one", () => {
    const longest = { ...valid, lastName: "x".repeat(100) };
    assert.deepEqual(parseFirstTimeProfile(longest, today), { ok: true, profile: longest });
    const parsed = parseFirstTimeProfile({ ...valid, lastName: "x".repeat(101) }, today);
    assert.deepEqual(!parsed.ok && parsed.errors, [
      { pointer: "/lastName", code: "too_long", params: { max: 100 } },
    ]);
  });
  it("refuses unknown fields such as a club before claims exist (BR-API-008)", () => {
    const parsed = parseFirstTimeProfile({ ...valid, clubId: "x" }, today);
    assert.deepEqual(parsed, {
      ok: false,
      code: "unknown_field",
      errors: [{ pointer: "/clubId", code: "unknown_field" }],
    });
  });
});
