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

  it("BR-CMP-018: lowercases the derived key", () => {
    assert.equal(keyFromLabel("Kilpailijan Seura", new Set()), "kilpailijan_seura");
  });

  it("BR-CMP-018: turns other characters into one `_`", () => {
    assert.equal(keyFromLabel("Café", new Set()), "caf");
    assert.equal(keyFromLabel("Müller – koko?", new Set()), "m_ller_koko");
    assert.equal(keyFromLabel("Paita 👕 koko", new Set()), "paita_koko");
    assert.equal(keyFromLabel("Éväät", new Set()), "vaat");
    assert.equal(keyFromLabel("👕", new Set()), "kentta");
    // Decomposed input, as some keyboards and pasted text give it.
    assert.equal(keyFromLabel("Päivä".normalize("NFD"), new Set()), "paiva");
  });

  it("BR-CMP-018: cuts the base so that the key and its suffix fit 50 characters", () => {
    const long = "a".repeat(80);
    assert.equal(keyFromLabel(long, new Set()), "a".repeat(50));
    assert.equal(keyFromLabel(long, new Set(["a".repeat(50)])), `${"a".repeat(48)}_2`);
    assert.equal(keyFromLabel("1".repeat(80), new Set()), `kentta_${"1".repeat(43)}`);

    const taken = new Set<string>();
    for (let n = 0; n < 1000; n += 1) {
      const key = keyFromLabel(long, taken);
      assert.ok(key.length <= 50);
      assert.match(key, /^[a-z][a-z0-9_]*$/);
      taken.add(key);
    }
    assert.equal(taken.size, 1000);
  });

  it("BR-CMP-018: leaves no double `_` where the base is cut", () => {
    const label = `${"a".repeat(47)} bbbb`;
    assert.equal(keyFromLabel(label, new Set([`${"a".repeat(47)}_bb`])), `${"a".repeat(47)}_2`);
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
