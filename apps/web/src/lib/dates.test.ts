import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dateBlockParts, finnishToday, formatDateRange, formatFinnishDay } from "./dates.ts";

describe("formatDateRange", () => {
  it("shows one day with its weekday", () => {
    assert.equal(formatDateRange("2026-12-12", "2026-12-12", "fi"), "la 12.12.2026");
    assert.equal(formatDateRange("2026-12-12", "2026-12-12", "en"), "Sat 12.12.2026");
  });

  it("writes days and months without leading zeros (ux-brief.md §3)", () => {
    assert.equal(formatDateRange("2027-05-01", "2027-05-01", "fi"), "la 1.5.2027");
    assert.equal(formatDateRange("2027-03-06", "2027-03-07", "fi"), "la–su 6.–7.3.2027");
  });

  it("writes the shared month and year once", () => {
    assert.equal(formatDateRange("2027-04-17", "2027-04-18", "fi"), "la–su 17.–18.4.2027");
    assert.equal(formatDateRange("2027-04-17", "2027-04-18", "en"), "Sat–Sun 17.–18.4.2027");
  });

  it("writes both months, and both years, when they differ", () => {
    assert.equal(formatDateRange("2027-04-30", "2027-05-01", "fi"), "pe–la 30.4.–1.5.2027");
    assert.equal(formatDateRange("2026-12-31", "2027-01-01", "fi"), "to–pe 31.12.2026–1.1.2027");
  });

  it("does not move a date in any time zone", () => {
    assert.equal(formatDateRange("2026-11-22", "2026-11-22", "fi"), "su 22.11.2026");
  });

  it("refuses something that is not a date", () => {
    assert.throws(() => formatDateRange("22.11.2026", "22.11.2026", "fi"), RangeError);
  });
});

describe("dateBlockParts", () => {
  it("gives one day, or the first and last day", () => {
    assert.deepEqual(dateBlockParts("2026-12-12", "2026-12-12"), {
      day: "12",
      startMonth: 12,
      endMonth: 12,
    });
    assert.deepEqual(dateBlockParts("2027-04-17", "2027-04-18"), {
      day: "17–18",
      startMonth: 4,
      endMonth: 4,
    });
    assert.deepEqual(dateBlockParts("2027-04-30", "2027-05-01"), {
      day: "30–1",
      startMonth: 4,
      endMonth: 5,
    });
  });
});

describe("formatFinnishDay", () => {
  it("gives the day in Finnish time, without leading zeros", () => {
    assert.equal(formatFinnishDay("2026-12-01T21:59:00Z"), "1.12.2026");
    assert.equal(formatFinnishDay("2027-01-31T22:00:00Z"), "1.2.2027");
    assert.equal(formatFinnishDay("2027-07-31T21:00:00Z"), "1.8.2027");
  });
});

describe("finnishToday", () => {
  it("is the calendar date in Finland, not UTC", () => {
    // 22:30 UTC on 21.11. is already 22.11. in Helsinki.
    assert.equal(finnishToday(new Date("2026-11-21T22:30:00Z")), "2026-11-22");
    assert.equal(finnishToday(new Date("2026-11-21T21:59:59Z")), "2026-11-21");
  });
});
