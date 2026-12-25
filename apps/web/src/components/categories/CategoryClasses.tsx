// The weight classes of one category with their registered entries (BR-REG-121). Numbers only:
// a class opens the Competitors tab filtered to it, for those who see the entries.
import { displayWeightClass } from "@judokisa/format";
import { ClassTiles } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { manageCompetitionPath } from "../../lib/manage";
import { useManagedCompetition } from "../../lib/managed-competition";
import { entryFilterQuery } from "../../lib/organizer-entries";
import { hasFewCompetitors } from "../../lib/weight-classes";
import type { Category } from "./CategoryEditor";

export function CategoryClasses({ category }: { category: Category }) {
  const t = useTranslations("manage.categories.classes");
  const locale = useLocale();
  const { competition } = useManagedCompetition();
  const { id, code, weightClassEntries } = category;
  if (!weightClassEntries.length) return null;
  const tab = manageCompetitionPath(competition.id, locale, "competitors");

  return (
    <ClassTiles
      label={t("list", { code })}
      tiles={weightClassEntries.map(({ weightClass, registeredCount }) => ({
        id: weightClass,
        context: code,
        label:
          weightClass === "open"
            ? t("open")
            : t("weight", { weight: displayWeightClass(weightClass) }),
        detail: registeredCount ? t("competitors", { count: registeredCount }) : t("empty"),
        ...(hasFewCompetitors(registeredCount) && { mark: t("few") }),
        // The Competitors tab opens on registered entries: a class without any has no link.
        ...(registeredCount > 0 &&
          competition.entryRights.canView && {
            href: `${tab}?${entryFilterQuery({ categoryId: id, weightClass })}`,
          }),
      }))}
    />
  );
}
