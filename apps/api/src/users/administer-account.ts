// What every change that an Administrator makes to an account has in common (features/admin.md
// BR-ADM-008 to BR-ADM-013): one change at a time, decided from what its transaction reads.
import {
  authorize,
  roles,
  roleKind,
  type AccountPrincipal,
  type FederationRoleId,
  type RoleId,
} from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import type { AccountStatus } from "../accounts/status.ts";
import { appendAudit, type AuditEntry } from "../audit.ts";
import type { Services } from "../route.ts";

export const FEDERATION_ROLES = (Object.keys(roles) as RoleId[]).filter(
  (role): role is FederationRoleId => roleKind(role) === "federation",
);

/** An account as these operations answer it. No personal data. */
export interface AdministeredAccount {
  readonly accountId: string;
  readonly status: AccountStatus;
  /** In the order of FEDERATION_ROLES. */
  readonly federationRoles: readonly FederationRoleId[];
}

/** Why a change is refused because of the account it is about, each a problem code. */
export type Refusal =
  "last_administrator" | "account_not_active" | "own_administrator_role" | "own_account";

export type AdministerResult =
  | {
      readonly outcome: "done";
      /** False when the account already was as asked. */
      readonly changed: boolean;
      readonly account: AdministeredAccount;
    }
  | { readonly outcome: "unauthenticated" | "forbidden" | "not_found" | Refusal };

export type AdministerDeps = Pick<Services, "transactions" | "clock">;

/**
 * Makes the caller the only one who is changing federation roles or account statuses. Call it
 * first in the transaction. Two Administrators who remove each other write different rows, and
 * neither would see the other's change; both write this one. The second then conflicts, and its
 * next attempt reads what the first one saved.
 */
export async function holdAdministration(tx: Tx, now: Date): Promise<void> {
  await tx.query(
    `INSERT INTO administration_locks (name, created_at, updated_at) VALUES ('accounts', $1, $1)
     ON CONFLICT (name) DO UPDATE SET updated_at = EXCLUDED.updated_at`,
    [now],
  );
}

async function loadAccount(tx: Tx, accountId: string): Promise<AdministeredAccount | null> {
  const { rows } = await tx.query<{ status: AccountStatus }>(
    "SELECT status FROM accounts WHERE id = $1",
    [accountId],
  );
  if (!rows[0]) return null;
  const held = await tx.query<{ role: FederationRoleId }>(
    "SELECT role FROM federation_roles WHERE account_id = $1",
    [accountId],
  );
  const names = new Set(held.rows.map(({ role }) => role));
  return {
    accountId,
    status: rows[0].status,
    federationRoles: FEDERATION_ROLES.filter((role) => names.has(role)),
  };
}

const isActiveAdministrator = ({ status, federationRoles }: AdministeredAccount) =>
  status === "active" && federationRoles.includes("administrator");

/** Whether somebody else is an active Administrator (BR-ADM-010). */
async function anotherAdministrator(tx: Tx, accountId: string): Promise<boolean> {
  const { rows } = await tx.query(
    `SELECT 1 FROM federation_roles f JOIN accounts a ON a.id = f.account_id
      WHERE f.role = 'administrator' AND a.status = 'active' AND a.id <> $1 LIMIT 1`,
    [accountId],
  );
  return rows.length > 0;
}

export interface AccountChange {
  /** The transaction's name. */
  readonly name: string;
  /** The account is no longer an active Administrator after the change, if it was one. */
  readonly endsAdministrator: boolean;
  /**
   * Makes the change and returns its audit entry, `null` when there is nothing to change, or why
   * it is refused.
   */
  readonly apply: (
    tx: Tx,
    account: AdministeredAccount,
    now: Date,
  ) => Promise<Pick<AuditEntry, "action" | "before" | "after"> | Refusal | null>;
}

/**
 * Makes one change to an account, with its audit entry. The caller's own right is read again: the
 * router's check was made before this transaction, and another Administrator may have ended it.
 */
export function administerAccount(
  { transactions, clock }: AdministerDeps,
  principal: AccountPrincipal,
  accountId: string,
  change: AccountChange,
): Promise<AdministerResult> {
  return transactions.write(change.name, async (tx): Promise<AdministerResult> => {
    const now = clock.now();
    await holdAdministration(tx, now);
    const account = await loadAccount(tx, accountId);
    // Before the caller's own right: of two last Administrators who act on each other at the same
    // moment, the second one is told this and not only that they lost the role.
    if (
      change.endsAdministrator &&
      account &&
      isActiveAdministrator(account) &&
      !(await anotherAdministrator(tx, accountId))
    )
      return { outcome: "last_administrator" };

    const caller = await loadAccount(tx, principal.accountId);
    if (caller?.status !== "active") return { outcome: "unauthenticated" };
    const { federationRoles } = caller;
    if (!authorize({ ...principal, federationRoles }, "user.manage", {}).allowed)
      return { outcome: "forbidden" };
    if (!account) return { outcome: "not_found" };

    const entry = await change.apply(tx, account, now);
    if (typeof entry === "string") return { outcome: entry };
    if (entry === null) return { outcome: "done", changed: false, account };
    await appendAudit(tx, {
      occurredAt: now,
      actorAccountId: principal.accountId,
      via: "administrator",
      entityType: "account",
      entityId: accountId,
      ...entry,
    });
    const saved = await loadAccount(tx, accountId);
    if (!saved) throw new Error("The changed account is missing");
    return { outcome: "done", changed: true, account: saved };
  });
}
