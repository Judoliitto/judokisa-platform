// Recording that an Administrator got a person's details (features/admin.md BR-ADM-004). Call it
// after the details are read and before they are answered: when the entry can't be written, the
// request fails and no details leave. Two IDs and the time, never a value. Every operation that
// returns the details records them here, so all of them share the one-hour limit.
import { isAdministratorOver, type AccountPrincipal, type Principal } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { appendAudit } from "../audit.ts";
import type { Services } from "../route.ts";

/**
 * Whether the caller sees all of the person's details only because they are an Administrator: not
 * their own, nor those of a child whose guardian they are. A club or competition role doesn't
 * count, because it never gives the contact details (authorization.md §8).
 */
export function seesAsAdministrator(
  principal: Principal,
  personId: string,
): principal is AccountPrincipal {
  return (
    principal.kind === "account" &&
    isAdministratorOver(principal, personId) &&
    !principal.guardianFor?.includes(personId)
  );
}

/** An Administrator's openings of one person within this time are one entry, counted from it. */
const SAME_OPENING_MS = 60 * 60 * 1000;

async function isRecorded(
  tx: Tx,
  accountId: string,
  personId: string,
  now: Date,
): Promise<boolean> {
  const { rows } = await tx.query(
    `SELECT 1 FROM audit_entries
      WHERE entity_type = 'person' AND entity_id = $1 AND action = 'person_viewed'
        AND actor_account_id = $2 AND occurred_at > $3 LIMIT 1`,
    [personId, accountId, new Date(now.getTime() - SAME_OPENING_MS)],
  );
  return rows.length > 0;
}

/**
 * Records the opening, unless the same Administrator's opening of the person was recorded within
 * the last hour. In the transaction of the caller, or that of `recordPersonViewed`.
 */
export async function appendPersonViewed(
  tx: Tx,
  { accountId }: AccountPrincipal,
  personId: string,
  now: Date,
): Promise<void> {
  if (await isRecorded(tx, accountId, personId, now)) return;
  await appendAudit(tx, {
    occurredAt: now,
    actorAccountId: accountId,
    via: "administrator",
    action: "person_viewed",
    entityType: "person",
    entityId: personId,
    before: null,
    after: null,
  });
}

/** For a read. The caller has decided that it is an opening (`seesAsAdministrator`). */
export function recordPersonViewed(
  { transactions, clock }: Pick<Services, "transactions" | "clock">,
  principal: AccountPrincipal,
  personId: string,
): Promise<void> {
  return transactions.write("person.view", (tx) =>
    appendPersonViewed(tx, principal, personId, clock.now()),
  );
}
