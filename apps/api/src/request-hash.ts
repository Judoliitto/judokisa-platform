// What is saved with an Idempotency-Key when the request holds personal data
// (backend-conventions.md §6): a hash of the request, never the request itself.
import { createHash } from "node:crypto";

/** The same for requests with the same fields and values, whatever the order of the properties. */
export function requestHash(request: unknown): string {
  const json = JSON.stringify(request, (_key, value: unknown) =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)))
      : value,
  );
  return createHash("sha256").update(json).digest("hex");
}
