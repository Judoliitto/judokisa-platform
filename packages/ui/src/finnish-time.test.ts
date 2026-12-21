import assert from "node:assert/strict";
import { test } from "node:test";
import { finnishFromInstant, instantFromFinnish } from "./finnish-time.ts";

test("Finnish time in winter and summer", () => {
  assert.equal(instantFromFinnish("1.3.2027", "23.59"), "2027-03-01T21:59:00Z");
  assert.equal(instantFromFinnish("1.6.2027", "0:00"), "2027-05-31T21:00:00Z");
  assert.deepEqual(finnishFromInstant("2027-03-01T21:59:00Z"), {
    date: "1.3.2027",
    time: "23.59",
  });
  assert.deepEqual(finnishFromInstant("2027-05-31T21:00:00Z"), { date: "1.6.2027", time: "0.00" });
});

test("impossible dates and times, and the hours of the clock change", () => {
  for (const [date, time] of [
    ["29.2.2027", "12.00"],
    ["1.3.2027", "24.00"],
    ["1.3.2027", "12.60"],
    ["1.3.2027", "12"],
    ["28.3.2027", "3.30"],
  ] as const) {
    assert.equal(instantFromFinnish(date, time), null, `${date} ${time}`);
  }
  // 3.30 happens twice on 31.10.2027: the earlier one, still summer time.
  assert.equal(instantFromFinnish("31.10.2027", "3.30"), "2027-10-31T00:30:00Z");
});
