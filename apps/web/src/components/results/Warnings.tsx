// Every warning of the files, each with whom or which classes it concerns and what to do
// (BR-RES-018): before publishing, to be accepted, and afterwards, to be corrected. Nothing is
// cut off or left behind a figure. Names are shown to who uploads only (Q167).
import type { ReactNode } from "react";
import { Checkbox, Notice } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import {
  warningGroups,
  type UploadOutcome,
  type WarningCode,
  type WarningGroup,
} from "../../lib/results-upload";

export interface Acceptance {
  accepted: ReadonlySet<WarningCode>;
  onAccept: (code: WarningCode, isAccepted: boolean) => void;
}

/** Nothing when there are no warnings. Without `acceptance` there is nothing to accept. */
export function Warnings({
  outcome,
  acceptance,
}: {
  outcome: UploadOutcome;
  acceptance?: Acceptance;
}) {
  const t = useTranslations("manage.resultsSummary");
  const groups = warningGroups(outcome.warnings);
  if (groups.length === 0) return null;

  return (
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
          {...(acceptance && { acceptance })}
        />
      ))}
    </section>
  );
}

function Warning({
  group: { code, count, classNames, classes },
  unlinked,
  acceptance,
}: {
  group: WarningGroup;
  unlinked: UploadOutcome["unlinkedCompetitors"];
  acceptance?: Acceptance;
}) {
  const t = useTranslations("manage.resultsSummary");
  const locale = useLocale();
  const list = new Intl.ListFormat(locale, { type: "conjunction" }).format(classNames);
  const values = { count, classes: list, classCount: classNames.length };
  const title = t(`warning.${code}.title`, values);

  return (
    <Notice tone="warning" size="compact" title={title}>
      <div className="flex flex-col gap-2">
        {code === "unlinked_competitor" && (
          <Rows>
            {unlinked.map((competitor, index) => (
              <li key={index} className="border-t border-line py-1">
                <strong>
                  {[competitor.firstName, competitor.lastName].filter(Boolean).join(" ")}
                </strong>
                {` · ${[competitor.club, competitor.className].filter(Boolean).join(" · ")}`}
              </li>
            ))}
          </Rows>
        )}
        {/* The files don't name these, so the class is all there is to tell. */}
        {code === "unknown_competitor" && (
          <Rows>
            {classes.map((one) => (
              <li key={one.name} className="border-t border-line py-1">
                <strong>{one.name}</strong>
                {` · ${t("competitorsInClass", { count: one.count })}`}
              </li>
            ))}
          </Rows>
        )}
        <p>{t(`warning.${code}.text`, values)}</p>
        <p>
          <strong>{t("toDo")}</strong> {t(`warning.${code}.action`, values)}
        </p>
        {acceptance && (
          <Checkbox
            label={t("accept")}
            labelDetail={title}
            isSelected={acceptance.accepted.has(code)}
            onChange={(isSelected) => {
              acceptance.onAccept(code, isSelected);
            }}
          />
        )}
      </div>
    </Notice>
  );
}

function Rows({ children }: { children: ReactNode }) {
  return <ul className="flex flex-col">{children}</ul>;
}
