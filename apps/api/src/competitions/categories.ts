// A competition's categories and weight classes, as the public reads them
// (features/competitions.md §4 listCompetitionCategories, BR-CMP-016). Pure functions; the
// route runs the queries.
import { ltext } from "./overview.ts";

export interface CategoryRow {
  id: string;
  entry_type: string;
  code: string;
  name_fi: string;
  name_en: string | null;
  min_age: number | null;
  max_age: number | null;
  gender: string;
  max_entries: number | null;
  registered_count: number;
}

export interface WeightClassRow {
  category_id: string;
  label: string;
}

/**
 * The response items: `categories` in display order, each with its weight classes in the order
 * of `weightClasses`. Kata and team categories have none.
 */
export function categoryItems(
  categories: readonly CategoryRow[],
  weightClasses: readonly WeightClassRow[],
) {
  const labels = Map.groupBy(weightClasses, (row) => row.category_id);
  return categories.map((row) => ({
    id: row.id,
    entryType: row.entry_type,
    code: row.code,
    name: ltext(row.name_fi, row.name_en),
    minAge: row.min_age,
    maxAge: row.max_age,
    gender: row.gender,
    weightClasses: (labels.get(row.id) ?? []).map((weight) => weight.label),
    registeredCount: row.registered_count,
    maxEntries: row.max_entries,
  }));
}
