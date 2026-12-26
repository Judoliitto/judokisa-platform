// What the check found, before anything is published: the figures and each warning to be
// accepted (features/results-interface.md §5, BR-RES-018). Names are shown to who uploads only.
import { useState } from "react";
import { Button, Checkbox, Notice, StatTiles } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import {
  warningGroups,
  type UploadOutcome,
  type WarningCode,
  type WarningGroup,
} from "../../lib/results-upload";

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
      {groups.length > 0 && (
        <section aria-labelledby="results-warnings" className="flex flex-col gap-3">
          <h3
            id="results-warnings"
            className="font-display text-card-title font-extrabold text-navy-600 italic"
          >
            {t("warnings", { count: groups.length })}
          </h3>
          {groups.map((group) => (
            <Warning
              key={group.code}
              group={group}
              unlinked={outcome.unlinkedCompetitors}
              isAccepted={accepted.has(group.code)}
              onAccept={(isSelected) => {
                setAccepted((previous) => {
                  const next = new Set(previous);
                  if (isSelected) next.add(group.code);
                  else next.delete(group.code);
                  return next;
                });
              }}
            />
          ))}
        </section>
      )}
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

function Warning({
  group: { code, count, classNames },
  unlinked,
  isAccepted,
  onAccept,
}: {
  group: WarningGroup;
  unlinked: UploadOutcome["unlinkedCompetitors"];
  isAccepted: boolean;
  onAccept: (isSelected: boolean) => void;
}) {
  const t = useTranslations("manage.resultsSummary");
  const locale = useLocale();
  const classes = new Intl.ListFormat(locale, { type: "conjunction" }).format(classNames);
  const values = { count, classes, classCount: classNames.length };
  const title = t(`warning.${code}.title`, values);

  return (
    <Notice tone="warning" size="compact" title={title}>
      <div className="flex flex-col gap-2">
        <p>{t(`warning.${code}.text`, values)}</p>
        {code === "unlinked_competitor" && (
          <ul className="flex flex-col">
            {unlinked.map((competitor, index) => (
              <li key={index} className="border-t border-line py-1">
                <strong>
                  {[competitor.firstName, competitor.lastName].filter(Boolean).join(" ")}
                </strong>
                {` · ${[competitor.club, competitor.className].filter(Boolean).join(" · ")}`}
              </li>
            ))}
          </ul>
        )}
        <Checkbox
          label={t("accept")}
          labelDetail={title}
          isSelected={isAccepted}
          onChange={onAccept}
        />
      </div>
    </Notice>
  );
}
