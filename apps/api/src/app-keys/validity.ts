// How long a key works (features/open-api.md BR-API-021, AC-API-014), in Finnish calendar days.
import { finnishDate } from "../competitions/calendar.ts";

export const MAX_KEY_DAYS = 90;

/** A real calendar date as YYYY-MM-DD. */
export function isCalendarDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

export function addDays(date: string, days: number): string {
  const moved = new Date(`${date}T00:00:00Z`);
  moved.setUTCDate(moved.getUTCDate() + days);
  return moved.toISOString().slice(0, 10);
}

/** The moment the calendar day begins in Finland. Its clocks change at 3 or 4, never at midnight. */
function startOfFinnishDay(date: string): Date {
  const summer = new Date(`${date}T00:00:00+03:00`);
  return finnishDate(summer) === date ? summer : new Date(`${date}T00:00:00+02:00`);
}

/** The first moment a key no longer works: midnight after its last day. */
export const expiryAfter = (lastDay: string) => startOfFinnishDay(addDays(lastDay, 1));

/** The last day a key works. */
export const lastDayOf = (expiresAt: Date) => finnishDate(new Date(expiresAt.getTime() - 1));

/** Whether a key made now may have this last day: from today to 90 days later. */
export function isAllowedLastDay(lastDay: string, now: Date): boolean {
  const today = finnishDate(now);
  return lastDay >= today && lastDay <= addDays(today, MAX_KEY_DAYS);
}

export type KeyState = "valid" | "expired" | "revoked" | "app_suspended";

export interface KeyFacts {
  readonly expiresAt: Date;
  readonly revokedAt: Date | null;
  readonly appStatus: string;
}

/** features/open-api.md §3 "valid". The one place that decides it. */
export function keyState(key: KeyFacts, now: Date): KeyState {
  if (key.revokedAt !== null) return "revoked";
  if (now >= key.expiresAt) return "expired";
  return key.appStatus === "active" ? "valid" : "app_suspended";
}
