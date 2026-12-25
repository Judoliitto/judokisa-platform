// How the competitor tables say an entry: the columns, the phone row and the filters that the
// public list (CompetitorList.tsx) and the organizers' list (manage/EntriesTable.tsx) share.
import { displayWeightClass } from "@judokisa/format";
import {
  Link,
  type FilterTableColumn,
  type FilterTableFilter,
  type FilterTableItem,
} from "@judokisa/ui";
import type { ReactNode } from "react";
import { useLocale, useTranslations } from "use-intl";
import {
  byBirthYear,
  byCategory,
  byClub,
  byGrade,
  byName,
  byNationality,
  clubNames,
  weightOrder,
  type CompetitorRow,
  type Participant,
} from "../lib/competitors";
import { competitorPath } from "../lib/navigation";

/** `international`: the competition's level is KV. */
export function useCompetitorCells(international: boolean) {
  const t = useTranslations("competitors");
  const locale = useLocale() === "en" ? "en" : "fi";

  // Everyone's country code shows in an international competition, otherwise only a code other
  // than FIN, after the name (BR-REG-024).
  // The name is a link when the answer gives a public page, which only the public list does
  // (features/competitor-record.md BR-REC-012).
  const fullName = ({ firstName, lastName, nationality, publicPageId }: Participant) => {
    const name = `${lastName} ${firstName}`;
    return (
      <>
        {publicPageId ? <Link href={competitorPath(locale, publicPageId)}>{name}</Link> : name}
        {!international && nationality !== "FIN" && ` (${nationality})`}
      </>
    );
  };
  const names = ({ participants }: CompetitorRow) => <Lines of={participants.map(fullName)} />;
  const grade = ({ grade: code }: Participant) => {
    const match = /^(kyu|dan)(\d+)$/.exec(code ?? "");
    if (!match) return code;
    return t(match[1] === "kyu" ? "kyu" : "dan", { number: Number(match[2]) });
  };
  const weight = (weightClass: string) =>
    weightClass === "open"
      ? t("openWeight")
      : t("weightClass", { weight: displayWeightClass(weightClass) });
  const category = ({ categoryCode, weightClass }: CompetitorRow) =>
    [categoryCode, weightClass !== null && weight(weightClass)].filter(Boolean).join(" ");
  const nationalities = ({ participants }: CompetitorRow) => [
    ...new Set(participants.map(({ nationality }) => nationality)),
  ];

  /** Name, country, club, grade, year of birth, and category with weight class. */
  function columns<Row extends CompetitorRow>(): FilterTableColumn<Row>[] {
    return [
      { key: "name", header: t("name"), isRowHeader: true, cell: names, compare: byName },
      ...(international
        ? [
            {
              key: "country",
              header: t("country"),
              cell: (row: Row) => <Lines of={nationalities(row)} />,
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
  }

  /** The two lines of a phone row. A missing grade or year is left out. */
  function item(row: CompetitorRow): FilterTableItem {
    const facts = row.participants
      .map((person) =>
        [grade(person), person.birthYear !== null && t("born", { year: String(person.birthYear) })]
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
  }

  /** The weight class and club filters; the category filter comes before them. */
  function filters<Row extends CompetitorRow>(rows: readonly Row[]): FilterTableFilter<Row>[] {
    const clubCounts = new Map<string, number>();
    for (const row of rows) {
      for (const club of clubNames(row)) clubCounts.set(club, (clubCounts.get(club) ?? 0) + 1);
    }
    return [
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
  }

  return { columns, item, filters };
}

/** One line per value: a kata pair has two. */
export function Lines({ of }: { of: readonly ReactNode[] }) {
  if (of.length === 0) return "–";
  return of.map((value, index) => (
    <span key={index} className="block wrap-break-word">
      {value}
    </span>
  ));
}
