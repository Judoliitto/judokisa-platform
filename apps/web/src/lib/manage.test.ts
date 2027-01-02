import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  addDays,
  createErrors,
  dayText,
  createIssues,
  manageCompetitionPath,
  managedCard,
  mayCreate,
  saveResult,
  slugPreview,
  statusActions,
  type ManagedSummary,
} from "./manage.ts";

const texts = {
  month: (n: number) => `m${String(n)}`,
  level: (code: string) => code,
  status: (status: string) => status,
  role: (role: string) => role,
  missing: (count: number) => `${String(count)} missing`,
};

const draft: ManagedSummary = {
  id: "0193a5c0-0000-7000-8000-000000000001",
  slug: "espoon-kevatjudo-2027",
  name: "Espoon Kevätjudo 2027",
  status: "draft",
  level: "Muu",
  area: null,
  city: "Espoo",
  startsOn: "2027-03-13",
  endsOn: "2027-03-13",
  registrationState: "not_open_yet",
  registrationOpensAt: null,
  registrationClosesAt: null,
};

describe("manage", () => {
  it("AC-CMP-005: Administrators, Commission members and Competition Organizers can create, Competition Managers can't", () => {
    assert.equal(mayCreate(["administrator"]), true);
    assert.equal(mayCreate(["commission"]), true);
    assert.equal(mayCreate(["competition_organizer"]), true);
    assert.equal(
      mayCreate(["maintainer", "competition_manager", "competition_responsible"]),
      false,
    );
    assert.equal(mayCreate([]), false);
  });

  it("previews the address a name gets", () => {
    assert.equal(slugPreview(" Äänekosken Yö-judo 2027! "), "aanekosken-yo-judo-2027");
    // `kv` is reserved (BR-CMP-015): no address is promised.
    assert.equal(slugPreview(" KV "), "");
    assert.equal(slugPreview("KV 2027"), "kv-2027");
  });

  it("checks the create form and places the API's errors", () => {
    const parse = (text: string) => (text.startsWith("2") ? text : null);
    assert.deepEqual(createErrors({ name: " ", level: "", starts: "", ends: "x" }, parse), {
      name: "required",
      level: "required",
      startsOn: "required",
      endsOn: "invalid_date",
    });
    assert.deepEqual(
      createErrors({ name: "a", level: "SC", starts: "2027-10-03", ends: "2027-10-02" }, parse),
      { endsOn: "date_order" },
    );
    assert.deepEqual(
      createIssues([
        { pointer: "/startsOn", code: "date_order" },
        { pointer: "/endsOn", code: "date_order" },
        { pointer: "/name", code: "something_new" },
      ]),
      { endsOn: "date_order", name: "invalid_value" },
    );
  });

  it("builds the tab addresses in both languages", () => {
    assert.equal(manageCompetitionPath("a", "fi"), "/hallinta/kilpailut/a");
    assert.equal(manageCompetitionPath("a", "en", "staff"), "/en/hallinta/kilpailut/a/henkilosto");
  });

  it("shows the role and the missing items on a card", () => {
    const card = managedCard(
      draft,
      "fi",
      texts,
      { roles: ["competition_manager"], missing: 3 },
      false,
    );
    assert.equal(card.details, "la 13.3.2027 · Espoo · Muu · competition_manager");
    assert.equal(card.warning, "3 missing");
    assert.equal(managedCard(draft, "fi", texts, { missing: 0 }, false).warning, undefined);
  });

  it("AC-API-002: a 412 answer is a conflict, not a save", () => {
    assert.deepEqual(saveResult({ ok: false, status: 412 }, { code: "version_mismatch" }), {
      outcome: "conflict",
    });
    assert.deepEqual(saveResult({ ok: true, status: 200 }), { outcome: "saved" });
    assert.deepEqual(saveResult({ ok: false, status: 404 }), { outcome: "denied" });
  });
});

describe("the status panel's actions (BR-CMP-020 to BR-CMP-022)", () => {
  const draft = { status: "draft", endsOn: "2027-03-13", setupChecklist: ["area"] } as const;

  it("a draft is published only when nothing is missing", () => {
    assert.equal(statusActions(draft, "2026-11-22").canPublish, false);
    assert.equal(statusActions({ ...draft, setupChecklist: [] }, "2026-11-22").canPublish, true);
    assert.equal(statusActions(draft, "2026-11-22").complete, false);
  });

  it("a published competition is completed from its last day", () => {
    const published = { ...draft, status: "published", setupChecklist: [] } as const;
    assert.equal(statusActions(published, "2027-03-12").complete, false);
    assert.equal(statusActions(published, "2027-03-12").completeFrom, "2027-03-13");
    assert.equal(statusActions(published, "2027-03-13").complete, true);
    assert.equal(statusActions(published, "2027-03-13").autoCompletes, "2027-03-20");
    assert.equal(statusActions({ ...published, status: "cancelled" }, "2027-03-13").cancel, false);
  });

  it("dates are plain calendar days", () => {
    assert.equal(addDays("2026-12-28", 7), "2027-01-04");
    assert.equal(dayText("2026-11-02"), "2.11.2026");
  });
});
