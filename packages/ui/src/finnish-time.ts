import { parseAbsolute, parseDateTime, toZoned } from "@internationalized/date";
import { isoFromFinnishDate } from "./finnish-date.ts";

// The API sends and takes instants in UTC; people read and type Finnish time.
const ZONE = "Europe/Helsinki";

/**
 * "1.3.2027" and "23.59" in Finnish time → "2027-03-01T21:59:00Z". Null when either is not a
 * date or time, or the time does not exist (the hour skipped in spring). In the hour repeated
 * in autumn the earlier instant is meant.
 */
export function instantFromFinnish(date: string, time: string): string | null {
  const day = isoFromFinnishDate(date);
  const match = /^(\d{1,2})[.:](\d{2})$/.exec(time.trim());
  if (!day || !match) return null;
  const [hour, minute] = [Number(match[1]), Number(match[2])];
  if (hour > 23 || minute > 59) return null;
  const local = parseDateTime(`${day}T${String(hour).padStart(2, "0")}:${match[2] ?? ""}`);
  const zoned = toZoned(local, ZONE, "earlier");
  // A skipped time is moved to another hour, so it no longer reads as typed.
  if (zoned.hour !== hour) return null;
  return zoned.toDate().toISOString().replace(".000Z", "Z");
}

/** "2027-03-01T21:59:00Z" → { date: "1.3.2027", time: "23.59" }, for a field's default. */
export function finnishFromInstant(instant: string): { date: string; time: string } {
  const at = parseAbsolute(instant, ZONE);
  return {
    date: `${String(at.day)}.${String(at.month)}.${String(at.year)}`,
    time: `${String(at.hour)}.${String(at.minute).padStart(2, "0")}`,
  };
}
