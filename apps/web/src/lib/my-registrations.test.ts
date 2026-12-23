// My registrations' rules (features/registration.md §5). People from sample-data.md.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  byCompetition,
  changeState,
  draftOf,
  entryPatch,
  mayChange,
  movesToIneligible,
  noChangeReason,
  personForEntry,
  type Entry,
} from "./my-registrations.ts";
import type { ExtraField, RegistrationPerson } from "./registration.ts";

const competition = (id: string, changes: Partial<Entry["competition"]> = {}) => ({
  id,
  name: id,
  slug: id,
  city: "Tampere",
  startsOn: "2026-12-12",
  endsOn: "2026-12-12",
  status: "published" as const,
  changesAllowedUntil: "2026-12-05T21:59:00Z",
  ...changes,
});
const entry = (changes: Partial<Entry> = {}): Entry => ({
  id: "e1",
  version: '"1"',
  competitionId: "talvijudo",
  competition: competition("talvijudo"),
  categoryId: "p11",
  category: {
    id: "p11",
    code: "P11",
    entryType: "individual",
    name: { fi: "U11 pojat", en: null },
  },
  weightClass: "-30",
  status: "registered",
  clubId: "jukara",
  club: { id: "jukara", name: "Vantaan Jukara" },
  participants: [],
  queuePosition: null,
  registeredBy: { name: "Sanna Lehtinen", via: "guardian" },
  contact: { email: "sanna.lehtinen@example.com", phone: null },
  extraValues: [{ key: "camp", value: true }],
  warnings: [],
  canChangeCategory: true,
  canChangeContact: true,
  canWithdraw: true,
  ...changes,
});
const eetu: RegistrationPerson = {
  personId: "eetu",
  firstName: "Eetu",
  lastName: "Lehtinen",
  relationship: "guardian",
  birthYear: 2017,
  personVersion: null,
  clubs: [],
  defaultClubId: null,
  categories: [
    { categoryId: "p11", eligible: true, wouldWaitlist: true, warnings: [] },
    { categoryId: "m21", eligible: false, wouldWaitlist: false, warnings: [] },
  ],
  proposedCategoryId: "p11",
  proposedWeightClass: null,
  contact: { email: null, phone: null },
  existingEntries: [
    { entryId: "e1", categoryId: "p11", weightClass: "-30", status: "registered" },
    { entryId: "e2", categoryId: "p13", weightClass: "-34", status: "registered" },
  ],
};
const camp: ExtraField = {
  key: "camp",
  type: "checkbox",
  label: { fi: "Leiri", en: null },
  required: true,
};

describe("BR-REG-022 — The list", () => {
  it("groups the entries by competition in the order given", () => {
    const other = entry({ id: "e3", competitionId: "pohjoinen" });
    const groups = byCompetition([entry(), other, entry({ id: "e4" })]);
    assert.deepEqual(
      groups.map(({ entries }) => entries.map(({ id }) => id)),
      [["e1", "e4"], ["e3"]],
    );
  });

  it("BR-REG-017: says until when changes are open, that they are closed, or nothing", () => {
    const state = (changes: Partial<Entry>, of: Partial<Entry["competition"]> = {}) =>
      changeState({ competition: competition("talvijudo", of), entries: [entry(changes)] });
    assert.equal(state({}), "open");
    // No deadline set: no date to show (Q129).
    assert.equal(state({}, { changesAllowedUntil: null }), null);
    assert.equal(state({ canChangeCategory: false }), "closed");
    assert.equal(state({ canChangeCategory: false }, { status: "cancelled" }), "cancelled");
    assert.equal(state({ status: "withdrawn", canChangeCategory: false }), null);
  });

  it("offers the form only when it can change something the caller sees", () => {
    assert.ok(mayChange(entry()));
    assert.ok(mayChange(entry({ canChangeCategory: false })));
    const unseen = entry({ canChangeCategory: false });
    delete unseen.contact;
    assert.ok(!mayChange(unseen));
  });
});

describe("changing an entry", () => {
  const person = personForEntry(eetu, entry());
  const patch = (changes: object, of = entry()) =>
    entryPatch(of, person, { ...draftOf(of), ...changes }, [camp], false);

  it("keeps the entry's own category open, and not its waiting list", () => {
    assert.deepEqual(
      person.existingEntries.map(({ entryId }) => entryId),
      ["e2"],
    );
    assert.ok(person.categories.every(({ wouldWaitlist }) => !wouldWaitlist));
  });

  it("sends only what changed", () => {
    assert.equal(patch({}), null);
    assert.deepEqual(patch({ weightClass: "-34" }), { weightClass: "-34", acceptWarnings: false });
    assert.deepEqual(patch({ phone: "040 000 0001" }), {
      contactPhone: "040 000 0001",
      acceptWarnings: false,
    });
    assert.deepEqual(patch({ extras: {} }), {
      extraValues: [{ key: "camp", value: false }],
      acceptWarnings: false,
    });
  });

  it("answers a checkbox added after the entry was made, also when left unticked (Q118)", () => {
    const old = entry({
      extraValues: [],
      warnings: [{ code: "extra_missing", params: { field: "camp" } }],
    });
    assert.deepEqual(patch({}, old)?.extraValues, [{ key: "camp", value: false }]);
    // After the deadline only the contact details can be sent.
    assert.equal(patch({}, { ...old, canChangeCategory: false }), null);
  });

  it("AC-REG-007: asks to accept a new category that doesn't fit, not the current one", () => {
    const draft = draftOf(entry());
    assert.ok(movesToIneligible(entry(), person, { ...draft, categoryId: "m21" }));
    const already = entry({ categoryId: "m21" });
    assert.ok(!movesToIneligible(already, person, draftOf(already)));
  });
});

describe("noChangeReason", () => {
  const ended = (status: Entry["competition"]["status"]) => ({
    competition: competition("talvijudo", { status }),
  });

  it("goes by the entry's status, then the competition's", () => {
    assert.equal(noChangeReason(entry({ status: "withdrawn" })), "entryWithdrawn");
    assert.equal(noChangeReason(entry({ status: "removed" })), "entryRemoved");
    assert.equal(
      noChangeReason(entry({ status: "withdrawn", ...ended("cancelled") })),
      "entryWithdrawn",
    );
    assert.equal(noChangeReason(entry(ended("cancelled"))), "cancelled");
    assert.equal(noChangeReason(entry(ended("completed"))), "competitionEnded");
    assert.equal(noChangeReason(entry()), "changesClosed");
  });
});
