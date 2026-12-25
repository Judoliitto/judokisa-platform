// The record statistics (design-system.md §5) in the catalogue at /_dev/ui. Figures are Aino
// Koskinen's of sample-data.md §6.
import { BarList, Medal, StatTiles } from "@judokisa/ui";
import { useTranslations } from "use-intl";

export function DevUiF9() {
  const t = useTranslations("competitorRecord");
  return (
    <div className="flex max-w-phone flex-col gap-6">
      <div className="flex gap-3">
        {[1, 2, 3, 5].map((place) => (
          <Medal key={place} place={place} label={t("place", { place })} />
        ))}
      </div>
      <StatTiles
        items={[
          { label: t("competitions"), value: 7, isWide: true },
          ...[1, 2, 3].map((place) => ({ label: t("place", { place }), value: 2 })),
        ]}
      />
      <BarList
        items={[
          { label: t("scores.ippon"), value: 9 },
          { label: t("scores.wazaAri"), value: 7 },
          { label: t("scores.yuko"), value: 0 },
          { label: t("scores.other"), value: 1 },
        ]}
      />
    </div>
  );
}
