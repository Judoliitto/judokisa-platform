// The calendar filters in the address (features/competitions.md §5, BR-CMP-003).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { filterParams, filterQuery, hasFilters, monthOptions, readFilters } from "./filters.ts";

const read = (query: string) => readFilters(new URLSearchParams(query));

describe("calendar filters", () => {
  it("reads the search, area, level and month from the address", () => {
    const filters = read("q=%20pohjoisen%20&alue=north&taso=SM&kuukausi=2027-04");
    assert.deepEqual(filters, { q: "pohjoisen", area: "north", level: "SM", month: "2027-04" });
    assert.ok(hasFilters(filters));
    assert.deepEqual(filterQuery(filters), {
      q: "pohjoisen",
      area: "north",
      level: "SM",
      month: "2027-04",
    });
  });

  it("drops empty and unknown values, so a mistyped address shows the whole calendar", () => {
    const filters = read("q=&alue=lapland&taso=sm&kuukausi=2027-4");
    assert.deepEqual(filters, { q: null, area: null, level: null, month: null });
    assert.ok(!hasFilters(filters));
    assert.deepEqual(filterQuery(filters), {});
  });

  it("keeps the search within the API's 100 characters", () => {
    assert.equal(read(`q=${"a".repeat(150)}`).q?.length, 100);
  });

  it("writes the filters back as address parameters", () => {
    assert.deepEqual(filterParams(read("kuukausi=2027-04&q=oulu")), [
      ["q", "oulu"],
      ["kuukausi", "2027-04"],
    ]);
  });
});

describe("month options", () => {
  it("offers each month an upcoming competition takes place in, in order", () => {
    const competitions = [
      { startsOn: "2027-04-17", endsOn: "2027-04-18" },
      { startsOn: "2026-11-22", endsOn: "2026-11-22" },
      { startsOn: "2027-01-30", endsOn: "2027-01-30" },
      { startsOn: "2026-12-12", endsOn: "2026-12-12" },
    ];
    assert.deepEqual(monthOptions(competitions, null), [
      "2026-11",
      "2026-12",
      "2027-01",
      "2027-04",
    ]);
  });

  it("includes every month a competition spans, across New Year", () => {
    assert.deepEqual(monthOptions([{ startsOn: "2026-12-30", endsOn: "2027-01-02" }], null), [
      "2026-12",
      "2027-01",
    ]);
  });

  it("keeps the chosen month even when nothing is in it", () => {
    assert.deepEqual(monthOptions([], "2027-06"), ["2027-06"]);
  });
});
