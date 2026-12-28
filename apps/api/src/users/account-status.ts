// Shutting an account out and letting it back in (features/admin.md BR-ADM-010, BR-ADM-011,
// BR-ADM-013). The roles stay on the account, but can't be used while it is shut out.
import type { AccountPrincipal } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { setAccountStatus, type StatusChange } from "../accounts/status.ts";
import {
  administerAccount,
  type AdministerDeps,
  type AdministerResult,
} from "./administer-account.ts";

const changes = {
  active: { name: "account.reactivate", action: "account_reactivated" },
  deactivated: { name: "account.deactivate", action: "account_deactivated" },
  blacklisted: { name: "account.blacklist", action: "account_blacklisted" },
} as const;

async function blacklistReason(tx: Tx, accountId: string): Promise<string | null> {
  const { rows } = await tx.query<{ reason: string | null }>(
    "SELECT blacklist_reason AS reason FROM accounts WHERE id = $1",
    [accountId],
  );
  return rows[0]?.reason ?? null;
}

/** The audited fields. Only a blacklisted account has a reason. */
const audited = (status: string, reason: string | null) =>
  reason === null ? { status } : { status, blacklistReason: reason };

/**
 * The later choice replaces the earlier one. The status that the account already has changes
 * nothing, except that blacklisting with another reason is a new blacklisting.
 */
export async function changeAccountStatus(
  deps: AdministerDeps,
  principal: AccountPrincipal,
  accountId: string,
  change: StatusChange,
): Promise<AdministerResult> {
  if (change.status !== "active" && accountId === principal.accountId)
    return { outcome: "own_account" };
  const { name, action } = changes[change.status];
  return administerAccount(deps, principal, accountId, {
    name,
    endsAdministrator: change.status !== "active",
    apply: async (tx, { status }, now) => {
      const earlier = await blacklistReason(tx, accountId);
      const reason = change.status === "blacklisted" ? change.reason : null;
      if (status === change.status && earlier === reason) return null;
      if (!(await setAccountStatus(tx, accountId, change, now)))
        throw new Error("The account's status was not saved");
      return { action, before: audited(status, earlier), after: audited(change.status, reason) };
    },
  });
}
