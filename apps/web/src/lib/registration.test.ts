// The registration form's rules (features/registration.md §5). People from sample-data.md.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  NO_CLUB,
  currentDraft,
  draftProblems,
  emailProblem,
  initialDraft,
  nothingLeft,
  onlySelf,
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

describe("AC-REG-005 — Club", () => {
  const clubs = [
    { id: "tampere", name: "Tampereen Judo" },
    { id: "jukara", name: "Vantaan Jukara" },
  ];

  it("AC-REG-005: asks which of several clubs, and takes no club only when chosen", () => {
    const person = { ...veeti, clubs, defaultClubId: null };
    const draft = { ...initialDraft(person, categories), email: "parent@example.com" };
    assert.deepEqual(draftProblems(person, draft, categories, []), ["club"]);
    assert.deepEqual(draftProblems(person, { ...draft, clubId: NO_CLUB }, categories, []), []);
  });

  it("asks nothing of a person without a club", () => {
    const person = { ...veeti, clubs: [], defaultClubId: null };
    assert.equal(initialDraft(person, categories).clubId, NO_CLUB);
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

  it("AC-REG-010: a Club Representative's own details are filled in and can be changed", () => {
    const contact = { email: "mikko.rantanen@example.com", phone: "040 000 0003" };
    const person = { ...veeti, relationship: "club_representative" as const, contact };
    const draft = initialDraft(person, categories);
    assert.deepEqual({ email: draft.email, phone: draft.phone }, contact);
    assert.deepEqual(draftProblems(person, draft, categories, []), []);
    const changed = { ...draft, email: "parent@example.com", phone: "" };
    assert.deepEqual(draftProblems(person, changed, categories, []), []);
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

  it("asks for another category when the chosen one has been entered meanwhile", () => {
    const entered = { ...veeti, existingEntries: [entry("p11")] };
    assert.deepEqual(draftProblems(entered, filled, categories, []), ["category"]);
  });

  it("asks for a number in an optional number field that has something else", () => {
    const fields = [
      {
        key: "height",
        label: { fi: "Pituus", en: null },
        type: "number" as const,
        required: false,
      },
    ];
    const problems = (height: string) =>
      draftProblems(veeti, { ...filled, extras: { height } }, categories, fields);
    assert.deepEqual(problems("pitkä"), ["extra:height"]);
    assert.deepEqual(problems("150,5"), []);
    assert.deepEqual(problems(""), []);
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

describe("A user who can register only themselves", () => {
  const self: RegistrationPerson = { ...veeti, relationship: "self" };

  it("is the one person when nobody else is there", () => {
    assert.equal(onlySelf([self]), self);
  });

  it("is not told apart when there are others, or when the one person is not the caller", () => {
    assert.equal(onlySelf([self, veeti]), null);
    assert.equal(onlySelf([veeti]), null);
    assert.equal(onlySelf([]), null);
  });
});

describe("BR-REG-010 — Nothing left to enter", () => {
  it("is so when every category has an entry", () => {
    assert.equal(nothingLeft({ ...veeti, existingEntries: [entry("p13")] }), false);
    assert.equal(nothingLeft({ ...veeti, existingEntries: [entry("p13"), entry("p11")] }), true);
  });

  it("is not so for a person with no categories at all", () => {
    assert.equal(nothingLeft({ ...veeti, categories: [], personVersion: '"1"' }), false);
  });
});

describe("BR-REG-005 — a club that no longer counts", () => {
  const jukara = { id: "jukara", name: "Vantaan Jukara" };
  const tampere = { id: "club", name: "Tampereen Judo" };
  const two: RegistrationPerson = { ...veeti, clubs: [tampere, jukara], defaultClubId: null };
  const club = (person: RegistrationPerson, clubId: string) =>
    currentDraft(person, categories, { clubId }).clubId;

  it("keeps a choice that still counts", () => {
    assert.equal(club(two, "jukara"), "jukara");
    assert.equal(club(two, NO_CLUB), NO_CLUB);
  });

  it("gives way to the only club left, and keeps the other changes", () => {
    const changes = { clubId: "jukara", phone: "040 000 0001" };
    const draft = currentDraft(veeti, categories, changes);
    assert.deepEqual([draft.clubId, draft.phone], ["club", "040 000 0001"]);
    // With one club there is no list, so "no club" could not be changed back either.
    assert.equal(club(veeti, NO_CLUB), "club");
  });

  it("asks again when several are left, and leaves none when all have ended", () => {
    assert.equal(club(two, "ended"), "");
    assert.equal(club({ ...veeti, clubs: [], defaultClubId: null }, "club"), NO_CLUB);
    const representative = { ...two, relationship: "club_representative" as const };
    assert.equal(club(representative, NO_CLUB), "");
  });
});
