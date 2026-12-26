import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { decodeEntryId, encodeEntryId } from "./entry-code.ts";

const id = "0193a5c0-0000-7000-8000-000000004901";

describe("entry ID code", () => {
  it("writes the 128 bits as 26 symbols, zeros on the left", () => {
    assert.equal(encodeEntryId("00000000-0000-0000-0000-000000000000"), "0".repeat(26));
    assert.equal(encodeEntryId("00000000-0000-0000-0000-00000000001f"), `${"0".repeat(25)}Z`);
    assert.equal(encodeEntryId("ffffffff-ffff-ffff-ffff-ffffffffffff"), `7${"Z".repeat(25)}`);
    assert.equal(encodeEntryId(id), "01JEJW0000E008000000000J81");
    // The test vector of results-judoshiai-files.md BR-RES-036.
    assert.equal(
      encodeEntryId("0193a5c0-0000-7000-8000-000000004711"),
      "01JEJW0000E008000000000HRH",
    );
  });

  it("reads back the code in either case, and a plain UUID", () => {
    for (const value of [encodeEntryId(id), encodeEntryId(id).toLowerCase(), id.toUpperCase()]) {
      assert.equal(decodeEntryId(value), id);
    }
    const all = "ffffffff-ffff-ffff-ffff-ffffffffffff";
    assert.equal(decodeEntryId(encodeEntryId(all)), all);
  });

  it("reads nothing else: no cut value, other letters or too large a number", () => {
    const code = encodeEntryId(id);
    for (const value of [
      "",
      "12345",
      code.slice(0, 25),
      `${code}0`,
      id.slice(0, 30),
      `${code.slice(0, 25)}I`,
      `${code.slice(0, 25)}U`,
      `8${"0".repeat(25)}`,
    ]) {
      assert.equal(decodeEntryId(value), null, value);
    }
    assert.throws(() => encodeEntryId("12345"), TypeError);
  });
});
