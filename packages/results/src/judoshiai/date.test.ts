import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readDate } from "./date.ts";

describe("BR-RES-017: the date of info.json", () => {
  it("is read in JudoShiai's formats", () => {
    for (const text of [
      "2026-10-17",
      "17.10.2026",
      "17.10.26",
      "17/10/2026",
      "10/17/2026",
      "2026/10/17",
      "2026/17/10",
    ]) {
      assert.equal(readDate(text), "2026-10-17", text);
    }
    assert.equal(readDate("7.3.2026"), "2026-03-07");
    assert.equal(readDate("07/07/2026"), "2026-07-07");
  });

  it("is null when it can't be read in just one way", () => {
    for (const text of [
      "",
      "17.-18.10.2026",
      "17 October",
      "03/04/2026",
      "2026/03/04",
      "31.2.2026",
      "2026-13-01",
      "0.0.2026",
      "10-17-2026",
      "17.10-2026",
      "2026.10.17.",
      "17.10.202",
    ]) {
      assert.equal(readDate(text), null, text);
    }
  });
});
