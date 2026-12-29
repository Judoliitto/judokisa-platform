// Recording that an Administrator got a person's details (features/admin.md BR-ADM-004, BR-ADM-018). Call it
// after the details are read and before they are answered: when the entry can't be written, the
// request fails and no details leave. Two IDs and the time, never a value. Every operation that
// returns the details records them here, so all of them share the one-hour limit.
import { isAdministratorOver, type AccountPrincipal, type Principal } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";
import { appendAudits } from "../audit.ts";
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

/** The caller with every right except those of the Administrator role. */
export const withoutAdministrator = (principal: AccountPrincipal): AccountPrincipal => ({
  ...principal,
  federationRoles: principal.federationRoles.filter((role) => role !== "administrator"),
});

/** What an opening is about. A list of people is about their competition or club (BR-ADM-018). */
const ACTIONS = {
  person: "person_viewed",
  competition: "person_list_viewed",
  club: "person_list_viewed",
} as const;
export type Opened = keyof typeof ACTIONS;

/** An Administrator's openings of the same record within this time are one entry, counted from it. */
const SAME_OPENING_MS = 60 * 60 * 1000;

/**
 * Records the opening of each record, unless the same Administrator's opening of it was recorded
 * within the last hour. In the transaction of the caller, or that of `recordOpenings`.
 */
export async function appendOpenings(
  tx: Tx,
  { accountId }: AccountPrincipal,
  opened: Opened,
  ids: readonly string[],
  now: Date,
): Promise<void> {
  if (!ids.length) return;
  const action = ACTIONS[opened];
  const { rows } = await tx.query<{ id: string }>(
    `SELECT entity_id AS id FROM audit_entries
      WHERE entity_type = $1 AND entity_id = ANY($2::uuid[]) AND action = $3
        AND actor_account_id = $4 AND occurred_at > $5`,
    [opened, ids, action, accountId, new Date(now.getTime() - SAME_OPENING_MS)],
  );
  const recorded = new Set(rows.map(({ id }) => id));
  const missing = [...new Set(ids)].filter((id) => !recorded.has(id));
  if (!missing.length) return;
  await appendAudits(
    tx,
    missing.map((entityId) => ({
      occurredAt: now,
      actorAccountId: accountId,
      via: "administrator",
      action,
      entityType: opened,
      entityId,
      before: null,
      after: null,
    })),
  );
}

/** For a read. The caller has decided that it is an opening. */
export async function recordOpenings(
  { transactions, clock }: Pick<Services, "transactions" | "clock">,
  principal: AccountPrincipal,
  opened: Opened,
  ids: readonly string[],
): Promise<void> {
  if (!ids.length) return;
  await transactions.write("person.view", (tx) =>
    appendOpenings(tx, principal, opened, ids, clock.now()),
  );
}

/** For a read of one person, when `seesAsAdministrator`. */
export const recordPersonViewed = (
  services: Pick<Services, "transactions" | "clock">,
  principal: AccountPrincipal,
  personId: string,
): Promise<void> => recordOpenings(services, principal, "person", [personId]);
