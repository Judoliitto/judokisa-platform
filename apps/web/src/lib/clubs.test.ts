import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countryName, readSearch } from "./clubs.ts";

describe("club list page", () => {
  it("reads the search from the address, trimmed and cut to the API's limit", () => {
    assert.equal(readSearch(new URLSearchParams("q=+Tampere+")), "Tampere");
    assert.equal(readSearch(new URLSearchParams("")), "");
    assert.equal(readSearch(new URLSearchParams(`q=${"x".repeat(150)}`)).length, 100);
  });

  it("names the country in the page's language", () => {
    assert.equal(countryName("FI", "fi"), "Suomi");
    assert.equal(countryName("FI", "en"), "Finland");
  });
});
