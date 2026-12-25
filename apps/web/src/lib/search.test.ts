import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_SEARCH, searchesCompetitors, searchText } from "./search.ts";

describe("AC-REC-011 — what Haku sends", () => {
  it("AC-REC-011: searches competitors from three letters, spaces and hyphens not counted", () => {
    assert.equal(searchesCompetitors("ai"), false);
    assert.equal(searchesCompetitors("a - i"), false);
    assert.equal(searchesCompetitors("Ai ko"), true);
  });

  it("AC-REC-011: cuts a long text between characters, never inside one", () => {
    const text = searchText(`${"a".repeat(MAX_SEARCH - 1)}🥋b`);
    assert.equal(text, `${"a".repeat(MAX_SEARCH - 1)}🥋`);
    assert.ok(text.isWellFormed());
  });

  it("AC-REC-011: trims the text and takes nothing else than text", () => {
    assert.equal(searchText("  koski ai "), "koski ai");
    assert.equal(searchText("a".repeat(MAX_SEARCH + 1)).length, MAX_SEARCH);
    assert.equal(searchText({ q: "koski" }), "");
    assert.equal(searchText(null), "");
  });
});
