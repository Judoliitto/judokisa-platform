// NTF-CMP-001: a published competition was cancelled (features/notifications.md). Entry
// contacts and the competition's staff; referees are added by the referee feature.
import type { Tx } from "@judokisa/db";
import { ageOn } from "../principal.ts";
import type { Found, NotificationDefinition } from "./definition.ts";
import type { EventOf } from "./events.ts";

export interface CancellationFacts {
  readonly competitionName: string;
  /** ISO date. */
  readonly startsOn: string;
  readonly reasonFi: string;
  readonly reasonEn: string | null;
}

// BR-CMP-021: entries keep their status on cancellation, so these are the ones affected.
const AFFECTED = "e.competition_id = $1 AND e.status IN ('registered', 'waitlisted')";

/** An account and, where the recipient is one, the entry that concerns it. */
type AccountRow = { account_id: string; entry_id: string | null; email: string | null };
type MinorRow = AccountRow & { birth: string | null };

async function recipients(
  tx: Tx,
  { competitionId }: EventOf<"NTF-CMP-001">,
  today: string,
): Promise<Found[]> {
  const contacts = await tx.query<{ id: string; contact_email: string }>(
    `SELECT e.id, e.contact_email FROM entries e
      WHERE ${AFFECTED} AND e.contact_email IS NOT NULL ORDER BY e.id`,
    [competitionId],
  );
  // BR-NTF-005. The minors who have an account themselves.
  const own = await tx.query<MinorRow>(
    `SELECT a.id AS account_id, e.id AS entry_id, i.email, c.date_of_birth::text AS birth
       FROM entries e
       JOIN entry_participants ep ON ep.entry_id = e.id
       JOIN persons c ON c.id = ep.person_id
       JOIN accounts a ON a.person_id = c.id AND a.status = 'active'
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE ${AFFECTED}`,
    [competitionId],
  );
  // BR-NTF-005. The effective guardians of minors (status active and under 18 today).
  const guardians = await tx.query<MinorRow>(
    `SELECT a.id AS account_id, e.id AS entry_id, i.email, c.date_of_birth::text AS birth
       FROM entries e
       JOIN entry_participants ep ON ep.entry_id = e.id
       JOIN persons c ON c.id = ep.person_id
       JOIN guardian_delegations d ON d.child_person_id = c.id AND d.status = 'active'
       JOIN accounts a ON a.person_id = d.guardian_person_id AND a.status = 'active'
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE ${AFFECTED}`,
    [competitionId],
  );
  // BR-NTF-005. The Club Representative who registered a minor, while they still represent a
  // club where the minor is a confirmed member (BR-AUTH-021). Club blocks are not built yet.
  const representatives = await tx.query<MinorRow>(
    `SELECT a.id AS account_id, e.id AS entry_id, i.email, c.date_of_birth::text AS birth
       FROM entries e
       JOIN entry_participants ep ON ep.entry_id = e.id
       JOIN persons c ON c.id = ep.person_id
       JOIN accounts a ON a.id = e.registered_by_account_id AND a.status = 'active'
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE ${AFFECTED} AND e.registered_via = 'club_representative'
        AND EXISTS (
          SELECT 1 FROM club_memberships r
            JOIN club_memberships m ON m.club_id = r.club_id
           WHERE r.person_id = a.person_id AND r.status = 'confirmed' AND r.representative
             AND m.person_id = c.id AND m.status = 'confirmed')`,
    [competitionId],
  );
  const staff = await tx.query<AccountRow>(
    `SELECT a.id AS account_id, NULL AS entry_id, i.email
       FROM competition_staff s
       JOIN accounts a ON a.id = s.account_id AND a.status = 'active'
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE s.competition_id = $1 AND s.removed_at IS NULL`,
    [competitionId],
  );

  // An unknown date of birth counts as a minor.
  const minor = (row: MinorRow) => (ageOn(row.birth, today) ?? 0) < 18;
  const accounts: AccountRow[] = [
    ...own.rows.filter(minor),
    ...guardians.rows.filter(minor),
    ...representatives.rows.filter(minor),
    ...staff.rows,
  ];

  const records = (entryId: string | null) => ({
    competitionId: [competitionId],
    ...(entryId ? { entryId: [entryId] } : {}),
  });
  const found: Found[] = accounts.map((row) => ({
    recipient: { kind: "account", accountId: row.account_id },
    records: records(row.entry_id),
  }));

  // BR-NTF-003. Entry contacts with the same address are one recipient, and a contact whose
  // address is that of an account above is that account. Addresses never leave this function.
  const byAddress = new Map<string, Found["recipient"]>(
    accounts.flatMap((row) =>
      row.email
        ? [[row.email.toLowerCase(), { kind: "account", accountId: row.account_id }] as const]
        : [],
    ),
  );
  for (const contact of contacts.rows) {
    const address = contact.contact_email.toLowerCase();
    let recipient = byAddress.get(address);
    if (!recipient) {
      recipient = { kind: "entry_contact", entryId: contact.id };
      byAddress.set(address, recipient);
    }
    found.push({ recipient, records: records(contact.id) });
  }
  return found;
}

/** Finnish dates are D.M.YYYY (§4.15). */
const day = (iso: string, locale: "fi-FI" | "en-GB") =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: locale === "fi-FI" ? "short" : "long",
    timeZone: "UTC",
  }).format(new Date(iso));

export const competitionCancelled: NotificationDefinition<
  EventOf<"NTF-CMP-001">,
  CancellationFacts
> = {
  recipients,
  facts: async (tx, records) => {
    const { rows } = await tx.query<{
      name: string;
      starts_on: string;
      reason_fi: string;
      reason_en: string | null;
    }>(
      `SELECT name, starts_on::text AS starts_on, cancellation_reason_fi AS reason_fi,
              cancellation_reason_en AS reason_en
         FROM competitions WHERE id = $1`,
      [records.competitionId?.[0]],
    );
    if (!rows[0]) throw new Error("NTF-CMP-001: competition not found");
    return {
      competitionName: rows[0].name,
      startsOn: rows[0].starts_on,
      reasonFi: rows[0].reason_fi,
      reasonEn: rows[0].reason_en,
    };
  },
  templates: {
    fi: (facts) => ({
      subject: `Kilpailu on peruttu: ${facts.competitionName}`,
      text: `Kilpailu ${facts.competitionName} (${day(facts.startsOn, "fi-FI")}) on peruttu.\n\nSyy: ${facts.reasonFi}`,
    }),
    en: (facts) => ({
      subject: `Competition cancelled: ${facts.competitionName}`,
      text: `${facts.competitionName} (${day(facts.startsOn, "en-GB")}) has been cancelled.\n\nReason: ${facts.reasonEn ?? facts.reasonFi}`,
    }),
  },
};
