// Blacklist and deactivation (features/identity-accounts.md BR-ID-009, BR-ID-028, BR-ID-029).
// The Administrator operations and screens come with features/admin.md; this is the account
// state change they will call. Enforcement needs no call of its own: principal resolution,
// refresh and every sign-in path accept only an `active` account.
import type { Tx } from "@judokisa/db";

export type AccountStatus = "active" | "blacklisted" | "deactivated";

/**
 * Sets the account's status. Blacklisting or deactivating also ends all its sessions in the
 * same transaction, so no refresh cookie outlives the change. Access tokens already issued are
 * refused from their next request because principal resolution reads the status. The Person,
 * its history and what guardians may do for it are untouched (BR-ID-029). Returns false for
 * an unknown account.
 */
export async function setAccountStatus(
  tx: Tx,
  accountId: string,
  status: AccountStatus,
  now: Date,
): Promise<boolean> {
  const { rowCount } = await tx.query("UPDATE accounts SET status=$2 WHERE id=$1", [
    accountId,
    status,
  ]);
  if (!rowCount) return false;
  if (status !== "active") {
    await tx.query("UPDATE sessions SET revoked_at=$2 WHERE account_id=$1 AND revoked_at IS NULL", [
      accountId,
      now,
    ]);
  }
  return true;
}
