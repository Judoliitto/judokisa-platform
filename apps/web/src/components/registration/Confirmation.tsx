// After sending (features/registration.md §5 "Confirmation"): what was registered, who is on the
// waiting list and at which place, and what was not saved and why. It says nothing about email:
// none is delivered yet (#212).
import { ActionBar, Button, Card, CardRow, Link, StatusBadge } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { dateAndTime } from "../../lib/competition";
import { failureReason, type SentEntry } from "../../lib/entry-submission";
import { myRegistrationsPath } from "../../lib/my-registrations";
import type { RegistrationOptions } from "../../lib/registration";
import { useEntryTexts } from "./entry-texts";

export function Confirmation({
  entries,
  options,
  changesAllowedUntil,
  overviewPath,
  onRetry,
}: {
  entries: readonly SentEntry[];
  options: RegistrationOptions;
  changesAllowedUntil: string | null;
  overviewPath: string;
  /** Back to the details of those that failed. */
  onRetry: () => void;
}) {
  const t = useTranslations("registration");
  const mine = useTranslations("myRegistrations");
  const locale = useLocale();
  const texts = useEntryTexts(options);
  const count = (status: string) => entries.filter(({ result }) => result.status === status).length;
  const registered = count("registered");
  const waitlisted = count("waitlisted");
  const failed = entries.filter(({ result }) => result.outcome === "failed").length;

  return (
    <>
      <h3 className="flex flex-col font-display text-section font-bold text-navy-600 italic">
        {registered > 0 && <span>{t("registeredCount", { count: registered })}</span>}
        {waitlisted > 0 && <span>{t("waitlistedCount", { count: waitlisted })}</span>}
        {failed > 0 && <span>{t("failedCount", { count: failed })}</span>}
      </h3>
      <Card>
        {entries.map(({ person, draft, result }) => (
          <CardRow
            key={`${person.personId}/${draft.categoryId}`}
            title={`${person.firstName} ${person.lastName}`}
            details={texts.entryName(draft.categoryId, draft.weightClass || null)}
            badge={
              result.outcome === "failed" ? (
                <StatusBadge tone="error" variant="chip">
                  {t("notSaved")}
                </StatusBadge>
              ) : result.status === "waitlisted" ? (
                <StatusBadge tone="warning" variant="chip">
                  {t("queuePosition", { position: String(result.queuePosition) })}
                </StatusBadge>
              ) : (
                <StatusBadge tone="success" variant="chip">
                  {t("registered")}
                </StatusBadge>
              )
            }
          >
            {result.outcome === "failed" && (
              <p className="text-meta text-error-fg">
                {t(`failure.${failureReason(result.problem)}`)}
              </p>
            )}
          </CardRow>
        ))}
      </Card>
      {registered + waitlisted > 0 && changesAllowedUntil && (
        <p className="font-bold">{t("changesUntil", dateAndTime(changesAllowedUntil, locale))}</p>
      )}
      <ActionBar>
        <Link variant="button" href={overviewPath}>
          {t("toCompetition")}
        </Link>
        {/* Whatever was saved can be seen there, also when another row failed. */}
        {(registered > 0 || waitlisted > 0) && (
          <Link variant={failed > 0 ? "button" : "primary"} href={myRegistrationsPath(locale)}>
            <span className={failed > 0 ? undefined : "unskew-control"}>{mine("title")}</span>
          </Link>
        )}
        {failed > 0 && <Button onPress={onRetry}>{t("retryFailed")}</Button>}
      </ActionBar>
    </>
  );
}
