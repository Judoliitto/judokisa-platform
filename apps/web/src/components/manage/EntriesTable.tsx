// The organizers' list of one status (features/registration-organizers.md BR-REG-101 to 104): the
// public list's table with the flags, contact details and row actions added.
import type { ReactNode } from "react";
import {
  Button,
  FilterTable,
  type FilterTableColumn,
  type FilterTableFilter,
  type FilterTableSort,
} from "@judokisa/ui";
import { useSearchParams } from "react-router";
import { useLocale, useTranslations } from "use-intl";
import { inLocale } from "../../lib/competition";
import { byDefault, searchText } from "../../lib/competitors";
import type { ManagedCompetition } from "../../lib/manage";
import {
  FLAGS,
  byContact,
  byFlags,
  byQueue,
  entryFilterChoices,
  statusCounts,
  type CompetitionEntry,
  type EntryRow,
  type EntryStatus,
} from "../../lib/organizer-entries";
import { useCompetitorCells } from "../competitor-cells";
import { useEntryTexts } from "../registration/entry-texts";
import { EntryChips } from "./EntryChips";

export const initialSort = (status: EntryStatus): FilterTableSort => ({
  column: status === "waitlisted" ? "queue" : "category",
  direction: "ascending",
});

export interface EntryActions {
  /** The caller may change something of this entry (BR-REG-103). */
  edit: (entry: CompetitionEntry) => void;
  /** Null when the entry isn't one to promote by hand (BR-REG-104). */
  promotion: (entry: CompetitionEntry) => null | {
    isDisabled: boolean;
    reason: string | undefined;
    isPending: boolean;
    promote: () => void;
  };
}

/** An address that doesn't fit on a line breaks before its @ rather than inside a word. */
const emailText = (email: string) => {
  const at = email.lastIndexOf("@");
  return (
    <>
      {email.slice(0, at)}
      <wbr />
      {email.slice(at)}
    </>
  );
};

export function EntriesTable({
  competition,
  rows,
  entries,
  status,
  onStatus,
  canEdit,
  movable,
  selected,
  onSelect,
  selectionActions,
  actions,
}: {
  competition: ManagedCompetition;
  /** The rows of the chosen status. */
  rows: readonly EntryRow[];
  /** Every entry, for the counts per status. */
  entries: readonly CompetitionEntry[];
  status: EntryStatus;
  onStatus: (status: EntryStatus) => void;
  /** Competition Managers and Administrators; a Competition Responsible only reads. */
  canEdit: boolean;
  /** The entries that can be selected to be moved (BR-REG-115). */
  movable: ReadonlySet<string>;
  selected: ReadonlySet<string>;
  onSelect: (selected: ReadonlySet<string>) => void;
  /** What can be done with the selected entries, in their bar. */
  selectionActions: ReactNode;
  actions: EntryActions;
}) {
  const t = useTranslations("manage.competitors");
  const list = useTranslations("competitors");
  const locale = useLocale();
  const { entryName } = useEntryTexts(competition);
  const cells = useCompetitorCells(competition.level === "KV");

  const [search] = useSearchParams();

  const nameOf = (row: EntryRow) =>
    row.participants.map(({ firstName, lastName }) => `${lastName} ${firstName}`).join(" & ");
  // One person can have entries in several categories.
  const namedOf = (row: EntryRow) =>
    `${nameOf(row)}, ${entryName(row.categoryId, row.weightClass)}`;

  const contact = ({ entry }: EntryRow) => (
    <span className="block min-w-0 wrap-anywhere">
      <span className="block">{entry.contact.email ? emailText(entry.contact.email) : "–"}</span>
      {entry.contact.phone && <span className="block text-muted">{entry.contact.phone}</span>}
      <span className="block text-muted">
        {t("registeredBy", {
          name: entry.registeredBy.name,
          via: t(`via.${entry.registeredBy.via}`),
        })}
      </span>
      {/* Who may edit sees the extra values in the dialog; a reader has no dialog. */}
      {!canEdit &&
        entry.extraValues.map(({ key, value }) => {
          const field = competition.extraFields.find((each) => each.key === key);
          return (
            <span key={key} className="block text-muted">
              {t("extraValue", {
                label: field ? inLocale(field.label, locale).text : key,
                value: typeof value === "boolean" ? list(value ? "yes" : "no") : String(value),
              })}
            </span>
          );
        })}
    </span>
  );

  const buttons = (row: EntryRow): ReactNode => {
    const { entry } = row;
    const isEditable = entry.canChangeCategory || entry.canChangeContact || entry.canWithdraw;
    const promotion = actions.promotion(entry);
    if (!isEditable && !promotion) return null;
    const named = namedOf(row);
    return (
      <span data-entry={entry.id} className="flex items-start gap-2">
        {promotion && (
          <Button
            aria-label={t("promoteOf", { name: named })}
            isDisabled={promotion.isDisabled}
            disabledReason={promotion.reason}
            isPending={promotion.isPending}
            onPress={promotion.promote}
          >
            {t("promoteAction")}
          </Button>
        )}
        {isEditable && (
          <span data-action="edit">
            <Button
              variant="secondary"
              aria-label={t("editOf", { name: named })}
              onPress={() => {
                actions.edit(entry);
              }}
            >
              {t("edit")}
            </Button>
          </span>
        )}
      </span>
    );
  };

  const hasActions = canEdit && rows.some((row) => buttons(row) !== null);
  const columns: FilterTableColumn<EntryRow>[] = [
    ...(status === "waitlisted"
      ? [
          {
            key: "queue",
            header: t("queue"),
            cell: (row: EntryRow) => t("queuePosition", { position: row.entry.queuePosition ?? 0 }),
            compare: byQueue,
          },
        ]
      : []),
    ...cells.columns<EntryRow>(),
    {
      key: "flags",
      header: t("flags"),
      cell: ({ entry }) => (
        <span className="flex flex-col items-start gap-1">
          <EntryChips entry={entry} />
        </span>
      ),
      compare: byFlags,
    },
    { key: "contact", header: t("contact"), cell: contact, compare: byContact },
    ...(hasActions
      ? [
          {
            key: "actions",
            header: t("actions"),
            isHeaderHidden: true,
            noWrap: true,
            cell: buttons,
          },
        ]
      : []),
  ];

  const filters: FilterTableFilter<EntryRow>[] = [
    {
      key: "category",
      label: list("category"),
      allLabel: list("allCategories", { count: rows.length }),
      options: competition.categories.map((category) => {
        const name = inLocale(category.name, locale);
        return {
          value: category.id,
          label: list("categoryOption", {
            code: category.code,
            name: name.text,
            count: rows.filter((row) => row.categoryId === category.id).length,
          }),
          lang: name.finnishOnly ? "fi" : undefined,
        };
      }),
      matches: (row, value) => row.categoryId === value,
    },
    ...cells.filters(rows),
    {
      key: "flag",
      label: t("flags"),
      allLabel: t("allFlags"),
      options: [
        { value: "any", label: t("anyFlag") },
        ...FLAGS.flatMap((flag) => {
          const count = rows.filter(({ entry }) => entry.flags.includes(flag)).length;
          return count > 0
            ? [{ value: flag, label: t("flagOption", { flag: t(`flag.${flag}`), count }) }]
            : [];
        }),
      ],
      matches: ({ entry }, value) =>
        value === "any" ? entry.flags.length > 0 : entry.flags.some((flag) => flag === value),
    },
  ];

  return (
    <FilterTable
      caption={t("heading")}
      isDense
      rows={rows}
      rowKey={(row) => row.id}
      view={{
        label: t("status"),
        value: status,
        options: statusCounts(entries).map(({ status: value, count }) => ({
          value,
          label: t(`statusOption.${value}`, { count }),
        })),
        onChange: (value) => {
          const next = value as EntryStatus;
          onStatus(next);
          return initialSort(next);
        },
      }}
      columns={columns}
      filters={filters}
      initialChoices={entryFilterChoices(search)}
      selection={{
        selected,
        onChange: onSelect,
        isSelectable: (row) => movable.has(row.id),
        actions: selectionActions,
        labels: {
          row: (row) => t("selection.row", { name: namedOf(row) }),
          all: (count) => t("selection.all", { count }),
          bar: t("selection.bar"),
          selected: (count) => t("selection.count", { count }),
          hidden: (count) => t("selection.hidden", { count }),
          clear: t("selection.clear"),
        },
      }}
      search={{ label: list("search"), text: searchText }}
      initialSort={initialSort(status)}
      tieBreak={byDefault}
      item={(row) => {
        const hasChips = status === "waitlisted" || row.entry.flags.length > 0;
        return {
          ...cells.item(row),
          extra: (
            <span className="flex w-full flex-col gap-2 text-body">
              {hasChips && (
                <span className="flex flex-wrap gap-2">
                  <EntryChips entry={row.entry} withStatus={status === "waitlisted"} />
                </span>
              )}
              <span className="flex flex-wrap items-start justify-between gap-2">
                <span className="min-w-0 grow basis-line-part">{contact(row)}</span>
                {canEdit && buttons(row)}
              </span>
            </span>
          ),
        };
      }}
      summary={(shown, isFiltered) => {
        const bold = (chunks: ReactNode) => <b>{chunks}</b>;
        return isFiltered
          ? list.rich("countFiltered", { shown, count: rows.length, b: bold })
          : list.rich("count", { count: shown, b: bold });
      }}
      labels={{
        sort: list("sort"),
        filterAndSort: list("filterAndSort"),
        clear: list("clearFilters"),
        noMatches: rows.length === 0 ? list("empty") : list("noMatches"),
      }}
    />
  );
}
