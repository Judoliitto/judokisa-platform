// NTF-CMP-001: a published competition was cancelled (features/notifications.md). Entry
// contacts and the competition's staff; referees are added by the referee feature.
import type { Tx } from "@judokisa/db";
import { day } from "./day.ts";
import type { Found, NotificationDefinition } from "./definition.ts";
import type { EventOf } from "./events.ts";
import { guardians, participants, registrants, withContacts } from "./recipients.ts";

export interface CancellationFacts {
  readonly competitionName: string;
  /** ISO date. */
  readonly startsOn: string;
  readonly reasonFi: string;
  readonly reasonEn: string | null;
}

async function recipients(
  tx: Tx,
  { competitionId }: EventOf<"competitionCancelled">,
  today: string,
): Promise<Found[]> {
  // BR-CMP-021: entries keep their status on cancellation, so these are the ones affected.
  const { rows: entries } = await tx.query<{ id: string }>(
    `SELECT id FROM entries
      WHERE competition_id = $1 AND status IN ('registered', 'waitlisted')`,
    [competitionId],
  );
  const entryIds = entries.map((entry) => entry.id);
  const { rows: staff } = await tx.query<{ account_id: string; email: string | null }>(
    `SELECT a.id AS account_id, i.email
       FROM competition_staff s
       JOIN accounts a ON a.id = s.account_id AND a.status = 'active'
       LEFT JOIN local_identities i ON i.id = a.local_subject
      WHERE s.competition_id = $1 AND s.removed_at IS NULL`,
    [competitionId],
  );
  // BR-NTF-005: for a minor also the minor, their guardians and the Club Representative who
  // registered them, while they still represent the minor (BR-AUTH-021).
  const accounts = [
    ...(await participants(tx, entryIds, today)).filter((row) => row.minor),
    ...(await guardians(tx, entryIds, today)),
    ...(await registrants(tx, entryIds, today)).filter(
      (row) => row.minor && row.represents && row.registered_via === "club_representative",
    ),
    ...staff.map((row) => ({ ...row, entry_id: null })),
  ];

  return (await withContacts(tx, entryIds, accounts)).map(({ recipient, entryId }) => ({
    recipient,
    records: { competitionId: [competitionId], ...(entryId ? { entryId: [entryId] } : {}) },
  }));
}

export const competitionCancelled: NotificationDefinition<
  EventOf<"competitionCancelled">,
  CancellationFacts
> = {
  recipients,
  tellsEntrySide: true,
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
    if (!rows[0]) throw new Error("competitionCancelled: competition not found");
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
