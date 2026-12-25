// The profile screen's rules (features/identity-accounts.md §5). People from sample-data.md.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { isoFromFinnishDate } from "../../../../packages/ui/src/finnish-date.ts";
import { defaultCategories } from "./default-categories.ts";
import { draftOf, fieldErrors, patchOf, weightChoices, type Person } from "./profile.ts";

const FIELDS = [
  "firstName",
  "lastName",
  "dateOfBirth",
  "gender",
  "nationality",
  "judoGrade",
  "phone",
  "email",
  "defaultCategoryCode",
  "defaultWeightClass",
  "avatar",
  "publicPageVisible",
] as const;

// Iida Lehtinen as she sees herself: identity fields are a guardian's (AC-ID-010).
const iida: Person = {
  id: "0",
  version: '"1"',
  firstName: "Iida",
  lastName: "Lehtinen",
  dateOfBirth: "2012-08-02",
  gender: "woman",
  nationality: "FIN",
  judoGrade: "kyu3",
  clubs: [],
  phone: null,
  email: "iida.lehtinen@example.com",
  defaultCategoryCode: null,
  defaultWeightClass: "-44",
  avatar: null,
  avatarBelt: "green",
  publicPageVisible: true,
  fieldRights: FIELDS.map((field) =>
    ["phone", "defaultCategoryCode", "defaultWeightClass", "avatar", "publicPageVisible"].includes(
      field,
    )
      ? { field, canEdit: true, reason: null }
      : { field, canEdit: false, reason: field === "email" ? "account_email" : "guardian_only" },
  ),
};
const editable: Person = {
  ...iida,
  fieldRights: FIELDS.map((field) => ({ field, canEdit: true, reason: null })),
};

describe("patchOf", () => {
  it("AC-ID-010: sends only the changed fields the caller may change", () => {
    const edits = { phone: " 040 000 0009 ", dateOfBirth: "1.1.2000", firstName: "Ida" };
    assert.deepEqual(patchOf(iida, edits, isoFromFinnishDate), {
      patch: { phone: "040 000 0009" },
    });
  });

  it("sends nothing when nothing differs", () => {
    assert.deepEqual(patchOf(editable, draftOf(editable), isoFromFinnishDate), { patch: null });
  });

  it("empties a field with null and reads the date and the country", () => {
    const edits = { defaultWeightClass: "", dateOfBirth: "3.8.2012", nationality: " swe" };
    assert.deepEqual(patchOf(editable, edits, isoFromFinnishDate), {
      patch: { defaultWeightClass: null, dateOfBirth: "2012-08-03", nationality: "SWE" },
    });
  });

  it("AC-REC-007: sends the avatar's name and never a belt, and null for the initials", () => {
    const fox: Person = { ...iida, avatar: "fox", publicPageVisible: false };
    const patchFor = (person: Person, edits: Parameters<typeof patchOf>[1]) =>
      patchOf(person, edits, isoFromFinnishDate);
    assert.deepEqual(patchFor(iida, { avatar: "fox" }), { patch: { avatar: "fox" } });
    assert.deepEqual(patchFor(fox, { avatar: "" }), { patch: { avatar: null } });
    assert.deepEqual(patchFor(fox, { avatar: "fox", publicPageVisible: false }), { patch: null });
    assert.deepEqual(patchFor(fox, { publicPageVisible: true }), {
      patch: { publicPageVisible: true },
    });
  });

  it("AC-REC-008: sends neither for someone who may not change them", () => {
    const child: Person = {
      ...iida,
      fieldRights: FIELDS.map((field) => ({ field, canEdit: false, reason: "guardian_only" })),
    };
    assert.deepEqual(
      patchOf(child, { avatar: "fox", publicPageVisible: false }, isoFromFinnishDate),
      { patch: null },
    );
  });

  it("refuses an emptied name or date and a date that is none", () => {
    assert.deepEqual(patchOf(editable, { firstName: " ", dateOfBirth: "" }, isoFromFinnishDate), {
      errors: { firstName: "required", dateOfBirth: "required" },
    });
    assert.deepEqual(patchOf(editable, { dateOfBirth: "31.2.2012" }, isoFromFinnishDate), {
      errors: { dateOfBirth: "invalid_date" },
    });
  });
});

it("reads the field errors of a 422", () => {
  const problem = {
    errors: [
      { pointer: "/email", code: "invalid_email" },
      { pointer: "/phone", code: "something_new" },
    ],
  };
  assert.deepEqual(fieldErrors(problem as never), {
    email: "invalid_email",
    phone: "invalid_value",
  });
});

describe("default categories", () => {
  it("offers the chosen category's classes and keeps a saved one that is not among them", () => {
    assert.deepEqual(weightChoices("T13", "-99"), [
      ...(defaultCategories.find(({ code }) => code === "T13")?.weightClasses ?? []),
      "-99",
    ]);
    const all = weightChoices("", "");
    assert.equal(all[0], "-25");
    assert.ok(all.indexOf("-100") < all.indexOf("+100"));
  });

  it("is the list a new competition gets (requirements §3)", () => {
    const source = readFileSync(
      new URL("../../../api/src/competitions/creation-repository.ts", import.meta.url),
      "utf8",
    );
    const rows = [...source.matchAll(/\["([A-Z]+\d*)", "([^"]+)", "([^"]+)", .*, "([^"]+)"\],/g)];
    assert.deepEqual(
      rows.map(([, code, fi, en, weights]) => [code, fi, en, weights]),
      defaultCategories.map(({ code, name, weightClasses }) => [
        code,
        name.fi,
        name.en,
        weightClasses.join(" "),
      ]),
    );
  });
});
