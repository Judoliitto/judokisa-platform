// What a competition card in the calendar shows (features/competitions.md §5 "Competition
// list"): the date block, the details line and the state, from a listCompetitions item.
import type { CompetitionCardProps, StatusTone } from "@judokisa/ui";
import type { components } from "@judokisa/api-client";
import { deadlinePassed } from "@judokisa/format";
import type { Locale } from "../i18n/locale.ts";
import { pathInLocale } from "../i18n/locale.ts";
import { dateBlockParts, formatDateRange, formatFinnishDay } from "./dates.ts";

export type CompetitionSummary = components["schemas"]["CompetitionSummary"];

/** The calendar texts it needs, so the mapping can be tested without the catalogue. */
export interface CalendarTexts {
  month(number: number): string;
  level(code: string): string;
  registrationOpen(date: string): string;
  registrationOpenUndated(): string;
  registrationFull(): string;
  registrationNotOpenYet(date: string): string;
  registrationClosed(): string;
  cancelled(): string;
  completed(): string;
}

/** Calendar page addresses: `?menneet=1` shows the past list, `?kaikki=1` every competition. */
export const PAST_PARAM = "menneet";
export const ALL_PARAM = "kaikki";
/** The upcoming and past lists show this many before "show all" (BR-CMP-003). */
export const FIRST_PAGE = 10;

/**
 * The "open until" day of an open registration, or null when there is none to show: a manager
 * can reopen registration (domain-model.md §4) without a closing time or after it has passed.
 */
export function openUntil(closesAt: string | null, now: Date): string | null {
  if (closesAt === null || deadlinePassed(new Date(closesAt), now)) return null;
  return formatFinnishDay(closesAt);
}

function status(
  item: CompetitionSummary,
  texts: CalendarTexts,
  now: Date,
): CompetitionCardProps["status"] {
  const as = (tone: StatusTone, label: string) => ({ tone, label });
  if (item.status === "cancelled") return as("error", texts.cancelled());
  if (item.status === "completed") return as("neutral", texts.completed());
  switch (item.registrationState) {
    case "open": {
      const until = openUntil(item.registrationClosesAt, now);
      return as("success", until ? texts.registrationOpen(until) : texts.registrationOpenUndated());
    }
    case "full":
      return as("warning", texts.registrationFull());
    case "not_open_yet":
      return item.registrationOpensAt
        ? as("neutral", texts.registrationNotOpenYet(formatFinnishDay(item.registrationOpensAt)))
        : as("neutral", texts.registrationClosed());
    default:
      return as("neutral", texts.registrationClosed());
  }
}

export function competitionCard(
  item: CompetitionSummary,
  locale: Locale,
  texts: CalendarTexts,
  /** The time of the injectable clock, from the loader. */
  now: Date,
  past = false,
): CompetitionCardProps {
  const block = dateBlockParts(item.startsOn, item.endsOn);
  const month =
    block.startMonth === block.endMonth
      ? texts.month(block.startMonth)
      : `${texts.month(block.startMonth)}–${texts.month(block.endMonth)}`;
  const cancelled = item.status === "cancelled";
  const details = [
    formatDateRange(item.startsOn, item.endsOn, locale),
    item.city,
    texts.level(item.level),
  ].filter((part): part is string => Boolean(part));

  return {
    href: pathInLocale(`/kilpailut/${encodeURIComponent(item.slug)}`, locale),
    name: item.name,
    details: details.join(" · "),
    dateBlock: { day: block.day, month, tone: cancelled || past ? "muted" : "navy" },
    status: status(item, texts, now),
    cancelled,
  };
}
