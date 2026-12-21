import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  definitionsOf,
  draftFields,
  fieldProblems,
  keyFromLabel,
  newDraftField,
  type DraftField,
  type ExtraFieldDefinition,
} from "./extra-fields.ts";

const saved: ExtraFieldDefinition[] = [
  {
    key: "valmentaja_tatamilla",
    label: { fi: "Valmentaja tatamilla", en: "Coach on the mat" },
    type: "text",
    required: true,
    hasValues: true,
  },
  {
    key: "lounas",
    label: { fi: "Ruokailu", en: null },
    type: "select",
    options: [
      { fi: "Ei lounasta", en: "No lunch" },
      { fi: "Lounas 12 €", en: null },
    ],
    required: false,
    hasValues: false,
  },
];

/** An element of a list the test built itself: present, or the test is wrong. */
function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  assert.ok(item !== undefined);
  return item;
}

describe("extra fields", () => {
  it("starts the editor with the saved list, keeping keys and options", () => {
    const fields = draftFields(saved);
    assert.equal(at(fields, 0).key, "valmentaja_tatamilla");
    assert.equal(at(fields, 0).hasValues, true);
    assert.equal(at(fields, 1).en, "");
    assert.deepEqual(
      at(fields, 1).options.map((option) => option.fi),
      ["Ei lounasta", "Lounas 12 €"],
    );
  });

  it("sends the list back without the read-only flag and with English as null when empty", () => {
    const body = definitionsOf(draftFields(saved));
    assert.deepEqual(body[0], {
      key: "valmentaja_tatamilla",
      label: { fi: "Valmentaja tatamilla", en: "Coach on the mat" },
      type: "text",
      required: true,
    });
    assert.deepEqual(body[1], {
      key: "lounas",
      label: { fi: "Ruokailu", en: null },
      type: "select",
      options: [
        { fi: "Ei lounasta", en: "No lunch" },
        { fi: "Lounas 12 €", en: null },
      ],
      required: false,
    });
  });

  it("sends no options for a field that is not a select", () => {
    const field: DraftField = {
      ...newDraftField(),
      fi: "Leiri",
      type: "checkbox",
      options: [{ uid: "x", fi: "Ignored", en: "" }],
    };
    const [body] = definitionsOf([field]);
    assert.ok(body);
    assert.equal("options" in body, false);
  });

  it("derives a unique key from the Finnish question", () => {
    const taken = new Set(["ruokailu"]);
    assert.equal(keyFromLabel("Ruokailu", taken), "ruokailu_2");
    assert.equal(keyFromLabel("Päivä ja ilta", new Set()), "paiva_ja_ilta");
    assert.equal(keyFromLabel("  ", new Set()), "kentta");
    assert.equal(keyFromLabel("3 tatamia", new Set()), "kentta_3_tatamia");
  });

  it("keeps a derived key within the API's length", () => {
    const key = keyFromLabel("a".repeat(80), new Set());
    assert.ok(key.length <= 50);
    assert.match(key, /^[a-z][a-z0-9_]*$/);
  });

  it("asks for a question, options and distinct Finnish option texts only where they apply", () => {
    const empty = newDraftField();
    assert.deepEqual(fieldProblems(empty), [{ code: "questionRequired" }]);

    const select: DraftField = {
      ...newDraftField(),
      fi: "Lounas",
      type: "select",
      options: [
        { uid: "a", fi: "Kyllä", en: "" },
        { uid: "b", fi: " Kyllä ", en: "Yes" },
        { uid: "c", fi: "", en: "" },
      ],
    };
    assert.deepEqual(fieldProblems(select), [
      { code: "optionRequired", optionUid: "c" },
      { code: "optionsDuplicate" },
    ]);

    const noOptions: DraftField = { ...select, options: [] };
    assert.deepEqual(fieldProblems(noOptions), [{ code: "optionsRequired" }]);
    assert.deepEqual(fieldProblems({ ...select, options: [{ uid: "a", fi: "Ok", en: "" }] }), []);
  });
});
