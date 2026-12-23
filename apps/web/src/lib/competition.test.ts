// What the competition page shows for the sample competitions (sample-data.md §2;
// features/competitions.md §5 "Overview", BR-CMP-004, BR-CMP-005).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  countdown,
  directionsHref,
  inLocale,
  registrationView,
  tabLinks,
  type CompetitionOverview,
} from "./competition.ts";
import { formatFinnishTime } from "./dates.ts";

const tampere: CompetitionOverview = {
  id: "0193a5c0-0000-7000-8000-000000000202",
  slug: "tampereen-talvijudo-2026",
  name: "Tampereen Talvijudo 2026",
  status: "published",
  level: "SC",
  area: "west",
  venueName: "Hervannan liikuntahalli",
  streetAddress: null,
  city: "Tampere",
  startsOn: "2026-12-12",
  endsOn: "2026-12-12",
  registrationState: "open",
  registrationOpensAt: null,
  registrationClosesAt: "2026-12-01T21:59:00.000Z",
  changesAllowedUntil: "2026-12-05T21:59:00.000Z",
  registeredCount: 231,
  maxEntries: 250,
  referees: null,
  tatamiCount: 4,
  weighIn: null,
  entryFee: { fi: "35 € kilpailijalta", en: "35 € per competitor" },
  paymentInstructions: null,
  cancellationReason: null,
  previousEdition: null,
  tabs: ["overview", "competitors", "registration"],
};

// "Today" of sample-data.md §2.
const NOW = new Date("2026-11-22T10:00:00+02:00");

describe("AC-CMP-003 — Registration state on the overview", () => {
  it("AC-CMP-003: Tampereen Talvijudo 2026 is open until 1.12.2026 at 23:59", () => {
    assert.deepEqual(registrationView(tampere, NOW), {
      kind: "open",
      closesAt: "2026-12-01T21:59:00.000Z",
    });
    assert.equal(formatFinnishTime("2026-12-01T21:59:00.000Z", "fi"), "23.59");
    assert.equal(formatFinnishTime("2026-12-01T21:59:00.000Z", "en"), "23:59");
  });

  it("AC-CMP-003: full, not open yet, closed, cancelled and completed", () => {
    assert.equal(registrationView({ ...tampere, registrationState: "full" }, NOW).kind, "full");
    assert.deepEqual(
      registrationView(
        {
          ...tampere,
          registrationState: "not_open_yet",
          registrationOpensAt: "2027-01-31T22:00:00.000Z",
        },
        NOW,
      ),
      { kind: "not_open_yet", opensAt: "2027-01-31T22:00:00.000Z" },
    );
    assert.equal(registrationView({ ...tampere, registrationState: "closed" }, NOW).kind, "closed");
    assert.equal(
      registrationView({ ...tampere, status: "cancelled", registrationState: "closed" }, NOW).kind,
      "cancelled",
    );
    assert.equal(
      registrationView({ ...tampere, status: "completed", registrationState: "closed" }, NOW).kind,
      "completed",
    );
  });

  it("BR-CMP-004: shows no closing time that has passed, when reopened by hand", () => {
    const after = new Date("2026-12-02T10:00:00+02:00");
    for (const registrationState of ["open", "full"] as const) {
      const competition = { ...tampere, registrationState };
      const undated = { kind: registrationState, closesAt: null };
      assert.deepEqual(registrationView(competition, after), undated);
      assert.deepEqual(
        registrationView({ ...competition, registrationClosesAt: null }, NOW),
        undated,
      );
    }
  });

  it("AC-CMP-003: counts down only in the last 7 days before closing", () => {
    const closes = "2026-12-01T21:59:00.000Z";
    assert.equal(countdown(closes, new Date("2026-11-22T10:00:00+02:00")), null);
    assert.deepEqual(countdown(closes, new Date("2026-11-29T10:00:00+02:00")), {
      days: 2,
      hours: 14,
    });
    assert.deepEqual(countdown(closes, new Date("2026-12-01T23:59:59.5+02:00")), {
      days: 0,
      hours: 0,
    });
    assert.equal(countdown(closes, new Date("2026-12-02T00:00:00+02:00")), null);
  });
});

describe("AC-CMP-004 — Tabs follow the content", () => {
  it("AC-CMP-004: shows the tabs the API lists whose pages exist, with the current one marked", () => {
    assert.deepEqual(tabLinks(tampere, "fi", "overview"), [
      { tab: "overview", href: "/kilpailut/tampereen-talvijudo-2026", current: true },
      {
        tab: "competitors",
        href: "/kilpailut/tampereen-talvijudo-2026/kilpailijat",
        current: false,
      },
      {
        tab: "registration",
        href: "/kilpailut/tampereen-talvijudo-2026/ilmoittautuminen",
        current: false,
      },
    ]);
    assert.deepEqual(
      tabLinks({ ...tampere, tabs: ["overview", "competitors", "video"] }, "en", "video"),
      [
        { tab: "overview", href: "/en/kilpailut/tampereen-talvijudo-2026", current: false },
        {
          tab: "competitors",
          href: "/en/kilpailut/tampereen-talvijudo-2026/kilpailijat",
          current: false,
        },
        { tab: "video", href: "/en/kilpailut/tampereen-talvijudo-2026/video", current: true },
      ],
    );
  });

  it("AC-CMP-004: no Video tab without a stream", () => {
    assert.ok(!tabLinks(tampere, "fi", "overview").some((link) => link.tab === "video"));
  });
});

describe("overview details", () => {
  it("shows Finnish, with a note, when the English text is missing", () => {
    assert.deepEqual(inLocale({ fi: "a", en: null }, "en"), { text: "a", finnishOnly: true });
    assert.deepEqual(inLocale({ fi: "a", en: "b" }, "en"), { text: "b", finnishOnly: false });
    assert.deepEqual(inLocale({ fi: "a", en: "b" }, "fi"), { text: "a", finnishOnly: false });
  });

  it("links directions to the venue, or not at all without a place", () => {
    assert.equal(
      directionsHref(tampere),
      "https://www.google.com/maps/search/?api=1&query=Hervannan%20liikuntahalli%2C%20Tampere",
    );
    assert.equal(directionsHref({ ...tampere, venueName: null, city: null }), null);
  });
});
