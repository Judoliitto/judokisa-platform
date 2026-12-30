import type { components } from "@judokisa/api-client";
import { finnishToday } from "./dates.ts";

export type GuardianRequest = components["schemas"]["AdminGuardianRequest"];
export type GuardianRequestPage = components["schemas"]["AdminGuardianRequestList"];

const DAY_MS = 24 * 60 * 60 * 1000;

/** Compare Helsinki calendar dates regardless of daylight saving or the browser's time zone. */
export function daysUntilRequestExpires(expiresAt: string, today: string): number {
  return (Date.parse(finnishToday(new Date(expiresAt))) - Date.parse(today)) / DAY_MS;
}
