import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { readOrigin, saveOrigin } from "./came-from.ts";

const kept = new Map<string, string>();
const sessionStorage = {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => void kept.set(key, value),
};
Object.assign(globalThis, { window: { sessionStorage } });

describe("BR-UI-014: the list a page was opened from", () => {
  afterEach(() => {
    kept.clear();
  });

  it("BR-UI-014: it is kept for that history entry only", () => {
    const origin = { href: "/kilpailut/a/tulokset?sarja=T18", name: "Tulokset", viewKey: "k1" };
    saveOrigin("k2", origin);
    assert.deepEqual(readOrigin("k2"), origin);
    assert.equal(readOrigin("k3"), null);
  });

  it("BR-UI-014: only an address of this site is followed", () => {
    for (const href of ["https://example.org/", "//example.org", "/\\example.org", "haku", ""]) {
      saveOrigin("k", { href, name: "x", viewKey: "k" });
      assert.equal(readOrigin("k"), null, href);
    }
    kept.set("judokisa.from:k", "not JSON");
    assert.equal(readOrigin("k"), null);
  });
});
