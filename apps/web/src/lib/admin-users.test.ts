import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isSearchable, NO_CRITERIA, searchBody } from "./admin-users.ts";

describe("AC-ADM-002 — The register is not listed by default", () => {
  it("AC-ADM-002: asks for two characters, a role, or a status that shuts out", () => {
    for (const criteria of [
      {},
      { q: " a " },
      { account: "none" as const },
      { account: "any" as const },
      { account: "active" as const },
    ]) {
      assert.equal(isSearchable({ ...NO_CRITERIA, ...criteria }), false, JSON.stringify(criteria));
    }
    for (const criteria of [
      { q: "le" },
      { role: "competition_organizer" as const },
      { account: "deactivated" as const },
      { account: "blacklisted" as const },
    ]) {
      assert.equal(isSearchable({ ...NO_CRITERIA, ...criteria }), true, JSON.stringify(criteria));
    }
  });
});

describe("searchBody", () => {
  it("leaves out what isn't chosen", () => {
    assert.deepEqual(searchBody({ ...NO_CRITERIA, q: " lehtinen " }), { q: "lehtinen" });
    assert.deepEqual(searchBody({ ...NO_CRITERIA, role: "competition_organizer" }), {
      role: "competition_organizer",
    });
  });

  it("sends the one account filter as a status or as having a login", () => {
    const body = (account: "any" | "none" | "blacklisted") =>
      searchBody({ ...NO_CRITERIA, account }, "next");
    assert.deepEqual(body("any"), { hasLogin: true, cursor: "next" });
    assert.deepEqual(body("none"), { hasLogin: false, cursor: "next" });
    assert.deepEqual(body("blacklisted"), { accountStatus: "blacklisted", cursor: "next" });
  });
});
