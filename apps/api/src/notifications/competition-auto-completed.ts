// NTF-CMP-004: the nightly job completed a competition (features/competitions.md BR-CMP-022). Its
// Competition Managers, as they are when it is sent (BR-NTF-009).
import type { NotificationDefinition } from "./definition.ts";
import { day } from "./day.ts";
import type { EventOf } from "./events.ts";

export interface CompletionFacts {
  readonly competitionName: string;
  /** ISO date. */
  readonly endsOn: string;
}

export const competitionAutoCompleted: NotificationDefinition<
  EventOf<"competitionAutoCompleted">,
  CompletionFacts
> = {
  recipients: async (tx, { competitionId }) => {
    const { rows } = await tx.query<{ account_id: string }>(
      `SELECT a.id AS account_id
         FROM competition_staff s
         JOIN accounts a ON a.id = s.account_id AND a.status = 'active'
        WHERE s.competition_id = $1 AND s.role = 'competition_manager' AND s.removed_at IS NULL`,
      [competitionId],
    );
    return rows.map((row) => ({
      recipient: { kind: "account", accountId: row.account_id },
      records: { competitionId: [competitionId] },
    }));
  },
  tellsEntrySide: false,
  facts: async (tx, records) => {
    const { rows } = await tx.query<{ name: string; ends_on: string }>(
      "SELECT name, ends_on::text AS ends_on FROM competitions WHERE id = $1",
      [records.competitionId?.[0]],
    );
    if (!rows[0]) throw new Error("competitionAutoCompleted: competition not found");
    return { competitionName: rows[0].name, endsOn: rows[0].ends_on };
  },
  templates: {
    fi: ({ competitionName, endsOn }) => ({
      subject: `Kilpailu on merkitty päättyneeksi: ${competitionName}`,
      text: `Kilpailu ${competitionName} päättyi ${day(endsOn, "fi-FI")}, eikä sitä ollut merkitty päättyneeksi, joten Judokisa merkitsi sen automaattisesti.\n\nVoit edelleen korjata tietoja ja vaihtaa videolinkit tallenteisiin.`,
    }),
    en: ({ competitionName, endsOn }) => ({
      subject: `Competition marked as completed: ${competitionName}`,
      text: `${competitionName} ended on ${day(endsOn, "en-GB")} and nobody had marked it as completed, so Judokisa did it automatically.\n\nYou can still correct its details and replace video links with recordings.`,
    }),
  },
};
