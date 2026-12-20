import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { languageSwitchHref } from "./locale.ts";

describe("language switch", () => {
  it("keeps the page and its query string", () => {
    const search = "?level=SM";
    assert.equal(languageSwitchHref({ pathname: "/", search }, "en"), "/en?level=SM");
    assert.equal(languageSwitchHref({ pathname: "/en", search }, "fi"), "/?level=SM");
    assert.equal(languageSwitchHref({ pathname: "/en/x", search: "" }, "fi"), "/x");
  });
});
