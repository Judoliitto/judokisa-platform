// The published results of the competition, newest first (BR-RES-026, assumption U6).
import { Button, StatusBadge, Table } from "@judokisa/ui";
import { useLocale, useTranslations } from "use-intl";
import { formatFinnishDay, formatFinnishTime } from "../../lib/dates";
import { warningGroups, type ResultsUpload } from "../../lib/results-upload";

export function usePublishedAt() {
  const t = useTranslations("manage.resultsHistory");
  const locale = useLocale();
  return (timestamp: string) =>
    t("at", { day: formatFinnishDay(timestamp), time: formatFinnishTime(timestamp, locale) });
}

export function History({
  uploads,
  onMore,
  isLoadingMore,
}: {
  uploads: readonly ResultsUpload[];
  /** Given when there are earlier ones to show. */
  onMore?: (() => void) | undefined;
  isLoadingMore: boolean;
}) {
  const t = useTranslations("manage.resultsHistory");
  const publishedAt = usePublishedAt();
  const locale = useLocale();
  const list = new Intl.ListFormat(locale, { type: "conjunction" });

  const rows = uploads.map((upload) => {
    const at = publishedAt(upload.publishedAt);
    const by = upload.publishedBy?.name ?? t("local");
    const { classes, competitors, matches } = upload.counts;
    const content = [
      t("classes", { count: classes }),
      t("competitors", { count: competitors }),
      t("matches", { count: matches }),
    ].join(" · ");
    const warnings =
      warningGroups(upload.warnings)
        .map(({ code, count, classNames }) => {
          const summary = t(`warnings.${code}`, { count });
          return classNames.length > 0 ? `${summary} (${list.format(classNames)})` : summary;
        })
        .join(" · ") || t("noWarnings");
    const state = (
      <StatusBadge tone={upload.isShown ? "success" : "neutral"} variant="chip">
        {t(upload.isShown ? "shown" : "replaced")}
      </StatusBadge>
    );
    return {
      id: upload.id,
      // The warnings take the width; a date or a state must not break in the middle.
      cells: {
        at: <span className="whitespace-nowrap">{at}</span>,
        by,
        content,
        warnings,
        state: <span className="whitespace-nowrap">{state}</span>,
      },
      phone: (
        <div className="flex flex-col items-start gap-1">
          {state}
          <span className="font-bold">
            {at} · {by}
          </span>
          <span className="text-meta text-muted">{content}</span>
          <span className="text-meta text-muted">{warnings}</span>
        </div>
      ),
    };
  });

  return (
    <section aria-labelledby="results-history" className="flex flex-col gap-3">
      <h2
        id="results-history"
        className="border-b-2 border-navy-600 pb-2 font-display text-section font-extrabold text-navy-600 uppercase italic"
      >
        {t("title")}
      </h2>
      {uploads.length === 0 ? (
        <p>{t("none")}</p>
      ) : (
        <Table
          caption={t("caption")}
          columns={[
            { key: "at", header: t("columns.at"), isRowHeader: true },
            { key: "by", header: t("columns.by") },
            { key: "content", header: t("columns.content") },
            { key: "warnings", header: t("columns.warnings") },
            { key: "state", header: t("columns.state") },
          ]}
          rows={rows}
        />
      )}
      {onMore && (
        <div>
          <Button variant="secondary" isPending={isLoadingMore} onPress={onMore}>
            {t("more")}
          </Button>
        </div>
      )}
    </section>
  );
}
