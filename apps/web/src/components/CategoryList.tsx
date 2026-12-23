import { displayWeightClass } from "@judokisa/format";
import { useLocale, useTranslations } from "use-intl";
import { inLocale, type Category } from "../lib/competition";

// The categories of a competition on its overview (features/competitions.md §5,
// listCompetitionCategories): for each, the code and name, who it is for, the weight classes
// and the registered entries. The public page only; nothing here says who is eligible.

export function CategoryList({
  categories,
  year,
  showEmptyCounts,
}: {
  categories: readonly Category[];
  /** The competition year: ages are the year minus the birth year (BR-CMP-019). */
  year: number;
  /** Whether a count of zero is worth saying: not before registration opens. */
  showEmptyCounts: boolean;
}) {
  const t = useTranslations("categories");
  const locale = useLocale();

  return (
    <>
      <p className="text-meta text-muted">{t("ageNote", { year: String(year) })}</p>
      <ul className="divide-y divide-line border-t border-line">
        {categories.map((category) => {
          const name = inLocale(category.name, locale);
          const { minAge: min, maxAge: max, maxEntries, registeredCount: count } = category;
          const ages =
            min !== null && max !== null
              ? t("ages.between", { min, max })
              : min !== null
                ? t("ages.from", { min })
                : max !== null
                  ? t("ages.to", { max })
                  : null;
          const who = [
            category.entryType !== "individual" &&
              t(`entryType.${category.entryType}` as "entryType.kata"),
            t(`gender.${category.gender}` as "gender.men"),
            ages,
          ]
            .filter(Boolean)
            .join(" · ");
          return (
            <li key={category.id} className="flex flex-col gap-1 py-3 lg:py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <h3 className="font-bold">
                  {category.code} ·{" "}
                  <span lang={name.finnishOnly ? "fi" : undefined}>{name.text}</span>
                </h3>
                {maxEntries !== null ? (
                  <p className="text-meta text-muted">
                    {t("registered", { count, max: maxEntries })}
                  </p>
                ) : (
                  (count > 0 || showEmptyCounts) && (
                    <p className="text-meta text-muted">{t("registeredCount", { count })}</p>
                  )
                )}
              </div>
              <p className="text-meta text-muted">{who}</p>
              {category.weightClasses.length > 0 && (
                <p>
                  <span className="text-muted">{t("weightClasses")} </span>
                  {category.weightClasses.map((weight, index) => (
                    <span key={weight}>
                      {index > 0 && ", "}
                      <span className="whitespace-nowrap">
                        {weight === "open" ? t("openWeight") : `${displayWeightClass(weight)} kg`}
                      </span>
                    </span>
                  ))}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
