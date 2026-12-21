// A missing date of birth (features/identity-accounts.md BR-ID-023, AC-ID-011). A migrated
// Person may have none. Until it is entered the person is treated as a minor (authorization.md
// §7) and their own requests answer 409 `date_of_birth_required`, except the few that sign in,
// show the account and enter the date (route `beforeDateOfBirth`). While it is empty the
// person themselves or a guardian may enter it; other profile edits come with F6.
import type { Tx } from "@judokisa/db";

/** The Person's version for `If-Match` (api/conventions.md §7), derived from `updated_at`. */
export function personEtag(updatedAt: Date | null): string {
  return `"${String(updatedAt ? updatedAt.getTime() : 0)}"`;
}

export type DateOfBirthWrite =
  | { readonly outcome: "saved"; readonly etag: string }
  | { readonly outcome: "not_found" | "already_set" }
  | { readonly outcome: "version_mismatch"; readonly etag: string };

/**
 * Enters the date of birth of a Person who has none. Only an empty date is filled, and only at
 * the version the caller saw, so a guardian and the person entering it at once cannot
 * overwrite each other: the second gets `already_set` or `version_mismatch`.
 */
export async function enterDateOfBirth(
  tx: Tx,
  personId: string,
  dateOfBirth: string,
  ifMatch: string,
  now: Date,
): Promise<DateOfBirthWrite> {
  const {
    rows: [current],
  } = await tx.query<{ updated_at: Date | null; missing: boolean }>(
    "SELECT updated_at, date_of_birth IS NULL AS missing FROM persons WHERE id=$1",
    [personId],
  );
  if (!current) return { outcome: "not_found" };
  const etag = personEtag(current.updated_at);
  if (etag !== ifMatch) return { outcome: "version_mismatch", etag };
  if (!current.missing) return { outcome: "already_set" };
  const { rowCount } = await tx.query(
    "UPDATE persons SET date_of_birth=$2, updated_at=$3 WHERE id=$1 AND date_of_birth IS NULL",
    [personId, dateOfBirth, now],
  );
  if (!rowCount) return { outcome: "already_set" };
  return { outcome: "saved", etag: personEtag(now) };
}
