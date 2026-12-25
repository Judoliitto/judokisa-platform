// How many weight classes have too few competitors, for those who can move them (BR-REG-121).
import { Notice } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { useManagedCompetition } from "../../lib/managed-competition";
import { hasFewCompetitors } from "../../lib/weight-classes";

export function SmallClassesNote() {
  const t = useTranslations("manage.categories.classes");
  const { competition } = useManagedCompetition();
  const open = competition.status === "draft" || competition.status === "published";
  const count = competition.categories
    .flatMap((category) => category.weightClassEntries)
    .filter((each) => hasFewCompetitors(each.registeredCount)).length;
  if (!count || !open || !competition.entryRights.canEdit) return null;
  return (
    <Notice tone="info" size="compact" title={t("fewTitle", { count })}>
      {t("fewText")}
    </Notice>
  );
}
