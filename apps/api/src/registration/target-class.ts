// The category and weight class that an entry is changed or moved to.
import type { Tx } from "@judokisa/db";
import { categoryItems } from "../competitions/categories.ts";
import type { ItemIssue } from "./create-entries-input.ts";
import { EntryRefused } from "./entry-access.ts";
import { loadIndividualCategories } from "./options-repository.ts";

/** An individual category of the competition, refused unless it exists and has the weight class. */
export async function loadTargetClass(
  tx: Tx,
  competitionId: string,
  categoryId: string,
  weightClass: string,
) {
  const { categories, weightClasses } = await loadIndividualCategories(tx, competitionId);
  const category = categoryItems(categories, weightClasses).find(({ id }) => id === categoryId);
  const refuse = (issue: ItemIssue) => new EntryRefused("validation_failed", { errors: [issue] });
  if (!category) throw refuse({ pointer: "/categoryId", code: "not_in_competition" });
  if (!category.weightClasses.includes(weightClass))
    throw refuse({ pointer: "/weightClass", code: "not_in_category" });
  return category;
}
