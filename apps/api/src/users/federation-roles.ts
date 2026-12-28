// Granting and removing federation roles (features/admin.md BR-ADM-008 to BR-ADM-011). The
// principal reads the roles at every request, so a change takes effect at the account's next one.
import type { AccountPrincipal, FederationRoleId } from "@judokisa/authz";
import { uuidv7Generator } from "@judokisa/db";
import {
  administerAccount,
  type AdministerDeps,
  type AdministerResult,
} from "./administer-account.ts";

/** Only to an active account, at any age (BR-ADM-009). A role already held changes nothing. */
export function grantFederationRole(
  deps: AdministerDeps,
  principal: AccountPrincipal,
  accountId: string,
  role: FederationRoleId,
): Promise<AdministerResult> {
  const id = uuidv7Generator(deps.clock)();
  return administerAccount(deps, principal, accountId, {
    name: "federation_role.grant",
    endsAdministrator: false,
    apply: async (tx, { status, federationRoles }, now) => {
      if (status !== "active") return "account_not_active";
      if (federationRoles.includes(role)) return null;
      await tx.query(
        `INSERT INTO federation_roles (id, account_id, role, granted_by_account_id, created_at)
         VALUES ($1, $2, $3, $4, $5)`,
        [id, accountId, role, principal.accountId, now],
      );
      return { action: "federation_role_granted", before: null, after: { role } };
    },
  });
}

/** Also from an account that is shut out. A role that isn't held changes nothing. */
export async function removeFederationRole(
  deps: AdministerDeps,
  principal: AccountPrincipal,
  accountId: string,
  role: FederationRoleId,
): Promise<AdministerResult> {
  if (role === "administrator" && accountId === principal.accountId)
    return { outcome: "own_administrator_role" };
  return administerAccount(deps, principal, accountId, {
    name: "federation_role.remove",
    endsAdministrator: role === "administrator",
    apply: async (tx, { federationRoles }) => {
      if (!federationRoles.includes(role)) return null;
      await tx.query("DELETE FROM federation_roles WHERE account_id = $1 AND role = $2", [
        accountId,
        role,
      ]);
      return { action: "federation_role_removed", before: { role }, after: null };
    },
  });
}
