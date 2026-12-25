// Weight classes as the category editor handles them (BR-CMP-016). Pure, so it is tested
// without rendering. The API checks the same rules on save.

const LABEL = /^[-+]\d{1,3}(\.\d)?$/;

const limit = (label: string) => Number(label.slice(1));

/** A typed class as the API writes it: "−70", "-70,5" and "OPEN" are read too. Null if not one. */
export function weightLabel(text: string): string | null {
  const label = text.trim().toLowerCase().replace("−", "-").replace(",", ".");
  return label === "open" || LABEL.test(label) ? label : null;
}

const rank = (label: string) => (label.startsWith("+") ? Infinity : limit(label));

/**
 * The classes being edited with every locked one in its place: a class with entries can't
 * leave the list (BR-REG-123), also one that got its first entry after it was taken out.
 */
export function withLockedClasses(labels: readonly string[], locked: readonly string[]) {
  const missing = locked.filter((label) => !labels.includes(label));
  return missing.length ? [...labels, ...missing].sort((a, b) => rank(a) - rank(b)) : [...labels];
}

/** A class with 1 or 2 registered entries has too few competitors (BR-REG-121, Q148). */
export const hasFewCompetitors = (registered: number) => registered === 1 || registered === 2;

export interface ClassCounts {
  readonly registeredCount: number;
  readonly waitlistedCount: number;
}

/** What a weight class's badge shows: registered entries, or the waiting ones when none is. */
export function classBadge({ registeredCount, waitlistedCount }: ClassCounts) {
  if (hasFewCompetitors(registeredCount)) {
    return { kind: "few" as const, count: registeredCount };
  }
  if (registeredCount > 0) return { kind: "count" as const, count: registeredCount };
  if (waitlistedCount > 0) return { kind: "waiting" as const, count: waitlistedCount };
  return { kind: "none" as const, count: 0 };
}

export type AddError = "format" | "duplicate" | "open" | "plus";

/** The classes with `text` added in its place, lightest first and the "+" class last. */
export function addWeight(
  labels: readonly string[],
  text: string,
): { labels: string[] } | { error: AddError } {
  const label = weightLabel(text);
  if (!label) return { error: "format" };
  if (labels.includes(label)) return { error: "duplicate" };
  // An open category has no other class.
  if (labels.length && (label === "open" || labels.includes("open"))) return { error: "open" };
  if (label.startsWith("+") && labels.some((other) => other.startsWith("+"))) {
    return { error: "plus" };
  }
  return { labels: [...labels, label].sort((a, b) => rank(a) - rank(b)) };
}

export type WeightsError = "required" | "plus_limit" | "invalid";

/** Why an individual category can't be saved with these classes, or null when it can. */
export function weightsError(labels: readonly string[]): WeightsError | null {
  if (labels.length === 0) return "required";
  if (labels.length === 1 && labels[0] === "open") return null;
  let previous = 0;
  for (const [index, label] of labels.entries()) {
    if (!LABEL.test(label)) return "invalid";
    if (label.startsWith("+")) {
      const last = index > 0 && index === labels.length - 1;
      return last && limit(label) === previous ? null : "plus_limit";
    }
    if (limit(label) <= previous) return "invalid";
    previous = limit(label);
  }
  return null;
}
