// What the check found, before anything is published: the figures and each warning to be
// accepted (features/results-interface.md §5, BR-RES-018). Names are shown to who uploads only.
import { useState } from "react";
import { Button, StatTiles } from "@judokisa/ui";
import { useTranslations } from "use-intl";
import { warningGroups, type UploadOutcome, type WarningCode } from "../../lib/results-upload";
import { Warnings } from "./Warnings";

export function Summary({
  outcome,
  hasShownResults,
  onPublish,
  onChooseOther,
}: {
  outcome: UploadOutcome;
  hasShownResults: boolean;
  onPublish: (accepted: WarningCode[]) => void;
  onChooseOther: () => void;
}) {
  const t = useTranslations("manage.resultsSummary");
  const [accepted, setAccepted] = useState<ReadonlySet<WarningCode>>(new Set());
  const { classes, competitors, matches, linkedCompetitors } = outcome.counts;
  const groups = warningGroups(outcome.warnings);
  const isAccepted = groups.every((group) => accepted.has(group.code));

  return (
    <>
      <div className="flex flex-col gap-3">
        <p>
          <strong>{t("notPublished")}</strong>
          {hasShownResults && ` ${t("shownStay")}`}
        </p>
        <StatTiles
          items={[
            { label: t("classes", { count: classes }), value: classes },
            { label: t("competitors", { count: competitors }), value: competitors },
            { label: t("matches", { count: matches }), value: matches },
            {
              label: t("linked"),
              value: t("linkedValue", { linked: linkedCompetitors, all: competitors }),
              isWide: true,
            },
          ]}
        />
      </div>
      <Warnings
        outcome={outcome}
        acceptance={{
          accepted,
          onAccept: (code, isSelected) => {
            setAccepted((previous) => {
              const next = new Set(previous);
              if (isSelected) next.add(code);
              else next.delete(code);
              return next;
            });
          },
        }}
      />
      <div className="flex flex-col items-start gap-3 lg:flex-row lg:gap-6">
        <Button
          {...(!isAccepted && {
            disabledReason: t("acceptFirst", { count: groups.length }),
          })}
          onPress={() => {
            onPublish(groups.map((group) => group.code));
          }}
        >
          {t("publish")}
        </Button>
        <Button variant="secondary" onPress={onChooseOther}>
          {t("chooseOther")}
        </Button>
      </div>
    </>
  );
}
