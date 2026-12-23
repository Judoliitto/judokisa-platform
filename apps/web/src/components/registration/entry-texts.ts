// An entry in words, the same in the form, the review and the confirmation.
import { displayWeightClass } from "@judokisa/format";
import { useLocale, useTranslations } from "use-intl";
import { inLocale } from "../../lib/competition";
import type { EntryWarning } from "../../lib/entry-submission";
import type { Category, RegistrationOptions } from "../../lib/registration";

export function useEntryTexts(
  options: Pick<RegistrationOptions, "extraFields"> & {
    categories: readonly Pick<Category, "id" | "code" | "name">[];
  },
) {
  const t = useTranslations("registration");
  const locale = useLocale();

  /** "P11 · U11 pojat". */
  const categoryName = (categoryId: string): string | null => {
    const category = options.categories.find(({ id }) => id === categoryId);
    if (!category) return null;
    return `${category.code} · ${inLocale(category.name, locale).text}`;
  };
  const weightName = (label: string) =>
    label === "open" ? t("openWeight") : `${displayWeightClass(label)} kg`;
  /** "P11 · U11 pojat −30 kg". */
  const entryName = (categoryId: string, weightClass: string | null) =>
    [categoryName(categoryId) ?? t("otherEntry"), weightClass && weightName(weightClass)]
      .filter(Boolean)
      .join(" ");

  /** Null for a code this version doesn't know. */
  const warningText = ({ code, params }: EntryWarning): string | null => {
    if (code === "date_of_birth_missing") return t("noBirthDate");
    if (code === "gender_ineligible") {
      return t(params?.["gender"] === "men" ? "genderMen" : "genderWomen");
    }
    if (code === "extra_missing") {
      const field = options.extraFields.find(({ key }) => key === params?.["field"]);
      return field
        ? t("extraMissing", { field: inLocale(field.label, locale).text })
        : t("someExtraMissing");
    }
    if (code !== "age_ineligible") return null;
    const [min, max] = [params?.["minAge"], params?.["maxAge"]];
    const year = String(params?.["year"]);
    if (typeof min === "number" && typeof max === "number") {
      return t("ageBetween", { min, max, year });
    }
    if (typeof min === "number") return t("ageFrom", { min, year });
    return t("ageTo", { max: Number(max), year });
  };

  return { categoryName, weightName, entryName, warningText };
}
