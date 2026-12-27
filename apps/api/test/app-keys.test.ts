// The pure rules of app keys (features/open-api.md BR-API-019, BR-API-021). Keys are made at run time.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { runAppKeyCli } from "../src/app-keys/cli.ts";
import { appKeyHash, looksLikeAppKey, newAppKey } from "../src/app-keys/key.ts";
import {
  expiryAfter,
  isAllowedLastDay,
  isCalendarDate,
  keyState,
  lastDayOf,
} from "../src/app-keys/validity.ts";

describe("BR-API-019: the key", () => {
  it("has the prefix, and 26 characters that are easy to tell apart", () => {
    const keys = Array.from({ length: 200 }, newAppKey);
    for (const key of keys) assert.match(key, /^judokisa_[A-HJ-NP-Z2-9]{26}$/);
    assert.equal(new Set(keys).size, keys.length);
    // 5 bits for each character only if all 32 are used.
    assert.equal(
      new Set(keys.flatMap((key) => key.slice("judokisa_".length).match(/./g))).size,
      32,
    );
  });

  it("is recognised only whole, and hashed to 64 hex digits", () => {
    const key = newAppKey();
    assert.ok(looksLikeAppKey(key));
    for (const other of ["", key.slice(1), `${key}A`, key.toLowerCase(), `${key}, ${key}`]) {
      assert.ok(!looksLikeAppKey(other));
    }
    assert.match(appKeyHash(key), /^[0-9a-f]{64}$/);
  });
});

describe("BR-API-021: how long a key works", () => {
  it("ends at Finnish midnight after the last day, in winter, summer and when the clocks change", () => {
    const ends = {
      "2027-01-31": "2027-01-31T22:00:00.000Z",
      "2027-06-30": "2027-06-30T21:00:00.000Z",
      // Summer time begins on 28.3.2027 and ends on 31.10.2027, both after midnight.
      "2027-03-27": "2027-03-27T22:00:00.000Z",
      "2027-03-28": "2027-03-28T21:00:00.000Z",
      "2027-10-30": "2027-10-30T21:00:00.000Z",
      "2027-10-31": "2027-10-31T22:00:00.000Z",
    };
    for (const [lastDay, end] of Object.entries(ends)) {
      assert.equal(expiryAfter(lastDay).toISOString(), end);
      assert.equal(lastDayOf(expiryAfter(lastDay)), lastDay);
    }
  });

  it("allows a last day from today to 90 days later, counted in Finland", () => {
    // Already 1.1.2027 in Finland.
    const now = new Date("2026-12-31T22:30:00Z");
    assert.ok(!isAllowedLastDay("2026-12-31", now));
    assert.ok(isAllowedLastDay("2027-01-01", now));
    assert.ok(isAllowedLastDay("2027-04-01", now));
    assert.ok(!isAllowedLastDay("2027-04-02", now));
  });

  it("takes only real dates", () => {
    assert.ok(isCalendarDate("2028-02-29"));
    for (const text of ["2027-02-29", "2027-13-01", "31.1.2027", "2027-1-31", ""]) {
      assert.ok(!isCalendarDate(text));
    }
  });

  it("is valid only before its end, not revoked, and with an active app", () => {
    const now = new Date("2027-01-15T10:00:00Z");
    const key = { expiresAt: expiryAfter("2027-01-31"), revokedAt: null, appStatus: "active" };
    assert.equal(keyState(key, now), "valid");
    assert.equal(keyState(key, key.expiresAt), "expired");
    assert.equal(keyState({ ...key, revokedAt: now }, now), "revoked");
    assert.equal(keyState({ ...key, appStatus: "suspended" }, now), "app_suspended");
  });
});

describe("BR-API-023: the command", () => {
  const run = async (args: string[], env = {}) => {
    const lines: string[] = [];
    const code = await runAppKeyCli({ args, env, print: (line) => lines.push(line) });
    return { code, text: lines.join("\n") };
  };

  it("is refused in CI", async () => {
    const { code, text } = await run(["make", "tester-1", "2027-01-31"], { CI: "true" });
    assert.equal(code, 2);
    assert.match(text, /isn't run in CI/);
  });

  it("shows how to use it, and never repeats what was given", async () => {
    const key = newAppKey();
    for (const args of [[], ["make"], ["make", "tester-1"], ["list", key], ["revoke"], [key]]) {
      const { code, text } = await run(args);
      assert.equal(code, 2);
      assert.match(text, /Usage/);
      assert.ok(!text.includes(key));
    }
  });
});
