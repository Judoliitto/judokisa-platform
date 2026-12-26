// Files that can't be used: what is wrong and what to do, one notice for each reason
// (BR-RES-017). Nothing has changed, and nothing that was sent is repeated.
import { InstructionList, Notice } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { formatDateRange } from "../../lib/dates";
import type { Refusal } from "../../lib/results-upload";

export function Refused({
  refusals,
  competition,
}: {
  refusals: readonly Refusal[];
  competition: { startsOn: string; endsOn: string };
}) {
  const t = useTranslations("manage.resultsRefused");
  const locale = useLocale();
  const date = formatDateRange(competition.startsOn, competition.endsOn, locale);
  const isWithoutMatches = (refusal: Refusal) =>
    refusal.code === "file_missing" && refusal.file === "matches.json";

  return (
    <>
      {refusals.map((refusal, index) => {
        const reason = isWithoutMatches(refusal) ? "no_matches" : refusal.code;
        const values = {
          file: refusal.file ?? t("aFile"),
          item: refusal.item ?? 0,
          hasItem: refusal.item === null ? "no" : "yes",
          date,
        };
        return (
          <Notice
            key={index}
            tone="error"
            size="compact"
            title={t(`${reason}.title`, values)}
            isLive
          >
            {t(`${reason}.text`, values)}
          </Notice>
        );
      })}
      <p>
        <strong>{t("unchanged")}</strong>
      </p>
      {refusals.some(isWithoutMatches) && (
        <InstructionList
          items={(["open", "tick", "choose"] as const).map((step) => ({
            title: t(`steps.${step}`),
          }))}
        />
      )}
    </>
  );
}
