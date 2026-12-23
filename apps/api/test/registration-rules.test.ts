// The pure registration rules (features/registration.md BR-REG-006–008, 011, 012). The ACs named
// here are completed by getRegistrationOptions and createEntries.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { finnishToday } from "../src/principal.ts";
import { type ContactFacts, prefilledContact } from "../src/registration/contact.ts";
import {
  type CategoryFacts,
  categoryChoices,
  eligibility,
} from "../src/registration/eligibility.ts";
import { invalidExtraValues, missingExtraFields } from "../src/registration/extra-values.ts";

const category = (
  code: string,
  minAge: number | null,
  maxAge: number | null,
  gender: string,
): CategoryFacts => ({ id: code, code, minAge, maxAge, gender });

const M = category("M", 18, null, "men");
const M21 = category("M21", 18, 21, "men");
const P18 = category("P18", 15, 18, "men");
const P13 = category("P13", 11, 13, "men");
const P11 = category("P11", 9, 11, "men");
const N = category("N", 18, null, "women");
const N21 = category("N21", 15, 21, "women");
const T18 = category("T18", 15, 18, "women");
const T15 = category("T15", 13, 15, "women");
const OPEN = category("OPEN", null, null, "both");
const defaults = [M, M21, P18, P13, P11, N, N21, T18, T15];

describe("eligibility", () => {
  it("AC-REG-006: a missing date of birth is flagged and leaves eligibility unknown", () => {
    const onni = { dateOfBirth: null, gender: "man" };
    assert.deepEqual(eligibility(onni, P11, 2026), {
      eligible: null,
      warnings: [{ code: "date_of_birth_missing" }],
    });
    assert.deepEqual(eligibility(onni, T15, 2026), {
      eligible: false,
      warnings: [
        { code: "date_of_birth_missing" },
        { code: "gender_ineligible", params: { gender: "women" } },
      ],
    });
  });

  it("AC-REG-007: Kasper is too young for M21, without his age in the warning", () => {
    assert.deepEqual(eligibility({ dateOfBirth: "2009-03-09", gender: "man" }, M21, 2026), {
      eligible: false,
      warnings: [{ code: "age_ineligible", params: { minAge: 18, maxAge: 21, year: 2026 } }],
    });
  });

  it("BR-REG-007: the birth year decides at the minimum and maximum age", () => {
    const eligible = (dateOfBirth: string, facts: CategoryFacts) =>
      eligibility({ dateOfBirth, gender: "man" }, facts, 2026).eligible;
    // P11 is 9–11: born 2015–2017, on any day of the year.
    assert.equal(eligible("2018-01-01", P11), false);
    assert.equal(eligible("2017-12-31", P11), true);
    assert.equal(eligible("2015-01-01", P11), true);
    assert.equal(eligible("2014-12-31", P11), false);
    assert.equal(eligible("1950-01-01", M), true);
    assert.equal(eligible("2024-01-01", OPEN), true);
  });

  it("Q43: an unspecified gender is eligible only for both", () => {
    const person = { dateOfBirth: "2000-01-01", gender: "unspecified" };
    assert.equal(eligibility(person, OPEN, 2026).eligible, true);
    for (const facts of [M, N])
      assert.deepEqual(eligibility(person, facts, 2026), {
        eligible: false,
        warnings: [{ code: "gender_ineligible", params: { gender: facts.gender } }],
      });
  });
});

describe("categoryChoices", () => {
  const veeti = { dateOfBirth: "2015-06-07", gender: "man", defaultCategoryCode: null };
  const sofia = { dateOfBirth: "2011-10-11", gender: "woman", defaultCategoryCode: "T18" };

  it("AC-REG-008: proposes P11 for Veeti, with P13 eligible too", () => {
    const { choices, proposedCategoryId } = categoryChoices(veeti, [P11, P13, M], 2026);
    assert.equal(proposedCategoryId, "P11");
    assert.deepEqual(
      choices.map(({ categoryId, eligible }) => [categoryId, eligible]),
      [
        ["P11", true],
        ["P13", true],
        ["M", false],
      ],
    );
  });

  it("AC-REG-008: proposes the saved default when it is eligible", () => {
    const proposal = (defaultCategoryCode: string | null) =>
      categoryChoices({ ...sofia, defaultCategoryCode }, defaults, 2026).proposedCategoryId;
    assert.equal(proposal("T18"), "T18");
    assert.equal(proposal(null), "T15");
    assert.equal(proposal("N"), "T15");
  });

  it("BR-REG-008: lists eligible categories first, each group in category order", () => {
    assert.deepEqual(
      categoryChoices(sofia, defaults, 2026).choices.map(({ categoryId }) => categoryId),
      ["N21", "T18", "T15", "M", "M21", "P18", "P13", "P11", "N"],
    );
  });

  it("BR-REG-008: no age limit counts as the highest, and category order breaks a tie", () => {
    const adult = { dateOfBirth: "2006-01-01", gender: "man", defaultCategoryCode: null };
    const proposal = (categories: CategoryFacts[]) =>
      categoryChoices(adult, categories, 2026).proposedCategoryId;
    assert.equal(proposal([M, M21]), "M21");
    assert.equal(proposal([OPEN, M]), "OPEN");
  });

  it("BR-REG-008: proposes nothing when no category is known to be eligible", () => {
    const unknown = { dateOfBirth: null, gender: "man", defaultCategoryCode: "P11" };
    assert.equal(categoryChoices(unknown, defaults, 2026).proposedCategoryId, null);
    assert.equal(categoryChoices(veeti, [M, T15], 2026).proposedCategoryId, null);
  });
});

describe("prefilledContact", () => {
  const none = { email: null, phone: null };
  const aino = { email: "aino.koskinen@example.com", phone: null };
  const sanna = { email: "sanna.lehtinen@example.com", phone: "040 000 0001" };
  const mikko = { email: "mikko.rantanen@example.com", phone: null };
  const today = "2026-11-22";

  it("AC-REG-010: a minor's own email comes first", () => {
    const facts = {
      dateOfBirth: "2011-05-21",
      mayViewContact: true,
      own: aino,
      guardians: [],
      registrant: aino,
    };
    assert.deepEqual(prefilledContact(facts, today), aino);
    assert.deepEqual(prefilledContact({ ...facts, guardians: [sanna] }, today), aino);
  });

  it("BR-REG-011: then a guardian's email and phone together", () => {
    const facts: ContactFacts = {
      dateOfBirth: "2017-01-01",
      mayViewContact: true,
      own: { email: null, phone: "040 000 0002" },
      guardians: [sanna, aino],
      registrant: mikko,
    };
    assert.deepEqual(prefilledContact(facts, today), sanna);
  });

  it("BR-REG-011: nothing when the details may be seen but are missing, also at an unknown age", () => {
    const facts = {
      dateOfBirth: null,
      mayViewContact: true,
      own: none,
      guardians: [],
      registrant: mikko,
    };
    assert.deepEqual(prefilledContact(facts, today), none);
  });

  it("AC-REG-010: the registrant's own when the details are hidden, whether or not they exist", () => {
    for (const dateOfBirth of [null, "2017-01-01", "1990-01-01"]) {
      for (const own of [none, aino]) {
        for (const guardians of [[], [none], [sanna]]) {
          const facts = { dateOfBirth, mayViewContact: false, own, guardians, registrant: mikko };
          assert.deepEqual(prefilledContact(facts, today), mikko);
        }
      }
    }
  });

  it("BR-REG-011: the registrant's details from the 18th birthday, in Finnish time", () => {
    const aatu = {
      dateOfBirth: "2008-12-12",
      mayViewContact: true,
      own: none,
      guardians: [sanna],
      registrant: mikko,
    };
    assert.deepEqual(prefilledContact(aatu, "2026-12-11"), sanna);
    assert.deepEqual(prefilledContact(aatu, "2026-12-12"), mikko);
    // Midnight in Finland is 22:00 UTC the day before.
    const at = (instant: string) => prefilledContact(aatu, finnishToday(new Date(instant)));
    assert.deepEqual(at("2026-12-11T21:59:59.999Z"), sanna);
    assert.deepEqual(at("2026-12-11T22:00:00Z"), mikko);
  });
});

describe("extra values", () => {
  const field = (key: string, type: string, required = false) => ({
    key,
    label: { fi: key, en: null },
    type,
    required,
  });
  const camp = {
    ...field("training_camp", "select", true),
    options: [
      { fi: "kyllä", en: "yes" },
      { fi: "ei", en: "no" },
    ],
  };
  const fields = [
    camp,
    field("diet", "text", true),
    field("nights", "number"),
    field("bus", "checkbox"),
  ];

  it("AC-REG-011: a select value must be the Finnish label of an option", () => {
    const invalid = (value: string) => invalidExtraValues([camp], [{ key: camp.key, value }]);
    assert.deepEqual(invalid("maybe"), [0]);
    assert.deepEqual(invalid("yes"), [0]);
    assert.deepEqual(invalid("kyllä"), []);
  });

  it("BR-REG-012: values must match the field's type", () => {
    const values = (diet: string | number, nights: string | number, bus: string | boolean) =>
      invalidExtraValues(fields, [
        { key: "diet", value: diet },
        { key: "nights", value: nights },
        { key: "bus", value: bus },
      ]);
    assert.deepEqual(values("vegaani", 2, false), []);
    assert.deepEqual(values(1, "2", "true"), [0, 1, 2]);
  });

  it("BR-REG-012: unknown and repeated keys are invalid", () => {
    const values = [
      { key: "nights", value: 1 },
      { key: "other", value: 1 },
      { key: "nights", value: 2 },
    ];
    assert.deepEqual(invalidExtraValues(fields, values), [1, 2]);
  });

  it("AC-REG-011: names the required fields without a value", () => {
    assert.deepEqual(missingExtraFields(fields, []), ["training_camp", "diet"]);
    assert.deepEqual(
      missingExtraFields(fields, [
        { key: "training_camp", value: "ei" },
        { key: "diet", value: "  " },
      ]),
      ["diet"],
    );
  });

  it("Q118: an unticked required checkbox has a value", () => {
    const required = [field("bus", "checkbox", true)];
    assert.deepEqual(missingExtraFields(required, [{ key: "bus", value: false }]), []);
    assert.deepEqual(missingExtraFields(required, []), ["bus"]);
  });
});
