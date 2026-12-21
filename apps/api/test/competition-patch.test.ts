import assert from "node:assert/strict";
import { it } from "node:test";
import { parsePatch } from "../src/competitions/patch-http.ts";

it("BR-CMP-014: top-level and nested objects accept only declared fields", () => {
  for (const body of [
    null,
    [],
    {},
    { openCall: "true" },
    { area: "Espoo" },
    { name: " " },
    { name: "\u0000" },
    { name: "ö".repeat(201) },
    { level: "Muu", venueName: "Tapiolan judosali" },
    { startsOn: "2027-02-29" },
    { maxEntries: 0 },
    { entryFee: { fi: "35 €" } },
    { entryFee: { en: null, fi: 35 } },
    { previousEditionId: "espoon-kevatjudo-2027" },
    { waitlistPromotion: null },
    { refereeReplyDays: 0 },
    { slug: "KV" },
    { slug: "kv" },
  ]) {
    assert.throws(() => parsePatch(body, "settings"), { status: 422 });
  }
  const need = { minLicenseLevel: "A", minCount: 2 };
  for (const body of [
    { refereeNeed: [need, need] },
    { refereeNeed: [{ ...need, minCount: 0 }] },
    { refereeNeed: null },
    { tatamiCount: 21 },
    { matchDurationMinutes: 0 },
    { refereeTarget: -1 },
    { city: "ö".repeat(101) },
    { level: "Muu" },
  ]) {
    assert.throws(() => parsePatch(body, "logistics"), { status: 422 });
  }
  const logistics = {
    refereeNeed: [],
    tatamiCount: 20,
    refereeTarget: 0,
    matchDurationMinutes: 10,
  };
  assert.deepEqual(parsePatch(logistics, "logistics"), logistics);
});

it("BR-CMP-009: accepts UTC instants and rejects local, invalid and normalized dates", () => {
  for (const value of [
    "2027-02-29T12:00:00Z",
    "2027-03-01T24:00:00Z",
    "2027-03-01T12:00:00",
    "2027-03-01T12:00:00+02:00",
    "2027-03-01",
    "2027-03-01T12:00:00.0001Z",
  ]) {
    assert.throws(() => parsePatch({ registrationOpensAt: value }, "settings"), { status: 422 });
  }
  assert.deepEqual(parsePatch({ registrationOpensAt: "2027-03-01T12:00:00Z" }, "settings"), {
    registrationOpensAt: "2027-03-01T12:00:00.000Z",
  });
});
