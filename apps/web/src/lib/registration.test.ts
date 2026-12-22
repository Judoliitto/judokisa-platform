// The registration form's rules (features/registration.md §5). People from sample-data.md.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  draftProblems,
  emailProblem,
  initialDraft,
  openCategories,
  weightFor,
  type Category,
  type RegistrationPerson,
} from "./registration.ts";

const category = (id: string, code: string, weightClasses: string[]): Category => ({
  id,
  entryType: "individual",
  code,
  name: { fi: code, en: null },
  minAge: null,
  maxAge: null,
  gender: "both",
  weightClasses,
  registeredCount: 0,
  maxEntries: null,
});
const categories = [category("p13", "P13", ["-34", "-38"]), category("p11", "P11", ["-30", "-34"])];

const choice = (categoryId: string) => ({
  categoryId,
  eligible: true,
  wouldWaitlist: false,
  warnings: [],
});

const veeti: RegistrationPerson = {
  personId: "veeti",
  firstName: "Veeti",
  lastName: "Laine",
  relationship: "guardian",
  birthYear: 2015,
  personVersion: null,
  clubs: [{ id: "club", name: "Tampereen Judo" }],
  defaultClubId: "club",
  categories: [choice("p13"), choice("p11")],
  proposedCategoryId: "p11",
  proposedWeightClass: "-34",
  contact: { email: null, phone: null },
  existingEntries: [],
};

const entry = (categoryId: string) => ({
  entryId: "entry",
  categoryId,
  weightClass: "-30",
  status: "registered" as const,
});

describe("AC-REG-008 — Proposal", () => {
  it("AC-REG-008: pre-selects the proposed category by its ID, not the first in the list", () => {
    const draft = initialDraft(veeti, categories);
    assert.equal(draft.categoryId, "p11");
    assert.equal(draft.weightClass, "-34");
    assert.equal(draft.clubId, "club");
  });

  it("pre-selects nothing without a proposal, or when it is already entered", () => {
    assert.equal(initialDraft({ ...veeti, proposedCategoryId: null }, categories).categoryId, "");
    const entered = { ...veeti, existingEntries: [entry("p11")] };
    assert.equal(initialDraft(entered, categories).categoryId, "");
    assert.deepEqual(
      openCategories(entered).map((c) => c.categoryId),
      ["p13"],
    );
  });

  it("takes the saved weight class only when the category has it", () => {
    assert.equal(weightFor({ ...veeti, proposedWeightClass: "-38" }, categories, "p11"), "");
    assert.equal(weightFor({ ...veeti, proposedWeightClass: "-38" }, categories, "p13"), "-38");
  });
});

describe("AC-REG-010 — Contact details", () => {
  it("AC-REG-010: leaves a missing email empty and asks for one", () => {
    const draft = initialDraft(veeti, categories);
    assert.equal(draft.email, "");
    assert.deepEqual(draftProblems(veeti, draft, categories, []), ["email"]);
    assert.deepEqual(
      draftProblems(veeti, { ...draft, email: "parent@example.com" }, categories, []),
      [],
    );
  });

  it("checks the shape of an address", () => {
    assert.equal(emailProblem("  "), "required");
    assert.equal(emailProblem("sanna.lehtinen"), "invalid");
    assert.equal(emailProblem("sanna.lehtinen@example.com"), null);
  });
});

describe("what is still needed", () => {
  const filled = { ...initialDraft(veeti, categories), email: "parent@example.com" };

  it("asks for a date of birth first when the caller may enter it", () => {
    const person = { ...veeti, personVersion: '"1"' };
    assert.deepEqual(draftProblems(person, filled, categories, []), ["dateOfBirth"]);
  });

  it("asks for a category and a weight class", () => {
    assert.deepEqual(draftProblems(veeti, { ...filled, categoryId: "" }, categories, []), [
      "category",
    ]);
    assert.deepEqual(draftProblems(veeti, { ...filled, weightClass: "" }, categories, []), [
      "weightClass",
    ]);
  });

  it("asks for required extra fields, but not for a checkbox to be ticked (Q118)", () => {
    const label = { fi: "Leiri", en: null };
    const fields = [
      { key: "camp", label, type: "select" as const, required: true },
      { key: "photo", label, type: "checkbox" as const, required: true },
      { key: "diet", label, type: "text" as const, required: false },
    ];
    assert.deepEqual(draftProblems(veeti, filled, categories, fields), ["extra:camp"]);
    assert.deepEqual(
      draftProblems(veeti, { ...filled, extras: { camp: "kyllä" } }, categories, fields),
      [],
    );
  });
});
