// What the competition page shows (features/competitions.md §5 "Overview", BR-CMP-004,
// BR-CMP-005): its tabs, the registration panel and the header's state chip, from a
// getCompetition answer. Pure functions, so they can be tested without rendering.
import type { components } from "@judokisa/api-client";
import { deadlineEnd } from "@judokisa/format";
import type { RegistrationPanelTone, StatusTone } from "@judokisa/ui";
import type { Locale } from "../i18n/locale.ts";
import { openUntil } from "./calendar.ts";
import { pathInLocale } from "../i18n/locale.ts";
import { formatFinnishDay, formatFinnishTime } from "./dates.ts";

export type CompetitionOverview = components["schemas"]["CompetitionOverview"];
export type Category = components["schemas"]["Category"];
export type CompetitionTab = components["schemas"]["CompetitionTab"];

/** The competition page's address: `/kilpailut/<slug>`, `/en/kilpailut/<slug>`. */
export function competitionPath(slug: string, locale: Locale, subpage = ""): string {
  return pathInLocale(`/kilpailut/${encodeURIComponent(slug)}${subpage}`, locale);
}

/**
 * The subpage of each tab that this build has. The API lists every tab BR-CMP-005 allows; a
 * tab whose page a later slice builds (Info, Match list)
 * is not shown until then (open-questions.md Q98). Categories (#45) are a section of the
 * overview, not a tab.
 */
const TAB_PAGES: Partial<Record<CompetitionTab, string>> = {
  overview: "",
  competitors: "/kilpailijat",
  registration: "/ilmoittautuminen",
  video: "/video",
  results: "/tulokset",
};

export interface TabLink {
  tab: CompetitionTab;
  href: string;
  current: boolean;
}

/** The tabs to show, in the API's order, with the current one marked. */
export function tabLinks(
  competition: Pick<CompetitionOverview, "slug" | "tabs">,
  locale: Locale,
  current: CompetitionTab,
): TabLink[] {
  return competition.tabs.flatMap((tab) => {
    const subpage = TAB_PAGES[tab];
    if (subpage === undefined) return [];
    return [
      { tab, href: competitionPath(competition.slug, locale, subpage), current: tab === current },
    ];
  });
}

/** A date and time in Finnish time, as the texts take them: "1.12.2026" and "23.59". */
export function dateAndTime(timestamp: string, locale: Locale): { date: string; time: string } {
  return { date: formatFinnishDay(timestamp), time: formatFinnishTime(timestamp, locale) };
}

const HOUR = 60 * 60 * 1000;
const COUNTDOWN_FROM = 7 * 24 * HOUR;

/**
 * Time left until registration closes, in whole days and hours, during the last 7 days only
 * (features/competitions.md §5 "Registration open"); null otherwise.
 */
export function countdown(closesAt: string, now: Date): { days: number; hours: number } | null {
  const left = deadlineEnd(new Date(closesAt)).getTime() - now.getTime();
  if (Number.isNaN(left) || left <= 0 || left > COUNTDOWN_FROM) return null;
  const hours = Math.floor(left / HOUR);
  return { days: Math.floor(hours / 24), hours: hours % 24 };
}

/**
 * Which registration panel the overview shows, and the header chip's tone. `closesAt` is null
 * when there is no closing time ahead to show (registration reopened by hand, `openUntil`).
 */
export type RegistrationView =
  | { kind: "cancelled" }
  | { kind: "completed" }
  | { kind: "open"; closesAt: string | null }
  | { kind: "full"; closesAt: string | null }
  | { kind: "not_open_yet"; opensAt: string | null }
  | { kind: "closed" };

export function registrationView(
  competition: CompetitionOverview,
  /** The time of the injectable clock, from the loader. */
  now: Date,
): RegistrationView {
  const closes = competition.registrationClosesAt;
  const closesAt = openUntil(closes, now) === null ? null : closes;
  if (competition.status === "cancelled") return { kind: "cancelled" };
  if (competition.status === "completed") return { kind: "completed" };
  switch (competition.registrationState) {
    case "open":
      return { kind: "open", closesAt };
    case "full":
      return { kind: "full", closesAt };
    case "not_open_yet":
      return { kind: "not_open_yet", opensAt: competition.registrationOpensAt };
    default:
      return { kind: "closed" };
  }
}

export const PANEL_TONE: Record<
  "open" | "full" | "not_open_yet" | "closed",
  RegistrationPanelTone
> = { open: "open", full: "full", not_open_yet: "neutral", closed: "neutral" };

export const CHIP_TONE: Record<RegistrationView["kind"], StatusTone> = {
  cancelled: "error",
  completed: "neutral",
  open: "success",
  full: "warning",
  not_open_yet: "neutral",
  closed: "neutral",
};

/** A bilingual text in the page's language: Finnish when English is missing (§4.12). */
export function inLocale(
  text: { fi: string; en: string | null },
  locale: Locale,
): { text: string; finnishOnly: boolean } {
  if (locale === "en" && text.en !== null) return { text: text.en, finnishOnly: false };
  return { text: text.fi, finnishOnly: locale === "en" };
}

/** Directions to the venue in a map service, opened by the visitor (no embed, BR-UI-006). */
export function directionsHref(competition: CompetitionOverview): string | null {
  const place = [competition.venueName, competition.streetAddress, competition.city]
    .filter((part): part is string => Boolean(part))
    .join(", ");
  if (place === "") return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
}
