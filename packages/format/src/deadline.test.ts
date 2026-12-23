import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deadlineEnd, deadlinePassed } from "./deadline.ts";

describe("deadlines", () => {
  const deadline = new Date("2026-12-01T23:59:00+02:00");

  it("BR-REG-002: a deadline at 23:59 is open through that minute and passed from 00:00:00", () => {
    for (const [now, passed] of [
      ["2026-12-01T23:58:59.999+02:00", false],
      ["2026-12-01T23:59:00+02:00", false],
      ["2026-12-01T23:59:59.5+02:00", false],
      ["2026-12-01T23:59:59.999+02:00", false],
      ["2026-12-02T00:00:00+02:00", true],
    ] as const)
      assert.equal(deadlinePassed(deadline, new Date(now)), passed, now);
  });

  it("stored seconds don't move the end of the minute", () => {
    for (const stored of ["23:59:00", "23:59:59", "23:59:59.999"])
      assert.equal(
        deadlineEnd(new Date(`2026-12-01T${stored}+02:00`)).toISOString(),
        "2026-12-01T22:00:00.000Z",
      );
  });
});
