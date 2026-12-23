// When a guardian request is still open (features/delegations.md BR-ID-035, §10). It ends 30 days
// after it was made, or when its child turns 18, also when no job has changed its status.
import { isMinor } from "./effective.ts";

const REQUEST_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

export function requestExpiresAt(requestedAt: Date): Date {
  return new Date(requestedAt.getTime() + REQUEST_LIFETIME_MS);
}

/** The value of the `notBefore` parameter: a request made at or before it has expired. */
export function openRequestsMadeAfter(now: Date): Date {
  return new Date(now.getTime() - REQUEST_LIFETIME_MS);
}

/**
 * SQL condition: the row is a guardian request that can still be decided. The child's age is
 * checked as for an effective guardian link (`isMinor`).
 */
export function openGuardianRequest({
  link,
  subject,
  today,
  notBefore,
}: {
  readonly link: string;
  readonly subject: string;
  readonly today: `$${number}`;
  readonly notBefore: `$${number}`;
}): string {
  return `(${link}.type = 'guardian' AND ${link}.status = 'requested'
    AND ${isMinor(subject, today)} AND ${link}.requested_at > ${notBefore})`;
}
