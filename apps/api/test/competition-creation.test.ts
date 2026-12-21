import assert from "node:assert/strict";
import { it } from "node:test";
import { availableSlug, slugBase } from "../src/competitions/slug.ts";

it("BR-CMP-015: slug uses Finnish spelling, single hyphens and room for a suffix", () => {
  assert.equal(slugBase("  Espoon Kevätjudo 2027! "), "espoon-kevatjudo-2027");
  assert.equal(slugBase("ÄÖÅ---äöå"), "aoa-aoa");
  assert.equal(slugBase("---"), "kilpailu");
  const long = "a".repeat(197) + "-bc";
  assert.equal(availableSlug(long, new Set()), long);
  assert.equal(availableSlug(long, new Set([long])), "a".repeat(197) + "-2");
  const id = "0193a5c0-0000-7000-8000-000000000205";
  assert.equal(availableSlug(id, new Set()), id + "-2");
});
