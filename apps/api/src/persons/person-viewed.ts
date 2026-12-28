// Recording that an Administrator got a person's details (features/admin.md BR-ADM-004). Call it
// after the details are read and before they are answered: when the entry can't be written, the
// request fails and no details leave. Two IDs and the time, never a value.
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

/** In a transaction that also decides whether the opening needs an entry. */
export function appendPersonViewed(
  tx: Tx,
  { accountId }: AccountPrincipal,
  personId: string,
  now: Date,
): Promise<void> {
  return appendAudit(tx, {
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

/** For a read. The caller has decided that the opening is recorded. */
export function recordPersonViewed(
  { transactions, clock }: Pick<Services, "transactions" | "clock">,
  principal: AccountPrincipal,
  personId: string,
): Promise<void> {
  return transactions.write("person.view", (tx) =>
    appendPersonViewed(tx, principal, personId, clock.now()),
  );
}
