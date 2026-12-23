// What the calendar cards show for the sample competitions (sample-data.md §2,
// features/competitions.md §5 "Competition list").
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import fi from "../i18n/messages/fi.json" with { type: "json" };
import { competitionCard, type CalendarTexts, type CompetitionSummary } from "./calendar.ts";

const texts: CalendarTexts = {
  month: (number) => fi.calendar.months[String(number) as keyof typeof fi.calendar.months],
  level: (code) => fi.calendar.levels[code as keyof typeof fi.calendar.levels],
  registrationOpen: (date) => fi.calendar.registrationOpen.replace("{date}", date),
  registrationOpenUndated: () => fi.calendar.registrationOpenUndated,
  registrationFull: () => fi.calendar.registrationFull,
  registrationNotOpenYet: (date) => fi.calendar.registrationNotOpenYet.replace("{date}", date),
  registrationClosed: () => fi.calendar.registrationClosed,
  cancelled: () => fi.calendar.cancelled,
  completed: () => fi.calendar.completed,
};

// A moment when the sample registration is still open.
const NOW = new Date("2026-11-15T12:00:00Z");

const item = (overrides: Partial<CompetitionSummary>): CompetitionSummary => ({
  id: "0193a5c0-0000-7000-8000-000000000202",
  slug: "tampereen-talvijudo-2026",
  name: "Tampereen Talvijudo 2026",
  status: "published",
  level: "SC",
  area: null,
  city: "Tampere",
  startsOn: "2026-12-12",
  endsOn: "2026-12-12",
  registrationState: "open",
  registrationOpensAt: null,
  registrationClosesAt: "2026-12-01T21:59:00Z",
  ...overrides,
});

describe("calendar card", () => {
  it("shows date, city and level, and the registration deadline in Finnish time", () => {
    const card = competitionCard(item({}), "fi", texts, NOW);
    assert.equal(card.href, "/kilpailut/tampereen-talvijudo-2026");
    assert.equal(card.details, "la 12.12.2026 · Tampere · SC");
    assert.deepEqual(card.dateBlock, { day: "12", month: "joulu", tone: "navy" });
    assert.deepEqual(card.status, {
      tone: "success",
      label: "Ilmoittautuminen auki 1.12.2026 asti",
    });
    assert.equal(card.cancelled, false);
  });

  it("BR-CMP-004: shows plain open when reopened after the closing time or without one", () => {
    const open = { tone: "success", label: "Ilmoittautuminen auki" };
    const status = (registrationClosesAt: string | null, now: string) =>
      competitionCard(item({ registrationClosesAt }), "fi", texts, new Date(now)).status;
    assert.deepEqual(status("2026-12-01T21:59:00Z", "2026-12-02T08:00:00Z"), open);
    assert.deepEqual(status("2026-12-01T21:59:00Z", "2026-12-01T22:00:00Z"), open);
    assert.deepEqual(status(null, "2026-11-15T12:00:00Z"), open);
  });

  it("BR-CMP-004: shows the closing day through the closing minute", () => {
    assert.deepEqual(
      competitionCard(item({}), "fi", texts, new Date("2026-12-01T21:59:59.500Z")).status,
      competitionCard(item({}), "fi", texts, NOW).status,
    );
  });

  it("links to the English competition page in English", () => {
    assert.equal(
      competitionCard(item({}), "en", texts, NOW).href,
      "/en/kilpailut/tampereen-talvijudo-2026",
    );
  });

  it("marks a cancelled competition in words, struck through and muted", () => {
    const card = competitionCard(
      item({ name: "Rovaniemen Joulujudo 2026", status: "cancelled", registrationState: "closed" }),
      "fi",
      texts,
      NOW,
    );
    assert.deepEqual(card.status, { tone: "error", label: "Peruttu" });
    assert.equal(card.cancelled, true);
    assert.equal(card.dateBlock.tone, "muted");
  });

  it("shows full, not open yet, closed and completed", () => {
    assert.deepEqual(
      competitionCard(item({ registrationState: "full" }), "fi", texts, NOW).status,
      {
        tone: "warning",
        label: "Täynnä · jonotuslista käytössä",
      },
    );
    const notYet = item({
      registrationState: "not_open_yet",
      registrationOpensAt: "2027-01-31T22:00:00Z",
    });
    assert.deepEqual(competitionCard(notYet, "fi", texts, NOW).status, {
      tone: "neutral",
      label: "Ilmoittautuminen avautuu 1.2.2027",
    });
    assert.equal(
      competitionCard(item({ registrationState: "closed" }), "fi", texts, NOW).status.label,
      "Ilmoittautuminen päättynyt",
    );
    const past = competitionCard(
      item({ status: "completed", registrationState: "closed" }),
      "fi",
      texts,
      NOW,
      true,
    );
    assert.deepEqual(past.status, { tone: "neutral", label: "Päättynyt" });
    assert.equal(past.dateBlock.tone, "muted");
  });

  it("writes a competition over two days and two months in the date block", () => {
    const card = competitionCard(
      item({ startsOn: "2027-04-30", endsOn: "2027-05-01" }),
      "fi",
      texts,
      NOW,
    );
    assert.deepEqual(card.dateBlock, { day: "30–1", month: "huhti–touko", tone: "navy" });
  });

  it("leaves out a missing city", () => {
    assert.equal(
      competitionCard(item({ city: null }), "fi", texts, NOW).details,
      "la 12.12.2026 · SC",
    );
  });
});
