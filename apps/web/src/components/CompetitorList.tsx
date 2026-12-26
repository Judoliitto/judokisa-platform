import type { components } from "@judokisa/api-client";
import { FilterTable, type FilterTableFilter, type FilterTableState } from "@judokisa/ui";
import { useCallback, useMemo } from "react";
import { useLocale, useTranslations } from "use-intl";
import { inLocale, type CompetitionOverview } from "../lib/competition";
import { useViewKey } from "../lib/came-from";
import { byDefault, competitorRows, searchText, type CompetitorRow } from "../lib/competitors";
import { useCompetitorCells } from "./competitor-cells";

// The public competitor list (BR-REG-024): one table of the registered entries with filters and
// sorting, and the registered and waitlisted count of every category in the category filter.
// Waitlisted entries are a number, never names.

type List = components["schemas"]["PublicCompetitorList"];
type Level = CompetitionOverview["level"];

/** The reader's filters, by history entry, so that Back to the list keeps them. */
const tableStates = new Map<string, FilterTableState>();

export function CompetitorList({ list, level }: { list: List; level: Level }) {
  const t = useTranslations("competitors");
  const locale = useLocale();
  const rows = useMemo(() => competitorRows(list), [list]);
  const cells = useCompetitorCells(level === "KV");
  const viewKey = useViewKey();
  const remember = useCallback(
    (state: FilterTableState) => {
      tableStates.set(viewKey, state);
    },
    [viewKey],
  );

  if (list.registeredCount === 0 && list.waitlistedCount === 0) {
    return <p className="text-muted">{t("empty")}</p>;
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
    ...cells.filters(rows),
  ];

  return (
    <FilterTable
      initialState={tableStates.get(viewKey)}
      onStateChange={remember}
      caption={t("heading")}
      rows={rows}
      rowKey={(row) => row.id}
      columns={cells.columns()}
      filters={filters}
      search={{ label: t("search"), text: searchText }}
      initialSort={{ column: "category", direction: "ascending" }}
      tieBreak={byDefault}
      item={cells.item}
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
