import assert from "node:assert/strict";
import { describe, it } from "node:test";
import en from "../i18n/messages/en.json" with { type: "json" };
import fi from "../i18n/messages/fi.json" with { type: "json" };
import { gradeParts, myPeoplePath, personPath, revokeOutcome, stepDownText } from "./my-people.ts";

describe("My people", () => {
  it("has its addresses in both languages", () => {
    assert.equal(myPeoplePath("fi"), "/omat/henkilot");
    assert.equal(personPath("abc", "en"), "/en/omat/henkilot/abc");
  });

  it("reads a judo grade", () => {
    assert.deepEqual(gradeParts("kyu6"), { kind: "kyu", number: 6 });
    assert.deepEqual(gradeParts("dan10"), { kind: "dan", number: 10 });
    assert.equal(gradeParts(null), null);
  });

  it("BR-ID-039, BR-ID-040: tells the answers of revokeDelegation apart", () => {
    assert.deepEqual([200, 412, 409, 404, 403, 500].map(revokeOutcome), [
      "done",
      "changed",
      "ended",
      "ended",
      "refused",
      "failed",
    ]);
  });
});

const PARTS = ["button", "title", "text", "confirm", "failed", "done"] as const;
const NOT_GUARDIANS = ["coach", "trusted_helper"] as const;

const message = (catalogue: unknown, key: string) =>
  key
    .split(".")
    .reduce<unknown>(
      (node, part) => (node as Record<string, unknown> | undefined)?.[part],
      (catalogue as { myPeople: unknown }).myPeople,
    );

describe("BR-ID-039: the texts for stepping down", () => {
  for (const [language, catalogue, guardian] of [
    ["fi", fi, /huolta/i],
    ["en", en, /guardian/i],
  ] as const) {
    it(`${language}: every relationship has its own, and only a guardian's say guardian`, () => {
      for (const part of PARTS) {
        assert.equal(typeof message(catalogue, stepDownText("guardian", part)), "string", part);
        for (const relationship of NOT_GUARDIANS) {
          const text = message(catalogue, stepDownText(relationship, part));
          assert.equal(typeof text, "string", `${relationship} ${part}`);
          assert.doesNotMatch(String(text), guardian, `${relationship} ${part}`);
        }
      }
      assert.match(String(message(catalogue, stepDownText("guardian", "button"))), guardian);
    });
  }
});
