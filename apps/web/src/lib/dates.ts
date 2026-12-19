// Competition dates as the UI shows them, in both languages: weekday and d.m.yyyy
// ("la 12.12.2026", "la–su 17.–18.4.2027"; ux-brief.md §3, footer "dates dd.mm.yyyy").
// Dates are calendar days without a time zone (domain-model.md §1), so they are read and
// formatted in UTC and never shift a day.
import type { Locale } from "../i18n/locale.ts";

function parseDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new RangeError(`Not a date: ${value}`);
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

function weekday(date: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(date);
}

const day = (date: Date) => String(date.getUTCDate());
const month = (date: Date) => String(date.getUTCMonth() + 1);
const year = (date: Date) => String(date.getUTCFullYear());

/**
 * One day, or a range from `startsOn` to `endsOn` (ISO dates, endsOn ≥ startsOn).
 * Parts the two days share are written once: "17.–18.4.2027", "30.4.–1.5.2027".
 */
export function formatDateRange(startsOn: string, endsOn: string, locale: Locale): string {
  const start = parseDate(startsOn);
  const end = parseDate(endsOn);
  const endText = `${day(end)}.${month(end)}.${year(end)}`;
  if (startsOn === endsOn) return `${weekday(start, locale)} ${endText}`;

  const days = `${weekday(start, locale)}–${weekday(end, locale)}`;
  let startText = `${day(start)}.${month(start)}.${year(start)}`;
  if (year(start) === year(end)) {
    startText = month(start) === month(end) ? `${day(start)}.` : `${day(start)}.${month(start)}.`;
  }
  return `${days} ${startText}–${endText}`;
}
