// Competition dates as the UI shows them, in both languages: weekday and D.M.YYYY with no
// leading zeros ("la 1.5.2027", "la–su 17.–18.4.2027"; ux-brief.md §3).
// Dates are calendar days without a time zone (domain-model.md §1), so they are read and
// formatted in UTC and never shift a day.
import type { Locale } from "../i18n/locale.ts";

function parseDate(value: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new RangeError(`Not a date: ${value}`);
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

/** A day without its weekday: "2026-10-17" → "17.10.2026". */
export function formatDay(value: string): string {
  const date = parseDate(value);
  return `${day(date)}.${month(date)}.${year(date)}`;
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

/**
 * The parts of a date block: the day or days, and the month number of the start and the end
 * ("17–18" in April; "30–1" from April to May).
 */
export function dateBlockParts(
  startsOn: string,
  endsOn: string,
): { day: string; startMonth: number; endMonth: number } {
  const start = parseDate(startsOn);
  const end = parseDate(endsOn);
  return {
    day: startsOn === endsOn ? day(start) : `${day(start)}–${day(end)}`,
    startMonth: start.getUTCMonth() + 1,
    endMonth: end.getUTCMonth() + 1,
  };
}

const finnishDay = new Intl.DateTimeFormat("fi-FI", {
  timeZone: "Europe/Helsinki",
  day: "numeric",
  month: "numeric",
  year: "numeric",
});

/** The day of a moment (RFC 3339) in Finnish time, D.M.YYYY: "2026-12-01T21:59:00Z" → "1.12.2026". */
export function formatFinnishDay(timestamp: string): string {
  const at = new Date(timestamp);
  if (Number.isNaN(at.getTime())) throw new RangeError(`Not a time: ${timestamp}`);
  const parts = Object.fromEntries(finnishDay.formatToParts(at).map((p) => [p.type, p.value]));
  return `${String(parts["day"])}.${String(parts["month"])}.${String(parts["year"])}`;
}

const finnishTime = new Intl.DateTimeFormat("fi-FI", {
  timeZone: "Europe/Helsinki",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/**
 * The time of a moment (RFC 3339) in Finnish time: "23.59" in Finnish, "23:59" in English
 * ("2026-12-01T21:59:00Z"; features/competitions.md §5).
 */
export function formatFinnishTime(timestamp: string, locale: Locale): string {
  const at = new Date(timestamp);
  if (Number.isNaN(at.getTime())) throw new RangeError(`Not a time: ${timestamp}`);
  const parts = Object.fromEntries(finnishTime.formatToParts(at).map((p) => [p.type, p.value]));
  return `${String(parts["hour"])}${locale === "fi" ? "." : ":"}${String(parts["minute"])}`;
}

const isoDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki" });

/**
 * Today's date in Finland, "yyyy-mm-dd", from the injectable clock's time (developer-experience.md
 * §5.5). Loaders pass it to the page, so no screen reads the browser's own date.
 */
export function finnishToday(now: Date): string {
  return isoDay.format(now);
}
