import { finnishDate } from "./calendar.ts";

interface Category {
  entryType: string;
  code: string;
  name: { fi: string } | null;
  minAge: number | null;
  maxAge: number | null;
  gender: string;
  maxEntries: number | null;
  weightClasses: readonly string[];
}

interface Dates {
  startsOn: string;
  endsOn: string;
  opensAt: Date | null;
  closesAt: Date | null;
  changesAllowedUntil: Date | null;
}

interface Setup extends Dates {
  venueName: string | null;
  streetAddress: string | null;
  city: string | null;
  area: string | null;
  tatamiCount: number | null;
  categories: readonly Category[];
}

/** BR-CMP-009. A draft can have gaps. Check the order of the times already set. */
export function dateOrderErrors(dates: Dates): string[] {
  const { startsOn, endsOn, opensAt, closesAt, changesAllowedUntil } = dates;
  const fields = new Set<string>();
  if (startsOn > endsOn) {
    fields.add("startsOn");
    fields.add("endsOn");
  }
  const firstDeadline = closesAt ?? changesAllowedUntil;
  if (opensAt && firstDeadline && opensAt >= firstDeadline) {
    fields.add("registrationOpensAt");
    fields.add(closesAt ? "registrationClosesAt" : "changesAllowedUntil");
  }
  if (closesAt && changesAllowedUntil && closesAt > changesAllowedUntil) {
    fields.add("registrationClosesAt");
    fields.add("changesAllowedUntil");
  }
  const last = changesAllowedUntil ?? closesAt ?? opensAt;
  if (last && finnishDate(last) > endsOn) {
    fields.add(
      changesAllowedUntil
        ? "changesAllowedUntil"
        : closesAt
          ? "registrationClosesAt"
          : "registrationOpensAt",
    );
    fields.add("endsOn");
  }
  return [...fields];
}

export function datesInOrder(dates: Dates): boolean {
  return dateOrderErrors(dates).length === 0;
}

/** BR-CMP-016. The optional upper class must repeat the final limit. */
export function validWeights(entryType: string, labels: readonly string[]): boolean {
  if (entryType === "kata" || entryType === "team") return labels.length === 0;
  if (entryType !== "individual" || labels.length === 0) return false;
  if (labels.length === 1 && labels[0] === "open") return true;
  let previous = 0;
  for (const [index, label] of labels.entries()) {
    if (!/^[-+]\d{1,3}(\.\d)?$/.test(label)) return false;
    const limit = Number(label.slice(1));
    if (label.startsWith("+")) {
      return index > 0 && index === labels.length - 1 && limit === previous;
    }
    if (limit <= previous) return false;
    previous = limit;
  }
  return true;
}

export function validCategories(categories: readonly Category[]): boolean {
  const codes = new Set<string>();
  for (const category of categories) {
    const { entryType, code, name, gender, minAge, maxAge, maxEntries, weightClasses } = category;
    const key = `${entryType}:${code}`;
    if (codes.has(key) || !/^[A-Za-z0-9-]{1,20}$/.test(code) || !name?.fi.trim()) return false;
    codes.add(key);
    if (!["men", "women", "both"].includes(gender)) return false;
    if ((minAge !== null && minAge < 0) || (maxAge !== null && maxAge < 0)) return false;
    if (minAge !== null && maxAge !== null && minAge > maxAge) return false;
    if (maxEntries !== null && maxEntries < 1) return false;
    if (!validWeights(entryType, weightClasses)) return false;
  }
  return true;
}

/** The missing publish requirements for the management page and publishing (BR-CMP-020). */
export function setupChecklist(setup: Setup): string[] {
  const missing: string[] = [];
  if (!setup.venueName?.trim()) missing.push("venue_name");
  if (!setup.streetAddress?.trim()) missing.push("street_address");
  if (!setup.city?.trim()) missing.push("city");
  if (!setup.area?.trim()) missing.push("area");
  if (!setup.opensAt) missing.push("registration_opens_at");
  if (!setup.closesAt) missing.push("registration_closes_at");
  if (!setup.changesAllowedUntil) missing.push("changes_allowed_until");
  if (setup.tatamiCount === null || setup.tatamiCount < 1) missing.push("tatami_count");
  if (setup.categories.length === 0) missing.push("categories");
  if (!datesInOrder(setup)) missing.push("dates_in_order");
  if (!validCategories(setup.categories)) missing.push("categories_valid");
  return missing;
}
