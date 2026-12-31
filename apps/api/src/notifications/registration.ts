// NTF-REG-001, NTF-REG-003 and NTF-REG-004: entries were created, changed, withdrawn or
// promoted (features/notifications.md). NTF-REG-002, waitlisted, is a status in NTF-REG-001.
import type { Tx } from "@judokisa/db";
import { displayWeightClass } from "@judokisa/format";
import { day } from "./day.ts";
import type { Found, NotificationDefinition } from "./definition.ts";
import type { EventOf } from "./events.ts";
import type { Language, RecordRefs } from "./message.ts";
import { registrantSideAndContacts, type EntryRecipient } from "./recipients.ts";

export interface EntryFacts {
  readonly names: string;
  readonly category: Readonly<Record<Language, string>>;
  readonly weightClass: string | null;
  readonly status: string;
  /** The class it was moved from. */
  readonly from?: { readonly categoryCode: string; readonly weightClass: string | null };
}

export interface RegistrationFacts {
  readonly competitionName: string;
  /** ISO date. */
  readonly startsOn: string;
  /** By the kind of record in the message. */
  readonly entries: Readonly<Record<string, readonly EntryFacts[]>>;
}

const found = (rows: readonly EntryRecipient[], kind: string): Found[] =>
  rows.map(({ recipient, entryId }) => ({
    recipient,
    records: { [kind]: entryId ? [entryId] : [] },
  }));

async function facts(
  tx: Tx,
  records: RecordRefs,
  event: EventOf<"entriesChanged" | "entriesPromoted" | "entriesWithdrawnLate">,
): Promise<RegistrationFacts> {
  const movedFrom = new Map(
    (event.id === "entriesChanged" ? (event.moved ?? []) : []).flatMap(
      ({ entryIds, categoryCode, weightClass }) =>
        entryIds.map((entryId) => [entryId, { categoryCode, weightClass }] as const),
    ),
  );
  const { rows } = await tx.query<{
    id: string;
    status: string;
    weight_class: string | null;
    category_fi: string;
    category_en: string | null;
    names: string;
    competition_name: string;
    starts_on: string;
  }>(
    `SELECT e.id, e.status, e.weight_class, k.code || ' ' || k.name_fi AS category_fi,
            k.code || ' ' || k.name_en AS category_en, c.name AS competition_name,
            c.starts_on::text AS starts_on,
            (SELECT string_agg(p.first_name || ' ' || p.last_name, ' / ' ORDER BY ep.position)
               FROM entry_participants ep JOIN persons p ON p.id = ep.person_id
              WHERE ep.entry_id = e.id) AS names
       FROM entries e
       JOIN categories k ON k.id = e.category_id
       JOIN competitions c ON c.id = e.competition_id
      WHERE e.id = ANY($1::uuid[])`,
    [Object.values(records).flat()],
  );
  if (!rows[0]) throw new Error("Notification: entries not found");
  const byId = new Map(
    rows.map((row): [string, EntryFacts] => {
      const from = movedFrom.get(row.id);
      const entry = {
        names: row.names,
        category: { fi: row.category_fi, en: row.category_en ?? row.category_fi },
        weightClass: row.weight_class,
        status: row.status,
      };
      return [row.id, from ? { ...entry, from } : entry];
    }),
  );
  return {
    competitionName: rows[0].competition_name,
    startsOn: rows[0].starts_on,
    entries: Object.fromEntries(
      Object.entries(records).map(([kind, ids]) => [
        kind,
        ids.flatMap((entryId) => byId.get(entryId) ?? []),
      ]),
    ),
  };
}

const statuses: Readonly<Record<Language, Readonly<Record<string, string>>>> = {
  fi: {
    registered: "ilmoitettu",
    waitlisted: "jonossa",
    pending_confirmation: "odottaa vahvistusta",
    withdrawn: "peruttu",
    removed: "poistettu",
  },
  en: {
    registered: "registered",
    waitlisted: "on the waiting list",
    pending_confirmation: "waiting for confirmation",
    withdrawn: "withdrawn",
    removed: "removed",
  },
};

const before: Readonly<Record<Language, string>> = { fi: "aiemmin", en: "previously" };
const weight = (weightClass: string | null) =>
  weightClass ? [`${displayWeightClass(weightClass)} kg`] : [];

/**
 * One line per entry, e.g. "- Iida Lehtinen, T15 U15 tytöt, -44 kg: ilmoitettu". A moved one ends
 * with "(aiemmin T13, -44 kg)".
 */
const lines = (
  { entries }: RegistrationFacts,
  kind: string,
  language: Language,
  withStatus = false,
) =>
  (entries[kind] ?? [])
    .map(({ names, category, weightClass, status, from }) => {
      const parts = [names, category[language], ...weight(weightClass)];
      const old = from && [from.categoryCode, ...weight(from.weightClass)].join(", ");
      const suffix = withStatus ? `: ${statuses[language][status] ?? status}` : "";
      return `- ${parts.join(", ")}${suffix}${old ? ` (${before[language]} ${old})` : ""}`;
    })
    .join("\n");

/** The lists of NTF-REG-001 that have entries, each under its heading. */
const summary = (
  facts: RegistrationFacts,
  language: Language,
  headings: { created: string; changed: string; moved: string; withdrawn: string },
) =>
  [
    { heading: headings.created, list: lines(facts, "createdEntryId", language, true) },
    { heading: headings.changed, list: lines(facts, "changedEntryId", language, true) },
    { heading: headings.moved, list: lines(facts, "movedEntryId", language, true) },
    { heading: headings.withdrawn, list: lines(facts, "withdrawnEntryId", language) },
  ]
    .filter(({ list }) => list)
    .map(({ heading, list }) => `${heading}:\n${list}`)
    .join("\n\n");

export const entriesChanged: NotificationDefinition<
  EventOf<"entriesChanged">,
  RegistrationFacts
> = {
  recipients: async (tx, { created = [], changed = [], withdrawn = [], moved = [] }, today) => {
    const movedIds = moved.flatMap(({ entryIds }) => entryIds);
    const entryIds = [...created, ...changed, ...movedIds, ...withdrawn];
    const rows = await registrantSideAndContacts(tx, entryIds, today);
    const of = (ids: readonly string[]) => rows.filter((row) => ids.includes(row.entryId ?? ""));
    return [
      ...found(of(created), "createdEntryId"),
      ...found(of(changed), "changedEntryId"),
      ...found(of(movedIds), "movedEntryId"),
      ...found(of(withdrawn), "withdrawnEntryId"),
    ];
  },
  tellsEntrySide: true,
  facts,
  templates: {
    fi: (facts) => ({
      subject: `Ilmoittautumiset: ${facts.competitionName}`,
      text: `Kilpailu ${facts.competitionName} (${day(facts.startsOn, "fi-FI")})\n\n${summary(facts, "fi", { created: "Uudet ilmoittautumiset", changed: "Muutetut ilmoittautumiset", moved: "Siirretty toiseen luokkaan", withdrawn: "Perutut ilmoittautumiset" })}`,
    }),
    en: (facts) => ({
      subject: `Registrations: ${facts.competitionName}`,
      text: `${facts.competitionName} (${day(facts.startsOn, "en-GB")})\n\n${summary(facts, "en", { created: "New registrations", changed: "Changed registrations", moved: "Moved to another class", withdrawn: "Withdrawn registrations" })}`,
    }),
  },
};

export const entriesPromoted: NotificationDefinition<
  EventOf<"entriesPromoted">,
  RegistrationFacts
> = {
  recipients: async (tx, { entryIds }, today) =>
    found(await registrantSideAndContacts(tx, entryIds, today), "entryId"),
  tellsEntrySide: true,
  facts,
  templates: {
    fi: (facts) => ({
      subject: `Paikka jonotuslistalta: ${facts.competitionName}`,
      text: `Jonotuslistalta on saatu paikka kilpailuun ${facts.competitionName} (${day(facts.startsOn, "fi-FI")}):\n\n${lines(facts, "entryId", "fi")}`,
    }),
    en: (facts) => ({
      subject: `Place from the waiting list: ${facts.competitionName}`,
      text: `Moved from the waiting list into ${facts.competitionName} (${day(facts.startsOn, "en-GB")}):\n\n${lines(facts, "entryId", "en")}`,
    }),
  },
};

export const entriesWithdrawnLate: NotificationDefinition<
  EventOf<"entriesWithdrawnLate">,
  RegistrationFacts
> = {
  recipients: async (tx, { entryIds }) => {
    const { rows } = await tx.query<{ account_id: string; entry_id: string }>(
      `SELECT a.id AS account_id, e.id AS entry_id
         FROM entries e
         JOIN competition_staff s ON s.competition_id = e.competition_id
          AND s.role = 'competition_manager' AND s.removed_at IS NULL
         JOIN accounts a ON a.id = s.account_id AND a.status = 'active'
        WHERE e.id = ANY($1::uuid[])`,
      [entryIds],
    );
    return rows.map((row) => ({
      recipient: { kind: "account", accountId: row.account_id },
      records: { entryId: [row.entry_id] },
    }));
  },
  tellsEntrySide: false,
  facts,
  templates: {
    fi: (facts) => ({
      subject: `Peruminen ilmoittautumisajan jälkeen: ${facts.competitionName}`,
      text: `Kilpailusta ${facts.competitionName} (${day(facts.startsOn, "fi-FI")}) on peruttu ilmoittautumisajan päätyttyä:\n\n${lines(facts, "entryId", "fi")}`,
    }),
    en: (facts) => ({
      subject: `Withdrawal after registration closed: ${facts.competitionName}`,
      text: `Withdrawn from ${facts.competitionName} (${day(facts.startsOn, "en-GB")}) after registration closed:\n\n${lines(facts, "entryId", "en")}`,
    }),
  },
};
