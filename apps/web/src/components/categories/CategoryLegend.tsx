// What the badges of the weight classes mean, once above the list, with how many classes have
// too few competitors (BR-REG-121). A draft competition has no badges to explain.
import { displayWeightClass } from "@judokisa/format";
import { ClassLegend } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { useManagedCompetition } from "../../lib/managed-competition";
import { classBadge } from "../../lib/weight-classes";

export function CategoryLegend() {
  const t = useTranslations("manage.categories");
  const { competition } = useManagedCompetition();
  const kinds = competition.categories
    .flatMap((category) => category.weightClassEntries)
    .map((each) => classBadge(each).kind);
  if (competition.status === "draft" || kinds.length === 0) return null;
  const few = kinds.filter((kind) => kind === "few").length;

  return (
    <ClassLegend
      label={t("legend.label")}
      items={[
        {
          sample: {
            kind: "count",
            count: "5",
            weight: displayWeightClass("-60"),
            unit: t("classes.unit"),
          },
          text: t("legend.count"),
        },
        ...(few
          ? [
              {
                sample: { kind: "few" as const, count: t("legend.fewRange") },
                text: t("legend.few", { count: few }),
              },
            ]
          : []),
        { sample: { kind: "none", count: "0" }, text: t("legend.none") },
        ...(kinds.includes("waiting")
          ? [{ sample: { kind: "waiting" as const, count: "2" }, text: t("legend.waiting") }]
          : []),
      ]}
    />
  );
}
