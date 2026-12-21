import assert from "node:assert/strict";
import { it } from "node:test";
import { isoFromFinnishDate } from "./finnish-date.ts";

it("reads a Finnish d.m.yyyy date", () => {
  assert.equal(isoFromFinnishDate("14.3.2017"), "2017-03-14");
  assert.equal(isoFromFinnishDate(" 02.08.2012 "), "2012-08-02");
  assert.equal(isoFromFinnishDate("29.2.2012"), "2012-02-29");
  for (const invalid of ["29.2.2015", "2017-03-14", "32.1.2000", "14/3/2017", "14.3.85", ""]) {
    assert.equal(isoFromFinnishDate(invalid), null);
  }
});
