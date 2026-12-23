// The filterable table (design-system.md §5) in the catalogue at /_dev/ui.
// People and clubs from sample-data.md.
import { FilterTable } from "@judokisa/ui";
import { useTranslations } from "use-intl";

const ROWS = [
  { name: "Lehtinen Eetu", club: "Vantaan Jukara", category: "P11 −30 kg" },
  { name: "Lehtinen Iida", club: "Vantaan Jukara", category: "T15 −44 kg" },
  { name: "Lindqvist Sofia", club: "Tampereen Judo", category: "T15 −48 kg" },
];
type Row = (typeof ROWS)[number];

const compare = (key: keyof Row) => (a: Row, b: Row) => a[key].localeCompare(b[key], "fi");

export function DevUiF2() {
  const t = useTranslations("competitors");
  return (
    <FilterTable<Row>
      caption={t("heading")}
      rows={ROWS}
      rowKey={(row) => row.name}
      columns={[
        {
          key: "name",
          header: t("name"),
          isRowHeader: true,
          cell: (row) => row.name,
          compare: compare("name"),
        },
        { key: "club", header: t("club"), cell: (row) => row.club, compare: compare("club") },
        {
          key: "category",
          header: t("categoryAndWeight"),
          noWrap: true,
          cell: (row) => row.category,
          compare: compare("category"),
        },
      ]}
      item={(row) => ({ title: row.name, titleEnd: row.category, detail: row.club })}
      filters={[
        {
          key: "club",
          label: t("club"),
          allLabel: t("allClubs"),
          options: [...new Set(ROWS.map((row) => row.club))].map((club) => ({
            value: club,
            label: club,
          })),
          matches: (row, value) => row.club === value,
        },
      ]}
      search={{ label: t("search"), text: (row) => row.name }}
      initialSort={{ column: "category", direction: "ascending" }}
      tieBreak={compare("name")}
      summary={(shown) =>
        t.rich("count", { count: shown, b: (chunks: React.ReactNode) => <b>{chunks}</b> })
      }
      labels={{
        sort: t("sort"),
        filterAndSort: t("filterAndSort"),
        clear: t("clearFilters"),
        noMatches: t("noMatches"),
      }}
    />
  );
}
