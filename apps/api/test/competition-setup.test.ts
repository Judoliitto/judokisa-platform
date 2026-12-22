import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  datesInOrder,
  setupChecklist,
  validCategories,
  validWeights,
} from "../src/competitions/setup.ts";
import { nextUpdatedAt, version } from "../src/competitions/version.ts";

const category = {
  code: "M",
  entryType: "individual",
  name: { fi: "Miehet" },
  minAge: 18,
  maxAge: null,
  gender: "men",
  maxEntries: null,
  weightClasses: ["-60", "-66", "+66"],
};
const setup = {
  startsOn: "2027-03-13",
  endsOn: "2027-03-13",
  opensAt: new Date("2026-12-31T22:00:00Z"),
  closesAt: new Date("2027-03-01T21:59:00Z"),
  changesAllowedUntil: new Date("2027-03-13T21:59:59.999Z"),
  venueName: "Tapiolan judosali",
  streetAddress: "Espoo",
  city: "Espoo",
  area: "south",
  tatamiCount: 4,
  categories: [category],
};

describe("BR-CMP-020 setup checklist", () => {
  it("only lists unmet requirements, including blanks and absent categories", () => {
    assert.deepEqual(setupChecklist(setup), []);
    assert.deepEqual(
      setupChecklist({
        ...setup,
        venueName: " ",
        streetAddress: null,
        city: null,
        area: null,
        opensAt: null,
        closesAt: null,
        changesAllowedUntil: null,
        tatamiCount: null,
        categories: [],
      }),
      [
        "venue_name",
        "street_address",
        "city",
        "area",
        "registration_opens_at",
        "registration_closes_at",
        "changes_allowed_until",
        "tatami_count",
        "categories",
      ],
    );
  });

  it("needs at least one tatami", () => {
    assert.deepEqual(setupChecklist({ ...setup, tatamiCount: 0 }), ["tatami_count"]);
    assert.deepEqual(setupChecklist({ ...setup, tatamiCount: 1 }), []);
  });

  it("BR-CMP-009: compares the last deadline to the Finnish calendar day", () => {
    assert.deepEqual(
      setupChecklist({
        ...setup,
        changesAllowedUntil: new Date("2027-03-13T22:00:00Z"),
      }),
      ["dates_in_order"],
    );
    assert.ok(datesInOrder({ ...setup, changesAllowedUntil: setup.closesAt }));
    assert.ok(!datesInOrder({ ...setup, opensAt: setup.closesAt }));
    assert.ok(!datesInOrder({ ...setup, changesAllowedUntil: setup.opensAt }));
    assert.ok(!datesInOrder({ ...setup, startsOn: "2027-03-14" }));
    assert.ok(!datesInOrder({ ...setup, closesAt: null, changesAllowedUntil: setup.opensAt }));
  });

  it("BR-CMP-016: validates codes per entry type, names, bounds and weight classes", () => {
    assert.deepEqual(setupChecklist({ ...setup, categories: [category, category] }), [
      "categories_valid",
    ]);
    assert.ok(validCategories([category, { ...category, entryType: "kata", weightClasses: [] }]));
    for (const change of [
      { name: null },
      { code: "" },
      { maxAge: 17 },
      { minAge: -1 },
      { minAge: null, maxAge: -1 },
      { maxEntries: 0 },
      { gender: "" },
      { weightClasses: [] },
    ]) {
      assert.ok(!validCategories([{ ...category, ...change }]));
    }
    assert.ok(validCategories([{ ...category, minAge: 18, maxAge: 18 }]));
    assert.ok(validWeights("individual", ["open"]));
    assert.ok(validWeights("individual", ["-60.5", "-66", "+66"]));
    assert.ok(validWeights("individual", ["-60"]));
    assert.ok(validWeights("team", []));
    assert.ok(!validWeights("kata", ["open"]));
    for (const labels of [
      ["+60"],
      ["open", "-60"],
      ["-60", "-60"],
      ["-66", "-60"],
      ["-60", "+66"],
      ["-60", "+60", "-66"],
      ["-60.55"],
    ]) {
      assert.ok(!validWeights("individual", labels));
    }
  });
});

it("BR-API-004: the next version advances even with a stopped or earlier clock", () => {
  const current = setup.closesAt;
  for (const now of [current, setup.opensAt, setup.changesAllowedUntil]) {
    const next = nextUpdatedAt(current, now);
    assert.ok(next > current);
    assert.notEqual(version(next), version(current));
  }
});
