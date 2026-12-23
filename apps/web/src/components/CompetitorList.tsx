import type { components } from "@judokisa/api-client";
import { FilterTable, type FilterTableColumn, type FilterTableFilter } from "@judokisa/ui";
import { useMemo } from "react";
import { useLocale, useTranslations } from "use-intl";
import { inLocale, type CompetitionOverview } from "../lib/competition";
import {
  byBirthYear,
  byCategory,
  byClub,
  byDefault,
  byGrade,
  byName,
  byNationality,
  clubNames,
  competitorRows,
  searchText,
  weightOrder,
  type CompetitorRow,
  type Participant,
} from "../lib/competitors";

// The public competitor list (BR-REG-024): one table of the registered entries with filters and
// sorting, and the registered and waitlisted count of every category in the category filter.
// Waitlisted entries are a number, never names.

type List = components["schemas"]["PublicCompetitorList"];
type Level = CompetitionOverview["level"];

export function CompetitorList({ list, level }: { list: List; level: Level }) {
  const t = useTranslations("competitors");
  const locale = useLocale();
  const rows = useMemo(() => competitorRows(list), [list]);

  if (list.registeredCount === 0 && list.waitlistedCount === 0) {
    return <p className="text-muted">{t("empty")}</p>;
  }

  // Everyone's country code shows in an international competition (level KV), otherwise only a
  // code other than FIN, after the name (BR-REG-024).
  const international = level === "KV";
  const fullName = ({ firstName, lastName, nationality }: Participant) =>
    `${lastName} ${firstName}` +
    (!international && nationality !== "FIN" ? ` (${nationality})` : "");
  const names = ({ participants }: CompetitorRow) => <Lines of={participants.map(fullName)} />;
  const grade = ({ grade: code }: Participant) => {
    const match = /^(kyu|dan)(\d+)$/.exec(code ?? "");
    if (!match) return code;
    return t(match[1] === "kyu" ? "kyu" : "dan", { number: Number(match[2]) });
  };
  const weight = (weightClass: string) =>
    weightClass === "open"
      ? t("openWeight")
      : t("weightClass", { weight: weightClass.replace("-", "−") });
  const category = ({ categoryCode, weightClass }: CompetitorRow) =>
    [categoryCode, weightClass !== null && weight(weightClass)].filter(Boolean).join(" ");
  const nationalities = ({ participants }: CompetitorRow) => [
    ...new Set(participants.map(({ nationality }) => nationality)),
  ];

  const columns: FilterTableColumn<CompetitorRow>[] = [
    { key: "name", header: t("name"), isRowHeader: true, cell: names, compare: byName },
    ...(international
      ? [
          {
            key: "country",
            header: t("country"),
            cell: (row: CompetitorRow) => <Lines of={nationalities(row)} />,
            compare: byNationality,
          },
        ]
      : []),
    {
      key: "club",
      header: t("club"),
      cell: (row) => <Lines of={clubNames(row)} />,
      compare: byClub,
    },
    {
      key: "grade",
      header: t("grade"),
      noWrap: true,
      cell: (row) => <Lines of={row.participants.map((person) => grade(person) ?? "–")} />,
      compare: byGrade,
    },
    {
      key: "birthYear",
      header: t("birthYear"),
      cell: (row) => <Lines of={row.participants.map(({ birthYear }) => birthYear ?? "–")} />,
      compare: byBirthYear,
    },
    {
      key: "category",
      header: t("categoryAndWeight"),
      noWrap: true,
      cell: (row) => <span className="font-bold">{category(row)}</span>,
      compare: byCategory,
    },
  ];

  const clubCounts = new Map<string, number>();
  for (const row of rows) {
    for (const club of clubNames(row)) clubCounts.set(club, (clubCounts.get(club) ?? 0) + 1);
  }
  const filters: FilterTableFilter<CompetitorRow>[] = [
    {
      key: "category",
      label: t("category"),
      allLabel: t("allCategories", { count: rows.length }),
      options: list.categories.map((item) => {
        const name = inLocale(item.name, locale);
        const values = {
          code: item.code,
          name: name.text,
          count: item.registeredCount,
          waitlisted: item.waitlistedCount,
        };
        return {
          value: item.categoryId,
          label:
            item.waitlistedCount > 0
              ? t("categoryOptionWaitlisted", values)
              : t("categoryOption", values),
          lang: name.finnishOnly ? "fi" : undefined,
        };
      }),
      matches: (row, value) => row.categoryId === value,
    },
    {
      key: "weight",
      label: t("weight"),
      allLabel: t("allWeights"),
      // The weight classes that have competitors, in the chosen category or in any.
      options: (chosen) =>
        [
          ...new Set(
            rows.flatMap((row) =>
              row.weightClass !== null &&
              (!chosen["category"] || row.categoryId === chosen["category"])
                ? [row.weightClass]
                : [],
            ),
          ),
        ]
          .sort((a, b) => weightOrder(a) - weightOrder(b))
          .map((value) => ({ value, label: weight(value) })),
      matches: (row, value) => row.weightClass === value,
    },
    {
      key: "club",
      label: t("club"),
      allLabel: t("allClubs"),
      options: [...clubCounts]
        .sort(([a], [b]) => a.localeCompare(b, "fi"))
        .map(([club, count]) => ({ value: club, label: t("clubOption", { club, count }) })),
      matches: (row, value) => clubNames(row).includes(value),
    },
  ];

  return (
    <FilterTable
      caption={t("heading")}
      rows={rows}
      rowKey={(row) => row.id}
      columns={columns}
      filters={filters}
      search={{ label: t("search"), text: searchText }}
      initialSort={{ column: "category", direction: "ascending" }}
      tieBreak={byDefault}
      item={(row) => {
        // A missing grade or year is left out on the phone.
        const facts = row.participants
          .map((person) =>
            [
              grade(person),
              person.birthYear !== null && t("born", { year: String(person.birthYear) }),
            ]
              .filter(Boolean)
              .join(" · "),
          )
          .filter(Boolean);
        return {
          title: names(row),
          titleEnd: category(row),
          detail: [international && nationalities(row).join(", "), clubNames(row).join(", ")]
            .filter(Boolean)
            .join(" · "),
          detailEnd: facts.length > 0 && <Lines of={facts} />,
        };
      }}
      summary={(shown, isFiltered, chosen) => {
        const bold = (chunks: React.ReactNode) => <b>{chunks}</b>;
        const waitlisted =
          list.categories.find(({ categoryId }) => categoryId === chosen["category"])
            ?.waitlistedCount ?? 0;
        if (!isFiltered) return t.rich("count", { count: shown, b: bold });
        return (
          <>
            {t.rich("countFiltered", { shown, count: rows.length, b: bold })}
            {waitlisted > 0 && ` · ${t("categoryWaitlisted", { count: waitlisted })}`}
          </>
        );
      }}
      labels={{
        sort: t("sort"),
        filterAndSort: t("filterAndSort"),
        clear: t("clearFilters"),
        noMatches: rows.length === 0 ? t("empty") : t("noMatches"),
      }}
    />
  );
}

/** One line per value: a kata pair has two. */
function Lines({ of }: { of: readonly (string | number)[] }) {
  if (of.length === 0) return "–";
  return of.map((value, index) => (
    <span key={index} className="block wrap-anywhere hyphens-auto">
      {value}
    </span>
  ));
}
