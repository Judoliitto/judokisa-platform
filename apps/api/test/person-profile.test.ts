// The rules of a person's profile without a database (BR-ID-022 to BR-ID-025).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AccountPrincipal } from "@judokisa/authz";
import { avatarOf } from "../src/persons/avatar.ts";
import { beltOf } from "../src/persons/belt.ts";
import { crossesAgeLimit } from "../src/persons/date-of-birth.ts";
import { parsePersonPatch } from "../src/persons/profile-input.ts";
import { fieldRefusal, needsAdministrator, PERSON_FIELDS } from "../src/persons/profile.ts";
import { ApiProblem } from "../src/problem.ts";

const TODAY = "2026-11-22";

describe("BR-ID-025: crossing 13 or 18 today", () => {
  const cases: [string, string, string, string, boolean][] = [
    ["17 to 18 today", "2009-03-09", "2008-11-22", TODAY, true],
    ["17 to 18 tomorrow", "2009-03-09", "2008-11-23", TODAY, false],
    ["18 to 17", "2008-11-22", "2008-11-23", TODAY, true],
    ["12 to 13 today", "2013-12-13", "2013-11-22", TODAY, true],
    ["12 to 13 tomorrow", "2013-12-13", "2013-11-23", TODAY, false],
    ["13 to 12", "2013-11-22", "2013-11-23", TODAY, true],
    ["12 to 18", "2013-12-13", "2000-01-01", TODAY, true],
    ["18 to 12", "2000-01-01", "2013-12-13", TODAY, true],
    ["within 13 to 17", "2013-11-22", "2008-11-23", TODAY, false],
    ["within under 13", "2026-11-22", "2013-11-23", TODAY, false],
    ["within 18 and over", "1950-01-01", "2008-11-22", TODAY, false],
    // Q42: someone born on 29 February turns 18 on 28 February in a common year.
    ["leap day, 28.2. of a common year", "2008-03-01", "2008-02-29", "2026-02-28", true],
    ["leap day, 27.2. of a common year", "2008-03-01", "2008-02-29", "2026-02-27", false],
    ["28.2. and leap day are the same age", "2008-02-28", "2008-02-29", "2026-02-28", false],
    ["leap day, 28.2. of a leap year", "2011-02-28", "2012-02-29", "2024-02-28", true],
  ];
  for (const [title, from, to, today, crosses] of cases)
    it(title, () => {
      assert.equal(crossesAgeLimit(from, to, today), crosses);
    });
});

describe("BR-ADM-009: an Administrator's own profile follows the age rules", () => {
  const own = "0193b6e2-0000-7000-8000-0000000000e1";
  const other = "0193b6e2-0000-7000-8000-0000000000e2";
  const identity = [
    "firstName",
    "lastName",
    "dateOfBirth",
    "gender",
    "nationality",
    "judoGrade",
  ] as const;
  const publicProfile = ["avatar", "publicPageVisible"] as const;
  const administrator = (age: number | null): AccountPrincipal => ({
    kind: "account",
    accountId: "0193b6e2-0000-7000-8000-0000000000a1",
    personId: own,
    federationRoles: ["administrator"],
    competitionRoles: [],
    clubRoles: [],
    referee: false,
    age,
  });
  const cases: [number | null, string | null, readonly string[]][] = [
    // An empty date of birth is entered by the person at any age (BR-ID-023).
    [null, null, [...identity.filter((field) => field !== "dateOfBirth"), ...publicProfile]],
    [12, "2013-12-13", [...identity, ...publicProfile]],
    [14, "2012-08-02", identity],
    [18, "2008-11-22", []],
  ];
  for (const [age, dateOfBirth, refused] of cases)
    it(`age ${String(age)}`, () => {
      const refusedOn = (id: string) =>
        PERSON_FIELDS.filter(
          (field) =>
            fieldRefusal(administrator(age), { id, dateOfBirth, hasAccount: false }, field) !==
            null,
        );
      assert.deepEqual(refusedOn(own), refused);
      assert.deepEqual(refusedOn(other), []);
    });

  it("moves others across 13 or 18, never themselves (BR-ID-025)", () => {
    const needs = (id: string, from: string | null, to: string) =>
      needsAdministrator(administrator(18), { id, dateOfBirth: from }, { dateOfBirth: to }, TODAY);
    assert.equal(needs(own, "2008-11-22", "2008-11-23"), true);
    assert.equal(needs(own, "2008-11-22", "2008-11-21"), false);
    assert.equal(needs(own, null, "2000-01-01"), false);
    assert.equal(needs(other, "2008-11-22", "2008-11-23"), false);
  });
});

describe("BR-REC-022: the belt of a grade", () => {
  const belts: [string | null, string][] = [
    [null, "white"],
    ["kyu6", "white"],
    ["kyu5", "yellow"],
    ["kyu4", "orange"],
    ["kyu3", "green"],
    ["kyu2", "blue"],
    ["kyu1", "brown"],
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((dan): [string, string] => [
      `dan${String(dan)}`,
      "black",
    ]),
  ];
  for (const [grade, belt] of belts)
    it(`${String(grade)}: ${belt}`, () => {
      assert.equal(beltOf(grade), belt);
    });

  it("reads only the names it knows from the stored key", () => {
    assert.equal(avatarOf("avatar:short-hair"), "short-hair");
    for (const key of [null, "fox", "avatar:", "avatar:brown", "avatar:fox-brown", "pictures/1"])
      assert.equal(avatarOf(key), null);
  });
});

describe("updatePerson's body", () => {
  const refusal = (body: unknown) => {
    try {
      parsePersonPatch(body, TODAY);
    } catch (error) {
      assert.ok(error instanceof ApiProblem);
      assert.equal(error.status, 422);
      return [error.code, ...(error.options.errors ?? []).map((e) => `${e.pointer} ${e.code}`)];
    }
    return null;
  };

  it("trims text and lets null empty the fields that allow it", () => {
    assert.deepEqual(
      parsePersonPatch(
        { firstName: "  Iida  Maria ", phone: " 040 000 0001 ", nationality: " FIN " },
        TODAY,
      ),
      { firstName: "Iida Maria", phone: "040 000 0001", nationality: "FIN" },
    );
    const empty = {
      judoGrade: null,
      phone: null,
      email: null,
      defaultCategoryCode: null,
      defaultWeightClass: null,
    };
    assert.deepEqual(parsePersonPatch(empty, TODAY), empty);
    assert.deepEqual(parsePersonPatch({ phone: "  " }, TODAY), { phone: null });
  });

  const cases: [unknown, string, string][] = [
    [{ firstName: null }, "/firstName", "required"],
    [{ lastName: "  " }, "/lastName", "required"],
    [{ firstName: "a".repeat(101) }, "/firstName", "too_long"],
    [{ firstName: "a\0" }, "/firstName", "invalid_value"],
    [{ dateOfBirth: null }, "/dateOfBirth", "required"],
    [{ dateOfBirth: "2025-02-29" }, "/dateOfBirth", "invalid_date"],
    [{ dateOfBirth: "2026-11-23" }, "/dateOfBirth", "out_of_range"],
    [{ dateOfBirth: "1899-12-31" }, "/dateOfBirth", "out_of_range"],
    [{ gender: null }, "/gender", "required"],
    [{ gender: "other" }, "/gender", "invalid_value"],
    [{ nationality: "" }, "/nationality", "required"],
    [{ nationality: "fin" }, "/nationality", "invalid_value"],
    [{ judoGrade: "kyu7" }, "/judoGrade", "invalid_value"],
    [{ judoGrade: "dan11" }, "/judoGrade", "invalid_value"],
    [{ phone: "0".repeat(41) }, "/phone", "too_long"],
    [{ phone: 40 }, "/phone", "invalid_value"],
    [{ email: "iida" }, "/email", "invalid_email"],
    [{ email: "" }, "/email", "invalid_email"],
    [{ defaultCategoryCode: "T 15" }, "/defaultCategoryCode", "invalid_value"],
    [{ defaultWeightClass: "44" }, "/defaultWeightClass", "invalid_value"],
    [{ avatar: "cat" }, "/avatar", "invalid_value"],
    [{ avatar: "fox-green" }, "/avatar", "invalid_value"],
    [{ avatar: ["fox"] }, "/avatar", "invalid_value"],
    [{ publicPageVisible: "false" }, "/publicPageVisible", "invalid_value"],
    [{ publicPageVisible: null }, "/publicPageVisible", "required"],
  ];
  for (const [body, pointer, issue] of cases)
    it(`${JSON.stringify(body).slice(0, 40)}: ${issue}`, () => {
      assert.deepEqual(refusal(body), ["validation_failed", `${pointer} ${issue}`]);
    });

  it("refuses no fields and unknown ones", () => {
    for (const body of [undefined, null, [], {}, "x"])
      assert.deepEqual(refusal(body), ["validation_failed", " required"]);
    assert.deepEqual(refusal({ phone: null, pictureKey: "x" }), [
      "unknown_field",
      "/pictureKey unknown_field",
    ]);
  });
});
