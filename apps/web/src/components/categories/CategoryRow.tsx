// What one category's row shows (F8-categories).
import { useTranslations } from "use-intl";
import { useManagedCompetition } from "../../lib/managed-competition";
import { CategoryClasses } from "./CategoryClasses";
import type { Category } from "./CategoryEditor";

export function CategoryRow({ category }: { category: Category }) {
  const t = useTranslations("manage.categories");
  const { competition } = useManagedCompetition();
  const { code, name, minAge, maxAge, gender, registeredCount, maxEntries } = category;
  const age =
    minAge !== null && maxAge !== null
      ? t("age", { min: minAge, max: maxAge })
      : minAge !== null
        ? t("ageFrom", { min: minAge })
        : maxAge !== null
          ? t("ageTo", { max: maxAge })
          : "";
  // A draft competition has no entries to count, only the category's limit (BR-REG-121).
  const places =
    competition.status === "draft"
      ? maxEntries === null
        ? ""
        : t("maxOnly", { max: maxEntries })
      : maxEntries === null
        ? t("entries", { count: registeredCount })
        : t("entriesCapacity", { count: registeredCount, max: maxEntries });
  return (
    <div className="flex min-w-0 flex-col gap-2 wrap-anywhere">
      <div className="grid min-w-0 grid-cols-1 gap-x-3 md:grid-cols-12 md:items-center">
        <span className="font-display text-card-title font-extrabold text-navy-600 md:col-span-2">
          {code}
        </span>
        <span className="flex min-w-0 flex-col md:col-span-4">
          <span className="font-semibold">{name.fi}</span>
          {name.en && (
            <span lang="en" className="text-meta text-muted">
              {name.en}
            </span>
          )}
        </span>
        <span className="text-meta md:col-span-4">
          {[age, t(`gender.${gender}`)].filter(Boolean).join(" · ")}
        </span>
        <span className="text-meta text-muted md:col-span-2">{places}</span>
      </div>
      <CategoryClasses category={category} />
    </div>
  );
}
