// listUserHistory (features/admin.md BR-ADM-014): the audit entries about a person, their account
// with its federation roles, and the delegations and invitations in which they are the subject.
// What the person has done to others is not here. The values are never logged (hard rule 2).
import type { DelegationType } from "@judokisa/authz";
import { loadDelegationsAbout } from "../delegations/administered-links.ts";
import type { Database } from "../route.ts";

export interface PageKey {
  readonly occurredAt: string;
  readonly id: string;
}

interface PersonName {
  readonly id: string;
  readonly firstName: string;
  readonly lastName: string;
}

type Values = Record<string, unknown>;

export interface HistoryEntry {
  readonly id: string;
  readonly occurredAt: string;
  readonly action: string;
  readonly actor: PersonName | null;
  readonly via: string | null;
  readonly before: Values | null;
  readonly after: Values | null;
  /** Changed fields whose values are not kept (BR-ADM-007). */
  readonly fieldsWithoutValues: readonly string[];
  readonly delegation: { readonly type: DelegationType; readonly delegate: PersonName } | null;
}

const parse = (json: string | null) => (json === null ? null : (JSON.parse(json) as Values));

/** Splits off the names of the changed contact fields, which `updatePerson` keeps in `after`. */
function afterOf(json: string | null) {
  const { contactFields, ...after } = parse(json) ?? {};
  return {
    after: Object.keys(after).length > 0 ? after : null,
    fieldsWithoutValues: Array.isArray(contactFields) ? (contactFields as string[]) : [],
  };
}

/** Null when there is no such person. One entry more than the limit when others follow. */
export async function loadHistory(
  db: Database,
  personId: string,
  limit: number,
  after: PageKey | null,
): Promise<HistoryEntry[] | null> {
  const {
    rows: [subject],
  } = await db.query<{ accountId: string | null }>(
    `SELECT a.id AS "accountId" FROM persons p LEFT JOIN accounts a ON a.person_id = p.id
      WHERE p.id = $1`,
    [personId],
  );
  if (!subject) return null;
  const delegations = new Map(
    (await loadDelegationsAbout(db, personId)).map(({ id, ...delegation }) => [id, delegation]),
  );
  const { rows } = await db.query<{
    id: string;
    occurredAt: Date;
    action: string;
    entityType: string;
    entityId: string;
    via: string | null;
    before: string | null;
    after: string | null;
    actorId: string | null;
    firstName: string;
    lastName: string;
  }>(
    `SELECT e.id, e.occurred_at AS "occurredAt", e.action, e.entity_type AS "entityType",
            e.entity_id AS "entityId", e.via, e.before, e.after,
            p.id AS "actorId", p.first_name AS "firstName", p.last_name AS "lastName"
       FROM audit_entries e
       LEFT JOIN accounts a ON a.id = e.actor_account_id
       LEFT JOIN persons p ON p.id = a.person_id
      WHERE ((e.entity_type = 'person' AND e.entity_id = $1)
          OR (e.entity_type = 'account' AND e.entity_id = $2)
          OR (e.entity_type = 'delegation' AND e.entity_id = ANY($3::uuid[]))
          OR (e.entity_type = 'claim_invitation'
              AND e.entity_id IN (SELECT id FROM claim_invitations WHERE person_id = $1)))
        AND ($4::timestamptz IS NULL OR e.occurred_at < $4 OR (e.occurred_at = $4 AND e.id < $5::uuid))
      ORDER BY e.occurred_at DESC, e.id DESC
      LIMIT $6`,
    [
      personId,
      subject.accountId,
      [...delegations.keys()],
      after?.occurredAt ?? null,
      after?.id ?? null,
      limit + 1,
    ],
  );
  return rows.map((row) => ({
    id: row.id,
    occurredAt: row.occurredAt.toISOString(),
    action: row.action,
    actor:
      row.actorId === null
        ? null
        : { id: row.actorId, firstName: row.firstName, lastName: row.lastName },
    via: row.via,
    before: parse(row.before),
    ...afterOf(row.after),
    delegation: row.entityType === "delegation" ? (delegations.get(row.entityId) ?? null) : null,
  }));
}
