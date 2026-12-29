// A person's coded values in words, for the profile and the administration.
import { useLocale, useTranslations } from "use-intl";
import { defaultCategories } from "../../lib/default-categories";

export function usePersonTexts() {
  const locale = useLocale();
  const genderName = useTranslations("welcome.genders");
  const grades = useTranslations("competitors");
  return {
    genderName,
    gradeName: (code: string) => {
      const match = /^(kyu|dan)(\d+)$/.exec(code);
      return match ? grades(match[1] === "kyu" ? "kyu" : "dan", { number: Number(match[2]) }) : "";
    },
    categoryName: (code: string) => {
      const category = defaultCategories.find((each) => each.code === code);
      return category ? `${code} · ${category.name[locale === "en" ? "en" : "fi"]}` : code;
    },
    weightName: (label: string) =>
      label === "" ? "" : grades("weightClass", { weight: label.replace("-", "−") }),
  };
}
