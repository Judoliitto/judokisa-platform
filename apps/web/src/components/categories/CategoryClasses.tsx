// The weight classes of one category with their registered entries, or those waiting when nobody
// is registered (BR-REG-121). Numbers only: a class opens the Competitors tab filtered to it, for
// those who see the entries. A draft competition can have no entries, so it shows the weights.
import { displayWeightClass } from "@judokisa/format";
import { ClassTiles, type ClassTile } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { manageCompetitionPath } from "../../lib/manage";
import { useManagedCompetition } from "../../lib/managed-competition";
import { entryFilterQuery } from "../../lib/organizer-entries";
import { classBadge } from "../../lib/weight-classes";
import type { Category } from "./CategoryEditor";

export function CategoryClasses({ category }: { category: Category }) {
  const t = useTranslations("manage.categories.classes");
  const locale = useLocale();
  const { competition } = useManagedCompetition();
  const { id, code, weightClassEntries } = category;
  if (!weightClassEntries.length) return null;
  const tab = manageCompetitionPath(competition.id, locale, "competitors");
  const isDraft = competition.status === "draft";

  return (
    <ClassTiles
      label={t("list", { code })}
      tiles={weightClassEntries.map((entries): ClassTile => {
        const { weightClass, registeredCount } = entries;
        const badge = classBadge(entries);
        const words = {
          count: "competitors",
          few: "few",
          none: "empty",
          waiting: "waiting",
        } as const;
        return {
          id: weightClass,
          context: code,
          ...(weightClass === "open"
            ? { weight: t("open") }
            : { weight: displayWeightClass(weightClass), unit: t("unit") }),
          ...(!isDraft && {
            badge: { ...badge, words: t(words[badge.kind], { count: badge.count }) },
          }),
          // The Competitors tab opens on registered entries: a class without any has no link.
          ...(registeredCount > 0 &&
            competition.entryRights.canView && {
              href: `${tab}?${entryFilterQuery({ categoryId: id, weightClass })}`,
            }),
        };
      })}
    />
  );
}
