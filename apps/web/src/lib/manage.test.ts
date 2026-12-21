import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { manageCompetitionPath, managedCard, saveResult, type ManagedSummary } from "./manage.ts";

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
