import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PAGE_CACHE } from "./cache.ts";
import { changedCookie, isChange } from "./changed.ts";

const change = (method: string, path: string, status = 200) =>
  isChange(
    new Request(`https://example.test/api/v1${path}`, { method }),
    new Response(null, { status }),
  );

describe("The mark of the user's own change (api/conventions.md §10)", () => {
  it("a successful write is a change", () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      assert.equal(change(method, "/competitions/x/entries"), true, method);
    }
    assert.equal(change("DELETE", "/categories/x", 204), true);
  });

  it("a failed write is none", () => {
    for (const status of [400, 401, 403, 404, 409, 412, 422, 429, 500, 503]) {
      assert.equal(change("PATCH", "/entries/x", status), false, String(status));
    }
  });

  it("a read is none, also one that is a POST, and neither is the session's own request", () => {
    assert.equal(change("GET", "/competitions"), false);
    for (const path of [
      "/competitions/search",
      "/competitors/search",
      "/users/search",
      "/competitions/x/staff-candidates/search",
      "/claim-invitations/preview",
      "/competitions/x/entries?dryRun=true",
      "/auth/refresh",
      "/auth/local",
      "/auth/sign-out",
    ]) {
      assert.equal(change("POST", path), false, path);
    }
  });

  it("BR-REG-021: the cookie outlives every copy of a public page, a stale one too", () => {
    const seconds = (value: string, directive: string) =>
      Number(new RegExp(`(?:^|, )${directive}=(\\d+)`).exec(value)?.[1] ?? 0);
    const lifetime = Number(/Max-Age=(\d+)/.exec(changedCookie(1, "https:"))?.[1]);
    for (const time of Object.values(PAGE_CACHE)) {
      const served = seconds(time, "max-age") + seconds(time, "stale-while-revalidate");
      assert.ok(lifetime >= served, `${time} may be served for ${String(served)} s`);
    }
  });

  it("the cookie holds only a time, for six minutes, and is Secure on https", () => {
    assert.equal(
      changedCookie(1_800_000_000_000, "https:"),
      "judokisa-changed=1800000000000; Path=/; Max-Age=360; SameSite=Lax; Secure",
    );
    assert.doesNotMatch(changedCookie(1, "http:"), /Secure/);
  });
});
