// Which delegations count now (authorization.md §6.1, hard rule 4). Every query that decides from
// a delegation, or shows who can act for someone, takes its condition from here: a query without
// the type would give a coach a guardian's rights, and one without the age would let a guardian
// act for an adult. Outside this folder a query may read `delegations` only with the condition;
// test/delegation-queries.test.ts checks it.
import type { DelegationType } from "@judokisa/authz";
import type { Tx } from "@judokisa/db";

/** The names a query uses. Constants of the code, never input. */
interface QueryNames {
  /** Alias of the `delegations` row. */
  readonly link: string;
  /** Alias of the subject's `persons` row. */
  readonly subject: string;
  /** The parameter with today's Finnish date (`finnishToday`). */
  readonly today: `$${number}`;
}

/** SQL condition: the subject is under 18 today, or has no date of birth. */
export function isMinor(subject: string, today: `$${number}`): string {
  return `(${subject}.date_of_birth IS NULL OR ${subject}.date_of_birth + interval '18 years' > ${today}::date)`;
}

/**
 * SQL condition: the link is an effective delegation of this type today. The age comes from the
 * exact date of birth and not from `valid_until`, so a corrected date counts at once. Adding 18
 * years to 29 February gives 28 February (Q42), as `ageOn` does. Without a date of birth the
 * subject counts as a minor.
 */
export function effectiveDelegation(
  type: DelegationType,
  { link, subject, today }: QueryNames,
): string {
  const active = `${link}.type = '${type}' AND ${link}.status = 'active'`;
  const turns18 = `${subject}.date_of_birth + interval '18 years'`;
  switch (type) {
    case "guardian":
      return `(${active} AND ${isMinor(subject, today)})`;
    case "coach":
      return `(${active})`;
    case "trusted_helper":
      // Their subject is always an adult (§6.3).
      return `(${active} AND ${turns18} <= ${today}::date)`;
  }
}

/** The children whose effective guardian the person is today. */
export async function loadGuardedChildren(
  db: Tx,
  guardianId: string,
  today: string,
): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `SELECT c.id
       FROM delegations d JOIN persons c ON c.id = d.subject_person_id
      WHERE d.delegate_person_id = $1
        AND ${effectiveDelegation("guardian", { link: "d", subject: "c", today: "$2" })}
      ORDER BY c.id`,
    [guardianId, today],
  );
  return rows.map(({ id }) => id);
}

/** The children's effective guardians today, the link that became effective first first (Q119). */
export async function loadGuardianLinks(db: Tx, childIds: readonly string[], today: string) {
  const { rows } = await db.query<{ childId: string; guardianId: string }>(
    `SELECT d.subject_person_id AS "childId", d.delegate_person_id AS "guardianId"
       FROM delegations d JOIN persons c ON c.id = d.subject_person_id
      WHERE d.subject_person_id = ANY($1::uuid[])
        AND ${effectiveDelegation("guardian", { link: "d", subject: "c", today: "$2" })}
      ORDER BY COALESCE(d.approved_at, d.requested_at), d.id`,
    [childIds, today],
  );
  return rows;
}

/**
 * Whether the person is the child's effective guardian today. For checking again inside a write
 * transaction, and for someone who is not the caller, such as the inviter of a claim invitation
 * (Q138). The caller's own rights come from the authorization layer.
 */
export async function isEffectiveGuardian(
  db: Tx,
  guardianId: string,
  childId: string,
  today: string,
): Promise<boolean> {
  const links = await loadGuardianLinks(db, [childId], today);
  return links.some((link) => link.guardianId === guardianId);
}
