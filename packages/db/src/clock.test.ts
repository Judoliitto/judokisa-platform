import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { clockFromEnv, shiftedClock, systemClock, testClock } from "./clock.ts";
import { environmentFrom } from "./environment.ts";

describe("clock", () => {
  it("test clock stands still until set or advanced", () => {
    const clock = testClock(new Date("2026-11-22T10:00:00Z"));
    assert.equal(clock.now().toISOString(), "2026-11-22T10:00:00.000Z");
    clock.advance(60_000);
    assert.equal(clock.now().toISOString(), "2026-11-22T10:01:00.000Z");
    clock.set(new Date("2027-03-01T21:59:00Z"));
    assert.equal(clock.now().toISOString(), "2027-03-01T21:59:00.000Z");
  });

  it("shifted clock starts at the given time and keeps running", () => {
    const base = testClock(new Date("2026-12-19T12:00:00Z"));
    const clock = shiftedClock(new Date("2027-03-01T23:59:00+02:00"), base);
    assert.equal(clock.now().toISOString(), "2027-03-01T21:59:00.000Z");
    base.advance(120_000);
    assert.equal(clock.now().toISOString(), "2027-03-01T22:01:00.000Z");
  });

  it("is the system clock unless JUDOKISA_CLOCK is set", () => {
    assert.equal(clockFromEnv({ JUDOKISA_ENV: "production" }), systemClock);
  });

  it("can be set locally and in preview", () => {
    const base = testClock(new Date("2026-12-19T12:00:00Z"));
    for (const JUDOKISA_ENV of ["local", "preview"]) {
      const clock = clockFromEnv(
        { JUDOKISA_ENV, JUDOKISA_CLOCK: "2027-03-01T23:59:00+02:00" },
        base,
      );
      assert.equal(clock.now().toISOString(), "2027-03-01T21:59:00.000Z");
    }
  });

  it("can't be set in staging, production or without JUDOKISA_ENV (BR-DEV-005)", () => {
    for (const JUDOKISA_ENV of ["staging", "production", undefined]) {
      assert.throws(
        () => clockFromEnv({ JUDOKISA_ENV, JUDOKISA_CLOCK: "2027-03-01T23:59:00+02:00" }),
        /BR-DEV-005/,
      );
    }
  });

  it("needs a time with a UTC offset, so the laptop's time zone can't change it", () => {
    assert.throws(
      () => clockFromEnv({ JUDOKISA_ENV: "local", JUDOKISA_CLOCK: "2027-03-01T23:59:00" }),
      /UTC offset/,
    );
  });

  it("refuses an unknown JUDOKISA_ENV", () => {
    assert.throws(() => environmentFrom({ JUDOKISA_ENV: "dev" }), /JUDOKISA_ENV/);
  });
});
