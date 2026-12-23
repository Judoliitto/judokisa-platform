// The calendar's pure parts: query parsing, cursors, search folding and the registration
// state (features/competitions.md §3, BR-CMP-002, BR-CMP-003).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  calendarPage,
  type CalendarEntry,
  finnishDate,
  registrationState,
  type RegistrationFacts,
} from "../src/competitions/calendar.ts";
import { encodeCursor, parseCalendarQuery } from "../src/competitions/calendar-http.ts";
import { fold } from "../src/search.ts";
import { ApiProblem } from "../src/problem.ts";

const now = new Date("2026-11-22T10:00:00+02:00");
const parse = (query: string) => parseCalendarQuery(new URLSearchParams(query), now);
const isBadRequest = (error: unknown) =>
  error instanceof ApiProblem && error.status === 400 && error.code === "malformed_request";

describe("calendar query", () => {
  it("defaults to the upcoming list, 50 per page", () => {
    const query = parse("");
    assert.equal(query.when, "upcoming");
    assert.equal(query.limit, 50);
    assert.equal(query.month, null);
  });

  it("turns a month into its first and last day", () => {
    assert.deepEqual(parse("month=2027-02").month, { first: "2027-02-01", last: "2027-02-28" });
    assert.deepEqual(parse("month=2028-02").month, { first: "2028-02-01", last: "2028-02-29" });
  });

  it("refuses malformed and repeated values", () => {
    for (const query of [
      "when=later",
      "area=lapland",
      "level=sm",
      "month=2027-13",
      "limit=201",
      "limit=1.5",
      "when=past&when=upcoming",
      `q=${"x".repeat(101)}`,
    ]) {
      assert.throws(() => parse(query), isBadRequest, query);
    }
  });

  it("accepts a cursor only for the same list and for 24 hours", () => {
    const key = {
      startsOn: "2026-12-12",
      name: "Tampereen Talvijudo 2026",
      id: "0193a5c0-0000-7000-8000-000000000202",
    };
    const cursor = encodeCursor("upcoming", key, now);
    assert.deepEqual(parse(`cursor=${cursor}`).after, key);
    assert.throws(() => parse(`when=past&cursor=${cursor}`), isBadRequest);
    const old = encodeCursor("upcoming", key, new Date(now.getTime() - 25 * 60 * 60 * 1000));
    assert.throws(() => parse(`cursor=${old}`), isBadRequest);
  });

  it("folds search text: case and accents ignored", () => {
    assert.equal(fold("Seinäjoki ÅLAND Kevät"), "seinajoki aland kevat");
    assert.equal(parse("q=  Pohjoisen ").q, "pohjoisen");
  });

  it("finds today in Finnish time", () => {
    assert.equal(finnishDate(new Date("2026-11-21T22:30:00Z")), "2026-11-22");
    assert.equal(finnishDate(new Date("2026-11-21T21:30:00Z")), "2026-11-21");
  });
});

describe("AC-CMP-002 — calendar pagination", () => {
  const lahti: CalendarEntry = {
    id: "0193a5c0-0000-7000-8000-000000000201",
    slug: "lahden-marraskuun-judo-2026",
    name: "Lahden Marraskuun Judo 2026",
    status: "published",
    level: "Muu",
    area: null,
    city: "Lahti",
    startsOn: "2026-11-22",
    endsOn: "2026-11-22",
    registrationOverride: "none",
    opensAt: null,
    closesAt: null,
    maxEntries: null,
    registeredCount: 164,
  };
  const tampere: CalendarEntry = {
    ...lahti,
    id: "0193a5c0-0000-7000-8000-000000000202",
    slug: "tampereen-talvijudo-2026",
    name: "Tampereen Talvijudo 2026",
    level: "SC",
    area: "west",
    city: "Tampere",
    startsOn: "2026-12-12",
    endsOn: "2026-12-12",
    closesAt: new Date("2026-12-01T21:59:00Z"),
    maxEntries: 250,
    registeredCount: 231,
  };

  it("AC-CMP-002: keeps the extra competition for the next page", () => {
    const page = calendarPage([lahti, tampere], 1, now);
    assert.deepEqual(
      page.items.map((item) => item.id),
      [lahti.id],
    );
    assert.deepEqual(page.nextKey, { startsOn: lahti.startsOn, name: lahti.name, id: lahti.id });
  });

  it("AC-CMP-002: an exactly full last page and an empty page have no cursor", () => {
    assert.equal(calendarPage([tampere], 1, now).nextKey, null);
    assert.deepEqual(calendarPage([], 1, now), { items: [], nextKey: null });
  });
});

describe("registration state", () => {
  const facts = (overrides: Partial<RegistrationFacts>): RegistrationFacts => ({
    status: "published",
    registrationOverride: "none",
    opensAt: new Date("2026-10-01T00:00:00Z"),
    closesAt: new Date("2026-12-01T21:59:00Z"),
    maxEntries: 250,
    registeredCount: 231,
    ...overrides,
  });

  it("is open between the opening and closing times while places are left", () => {
    assert.equal(registrationState(facts({}), now), "open");
  });

  it("is full when open and the capacity is reached", () => {
    assert.equal(registrationState(facts({ registeredCount: 250 }), now), "full");
  });

  it("is not open yet before the opening time", () => {
    const opensAt = new Date("2027-01-31T22:00:00Z");
    assert.equal(registrationState(facts({ opensAt }), now), "not_open_yet");
  });

  it("opens at the opening instant and closes when the closing minute is over", () => {
    const justAfter = new Date(now.getTime() + 1);
    const at = (time: string) => registrationState(facts({}), new Date(time));
    assert.equal(registrationState(facts({ opensAt: now }), now), "open");
    assert.equal(registrationState(facts({ opensAt: justAfter }), now), "not_open_yet");
    assert.equal(at("2026-12-01T23:59:59.5+02:00"), "open");
    assert.equal(at("2026-12-02T00:00:00+02:00"), "closed");
  });

  it("is closed after the closing time, when cancelled or completed, or closed by hand", () => {
    const closesAt = new Date("2026-11-22T07:59:00Z");
    assert.equal(registrationState(facts({ closesAt }), now), "closed");
    assert.equal(registrationState(facts({ status: "cancelled" }), now), "closed");
    assert.equal(registrationState(facts({ status: "completed" }), now), "closed");
    assert.equal(registrationState(facts({ registrationOverride: "closed" }), now), "closed");
  });

  it("is open when reopened by hand, even after the closing time", () => {
    const closesAt = new Date("2026-11-01T00:00:00Z");
    assert.equal(registrationState(facts({ registrationOverride: "open", closesAt }), now), "open");
  });

  it("counts a missing opening time as open and a missing closing time as not open (Q95)", () => {
    assert.equal(registrationState(facts({ opensAt: null }), now), "open");
    assert.equal(registrationState(facts({ closesAt: null }), now), "closed");
    assert.equal(registrationState(facts({ maxEntries: null, registeredCount: 999 }), now), "open");
  });
});
