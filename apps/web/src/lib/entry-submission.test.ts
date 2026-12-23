// What the registration form sends and how it reads the answer. People from sample-data.md.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { failureReason, needsAcceptance, newEntry } from "./entry-submission.ts";
import { NO_CLUB, type Draft, type ExtraField, type RegistrationPerson } from "./registration.ts";

const person = { personId: "eetu" } as RegistrationPerson;
const draft: Draft = {
  categoryId: "p11",
  weightClass: "-30",
  clubId: "jukara",
  email: " sanna.lehtinen@example.com ",
  phone: " ",
  extras: {},
};
const field = (key: string, type: ExtraField["type"]): ExtraField => ({
  key,
  type,
  label: { fi: key, en: null },
  required: false,
});

describe("newEntry", () => {
  it("AC-REG-003: sends the choices, trimmed, with null for no phone", () => {
    assert.deepEqual(newEntry({ person, draft }, [], false), {
      personId: "eetu",
      categoryId: "p11",
      weightClass: "-30",
      clubId: "jukara",
      contactEmail: "sanna.lehtinen@example.com",
      contactPhone: null,
      extraValues: [],
      acceptWarnings: false,
    });
  });

  it("AC-REG-005: sends null for no club", () => {
    const none = { person, draft: { ...draft, clubId: NO_CLUB } };
    assert.equal(newEntry(none, [], false).clubId, null);
  });

  it("AC-REG-011: sends an unticked checkbox, a number with a comma, and no empty values", () => {
    const fields = [
      field("photo", "checkbox"),
      field("height", "number"),
      field("camp", "select"),
      field("diet", "text"),
    ];
    const extras = { height: "150,5", camp: "kyllä", diet: " " };
    assert.deepEqual(newEntry({ person, draft: { ...draft, extras } }, fields, true).extraValues, [
      { key: "photo", value: false },
      { key: "height", value: 150.5 },
      { key: "camp", value: "kyllä" },
    ]);
  });
});

describe("the answer", () => {
  it("AC-REG-007: only a category that doesn't fit needs acceptance", () => {
    const result = (code: string) => ({
      index: 0,
      outcome: "succeeded" as const,
      warnings: [{ code }],
    });
    assert.ok(needsAcceptance(result("age_ineligible")));
    assert.ok(needsAcceptance(result("gender_ineligible")));
    assert.ok(!needsAcceptance(result("date_of_birth_missing")));
    assert.ok(!needsAcceptance({ index: 0, outcome: "succeeded" }));
  });

  it("names the reason of a failure", () => {
    const problem = (code: string, pointer?: string) => ({
      type: "",
      title: "",
      status: 422,
      code,
      ...(pointer ? { errors: [{ pointer, code: "invalid_value" }] } : {}),
    });
    assert.equal(failureReason(problem("already_entered")), "alreadyEntered");
    assert.equal(
      failureReason(problem("validation_failed", "/entries/0/contactPhone")),
      "phoneInvalid",
    );
    assert.equal(
      failureReason(problem("validation_failed", "/entries/2/extraValues/0")),
      "extrasInvalid",
    );
    assert.equal(failureReason(problem("something_new")), "other");
    assert.equal(failureReason(undefined), "other");
  });
});
