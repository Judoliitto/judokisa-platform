// The list limits that keep one user action within a transaction's 3,000 rows (ADR-0003).
import assert from "node:assert/strict";
import { it } from "node:test";
import { parseExtraFields } from "../src/competitions/category-input.ts";
import { parsePatch } from "../src/competitions/patch-http.ts";
import { parseEntryPatch, parseNewEntries } from "../src/registration/create-entries-input.ts";

const list = <T>(length: number, item: (n: number) => T) =>
  Array.from({ length }, (_, n) => item(n));
const values = (length: number) =>
  list(length, (n) => ({ key: `field_${String(n)}`, value: true }));

it("BR-CMP-014: referee need takes at most 1,000 levels", () => {
  const need = (length: number) => ({
    refereeNeed: list(length, (n) => ({ minLicenseLevel: String(n), minCount: 1 })),
  });
  assert.equal(parsePatch(need(1000), "logistics").refereeNeed?.length, 1000);
  assert.throws(() => parsePatch(need(1001), "logistics"), { status: 422 });
});

it("BR-CMP-018: a competition has at most 20 extra fields", () => {
  const fields = (length: number) => ({
    items: list(length, (n) => ({
      key: `field_${String(n)}`,
      label: { fi: "Kysymys", en: null },
      type: "checkbox",
      required: false,
    })),
  });
  assert.equal(parseExtraFields(fields(20)).length, 20);
  assert.throws(() => parseExtraFields(fields(21)), { status: 422 });
});

it("BR-CMP-018: a new or changed entry takes at most 20 extra values", () => {
  const id = "0193a5c0-0000-7000-8000-000000000001";
  const parse = (length: number) =>
    parseNewEntries({
      entries: [
        {
          personId: id,
          categoryId: id,
          weightClass: "-60",
          clubId: null,
          contactEmail: "eetu.korhonen@example.com",
          extraValues: values(length),
        },
      ],
    })[0];
  const accepted = parse(20);
  assert.ok(accepted && "entry" in accepted);
  assert.equal(accepted.entry.extraValues.length, 20);
  assert.deepEqual(parse(21), {
    failure: {
      code: "validation_failed",
      errors: [{ pointer: "/entries/0/extraValues", code: "invalid_value" }],
    },
  });

  assert.equal(parseEntryPatch({ extraValues: values(20) }).extraValues?.length, 20);
  assert.throws(() => parseEntryPatch({ extraValues: values(21) }), { status: 422 });
});
